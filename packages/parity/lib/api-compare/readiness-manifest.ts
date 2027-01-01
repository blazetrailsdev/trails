import * as path from "path";
import type {
  GemEntity,
  RailsEntity,
  RailsManifest,
  RailsMethod,
} from "@blazetrails/app-parity/readiness";
import { scopeMatches, type UnportedFile } from "../unported-files/index.js";
import type { ApiManifest, ClassInfo, MethodInfo } from "../types.js";
import { dedupeRubyMethodInto, rubyLevelKey, type SeenRubyMethod } from "./compare.js";

export interface Comparison {
  scopedTo: string | null;
  results: {
    package: string;
    totalMethods: number;
    missing: number;
    excludedFiles: string[];
    files: {
      rubyFile: string;
      missingMethods: { level?: "class" | "instance"; rubyName: string }[];
      unportedOwners?: { level?: "class" | "instance"; rubyName: string; rubyModule: string }[];
    }[];
  }[];
}

const BOOT_INCLUDES: Readonly<Record<string, readonly string[]>> = {
  "ActiveRecord::Base": ["ActiveStorage::Attached::Model", "ActionText::Attribute"],
  "ActionView::Base": ["ActionDispatch::Routing::UrlFor", "ActionText::ContentHelper"],
  "ActionController::Base": ["ActionDispatch::Routing::UrlFor"],
  "ActionMailer::Base": ["ActionDispatch::Routing::UrlFor"],
  "ActionDispatch::IntegrationTest": ["ActionDispatch::Integration::Session"],
};

/**
 * Rails' methods, each with its `file:line` and whether trails has ported it, which the comparison
 * knows per file, seat and name, and per owner where the TS file
 * shows it. `skipped` is a name it skips. `BOOT_INCLUDES` is what a class body does not show: vendor/rails/v8.1.4.1/activestorage/lib/active_storage/engine.rb:176,
 * vendor/rails/v8.1.4.1/actiontext/lib/action_text/engine.rb:31 and :63,
 * vendor/rails/v8.1.4.1/actionpack/lib/abstract_controller/railties/routes_helpers.rb:18 and
 * vendor/rails/v8.1.4.1/actionpack/lib/action_dispatch/testing/integration.rb:443.
 */
export function buildRailsManifest(
  ruby: Pick<ApiManifest, "packages">,
  comparison: Pick<Comparison, "results">,
  libPaths: Readonly<Record<string, string>>,
  root: string,
  source = "vendor/rails/",
): RailsManifest {
  const entities: Record<string, RailsEntity> = {};
  let version = "";
  for (const [pkg, { classes, modules }] of Object.entries(ruby.packages)) {
    const dir = path.relative(root, libPaths[pkg] ?? root);
    const compared = comparison.results.find((r) => r.package === pkg);
    if (!dir.startsWith(source) || compared === undefined) continue;
    version = dir.slice(source.length).split("/")[0];
    const methodsOf = (fqn: string, info: ClassInfo, list: readonly MethodInfo[]) => {
      const found: Record<string, RailsMethod> = {};
      for (const method of list) {
        const file = method.file ?? info.file ?? "";
        const seen = new Map<string, SeenRubyMethod>();
        dedupeRubyMethodInto(seen, method, fqn, file, list !== info.instanceMethods, pkg);
        const [key] = seen.keys();
        const row = compared.files.find((f) => f.rubyFile === file);
        const rows = row?.missingMethods;
        const lacking = row?.unportedOwners?.filter((o) => o.rubyModule === fqn) ?? [];
        const isMissing =
          compared.excludedFiles.includes(file) ||
          rows
            ?.concat(lacking)
            .some((m) => rubyLevelKey(m.level ?? "instance", m.rubyName) === key);
        const status = isMissing ? "unported" : key && rows ? "ported" : "skipped";
        const at = `${path.posix.normalize(`${dir}/${file}`)}:${method.line ?? 1}`;
        found[method.name] ??= [at, status];
      }
      return found;
    };
    for (const [fqn, info] of [...Object.entries(classes), ...Object.entries(modules)]) {
      const empty = { extends: [], instance: {}, class: {}, included: {} };
      const entity = (entities[fqn] ??= { includes: [...(BOOT_INCLUDES[fqn] ?? [])], ...empty });
      entity.superclass ??= info.superclass ?? undefined;
      const booted = (info.bootMixins ?? []).flatMap((m) => m.names);
      entity.includes = [...entity.includes, ...info.includes, ...(info.prepends ?? []), ...booted];
      entity.extends = [...entity.extends, ...info.extends];
      const isHooked = info.classMethods.some((m) => !m.included && m.name === "included");
      const extended = isHooked ? (modules[`${fqn}::ClassMethods`]?.instanceMethods ?? []) : [];
      const included = [...info.classMethods.filter((m) => m.included), ...extended];
      const own = info.classMethods.filter((m) => !m.included);
      entity.instance = { ...methodsOf(fqn, info, info.instanceMethods), ...entity.instance };
      entity.class = { ...methodsOf(fqn, info, own), ...entity.class };
      entity.included = { ...methodsOf(fqn, info, included), ...entity.included };
    }
  }
  return { version, entities };
}

