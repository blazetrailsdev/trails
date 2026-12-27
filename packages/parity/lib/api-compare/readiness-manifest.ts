import * as path from "path";
import type { RailsEntity, RailsManifest, RailsMethod } from "@blazetrails/app-parity/readiness";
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
      const included = info.classMethods.filter((m) => m.included);
      const own = info.classMethods.filter((m) => !m.included);
      entity.instance = { ...methodsOf(fqn, info, info.instanceMethods), ...entity.instance };
      entity.class = { ...methodsOf(fqn, info, own), ...entity.class };
      entity.included = { ...methodsOf(fqn, info, included), ...entity.included };
    }
  }
  return { version, entities };
}

/** Each npm package's `parity:api` totals over its units, and the source files its register leaves out. */
export function packageScores(
  { results }: Pick<Comparison, "results">,
  npmNames: Readonly<Record<string, string>>,
  unported: readonly UnportedFile[],
): NonNullable<RailsManifest["packages"]> {
  const scores: ReturnType<typeof packageScores> = {};
  for (const { package: unit, totalMethods, missing } of results) {
    if (!Object.hasOwn(npmNames, unit)) continue;
    const score = (scores[npmNames[unit]] ??= { total: 0, missing: 0, excluded: [] });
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
