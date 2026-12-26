import * as path from "path";
import type { RailsEntity, RailsManifest, RailsMethod } from "@blazetrails/app-parity/readiness";
import { isScopedSkip, rubyMethodToTs } from "../conventions.js";
import type { ApiManifest, ClassInfo, MethodInfo } from "../types.js";

export interface Comparison {
  scopedTo: string | null;
  results: {
    package: string;
    excludedFiles: string[];
    files: { rubyFile: string; missingMethods: { rubyName: string; rubyModule: string }[] }[];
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
 * Rails' methods, each with its `file:line` and whether trails has ported it. `skipped` is a
 * name the comparison skips. A package outside `source` is another gem's. `BOOT_INCLUDES` is what
 * a class body does not show: vendor/rails/v8.1.4.1/activestorage/lib/active_storage/engine.rb:176,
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
    const missing = new Map(
      compared.files.map((f) => [
        f.rubyFile,
        new Set(f.missingMethods.map((m) => `${m.rubyModule}#${m.rubyName}`)),
      ]),
    );
    const statusOf = (fqn: string, file: string, name: string) => {
      const rows = missing.get(file);
      if (rows?.has(`${fqn}#${name}`) || compared.excludedFiles.includes(file)) return "unported";
      const isSkipped = rubyMethodToTs(name, undefined, pkg) === null;
      return !rows || isSkipped || isScopedSkip(name, file, pkg) ? "skipped" : "ported";
    };
    const methodsOf = (fqn: string, info: ClassInfo, list: readonly MethodInfo[]) => {
      const found: Record<string, RailsMethod> = {};
      for (const { name, file = info.file ?? "", line = 1 } of list) {
        const at = `${path.posix.normalize(`${dir}/${file}`)}:${line}`;
        found[name] ??= [at, statusOf(fqn, file, name)];
      }
      return found;
    };
    for (const [fqn, info] of [...Object.entries(classes), ...Object.entries(modules)]) {
      const entity = (entities[fqn] ??= {
        includes: [...(BOOT_INCLUDES[fqn] ?? [])],
        extends: [],
        instance: {},
        class: {},
      });
      entity.superclass ??= info.superclass ?? undefined;
      const booted = (info.bootMixins ?? []).flatMap((m) => m.names);
      entity.includes.push(...info.includes, ...(info.prepends ?? []), ...booted);
      entity.extends.push(...info.extends);
      const included = info.classMethods.filter((m) => m.included);
      const own = info.classMethods.filter((m) => !m.included);
      entity.instance = { ...methodsOf(fqn, info, info.instanceMethods), ...entity.instance };
      entity.class = { ...methodsOf(fqn, info, own), ...entity.class };
      if (included.length > 0) {
        entity.included = { ...methodsOf(fqn, info, included), ...entity.included };
      }
    }
  }
  return { version, entities };
}