const CONFIGURED_SUPERCLASSES: Readonly<Record<string, string>> = {
  DeviseController: "ApplicationController",
  "Devise::Mailer": "ActionMailer::Base",
  "InertiaRails::StaticController": "::ApplicationController",
  "InertiaRails::Devtools::EntriesController": "ActionController::API",
};

/**
 * The public classes and modules of each gem that the units of `gems` port, with the names of their methods.
 * `CONFIGURED_SUPERCLASSES` is what a gem reads from its configuration, as the gem sets it:
 * vendor/devise/v5.0.4/lib/devise.rb:243 and :249, vendor/inertia_rails/v3.24.0/lib/inertia_rails/configuration.rb:59
 * and vendor/inertia_rails/v3.24.0/lib/inertia_rails/devtools/config.rb:15.
 */
export function gemEntities(
  { packages }: Pick<ApiManifest, "packages">,
  gems: Readonly<Record<string, string>>,
): NonNullable<RailsManifest["gemEntities"]> {
  const found: ReturnType<typeof gemEntities> = {};
  for (const [unit, { classes, modules }] of Object.entries(packages)) {
    if (!Object.hasOwn(gems, unit)) continue;
    const all = [...Object.entries(classes), ...Object.entries(modules)];
    const hidden = new Set(
      all.flatMap(([fqn, info]) => (info.privateConstants ?? []).map((name) => `${fqn}::${name}`)),
    );
    const entities = (found[gems[unit]] ??= {});
    for (const [fqn, info] of all) {
      if (hidden.has(fqn)) continue;
      const namesOf = (methods: readonly MethodInfo[]) => [...new Set(methods.map((m) => m.name))];
      const isHooked = info.classMethods.some((m) => !m.included && m.name === "included");
      const extended = isHooked ? (modules[`${fqn}::ClassMethods`]?.instanceMethods ?? []) : [];
      const included = [...info.classMethods.filter((m) => m.included), ...extended];
      const booted = (info.bootMixins ?? []).flatMap((m) => m.names);
      const entity: GemEntity = {
        superclass: CONFIGURED_SUPERCLASSES[fqn] ?? info.superclass ?? undefined,
        includes: [...info.includes, ...(info.prepends ?? []), ...booted],
        extends: info.extends,
        instance: namesOf(info.instanceMethods),
        class: namesOf(info.classMethods.filter((m) => !m.included)),
        included: namesOf(included),
        scopes: namesOf(info.classMethods.filter((m) => m.notes === "scope")),
      };
      const known = entities[fqn];
      entities[fqn] = known ? mergeEntities(known, entity) : entity;
    }
  }
  return found;
}

function mergeEntities(known: GemEntity, other: GemEntity): GemEntity {
  const merged = { ...known, superclass: known.superclass ?? other.superclass };
  for (const key of ["includes", "extends", "instance", "class", "included", "scopes"] as const) {
    merged[key] = [...new Set([...known[key], ...other[key]])];
  }
  return merged;
}

/** Each gem's `parity:api` totals over the units of `gems` that port it, and the source files its register leaves out. */
export function gemScores(
  { results }: Pick<Comparison, "results">,
  gems: Readonly<Record<string, string>>,
  unported: readonly UnportedFile[],
): NonNullable<RailsManifest["gems"]> {
  const scores: ReturnType<typeof gemScores> = {};
  for (const { package: unit, totalMethods, missing } of results) {
    if (!Object.hasOwn(gems, unit)) continue;
    const score = (scores[gems[unit]] ??= { total: 0, missing: 0, excluded: [] });
    score.total += totalMethods;
    score.missing += missing;
    for (const { pattern: file, package: scope, reason } of unported) {
      const isOwn = file && scope && scopeMatches(scope, unit);
      const isListed = score.excluded.some((row) => row.file === file);
      if (isOwn && !isListed) score.excluded.push({ file, reason });
    }
  }
  return scores;
}
