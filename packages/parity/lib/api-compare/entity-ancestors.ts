/**
 * The include / extend graph a Ruby entity's effective surface is read through.
 * `build-rails-privates-manifest.ts` and `lint-visibility.ts` share it, so the
 * lint's manifest and the visibility gate cannot resolve one `include` two ways.
 */
import type { ApiManifest, ClassInfo } from "@blazetrails/parity/types";
import { APP_PACKAGE_ROOTS } from "./config.js";

export interface RubyMethod {
  name: string;
  visibility: "public" | "private" | "protected";
  included?: boolean;
  file?: string;
  line?: number;
  notes?: string;
}

export interface RubyEntity {
  fqn: string;
  file: string;
  includes?: string[];
  extends?: string[];
  instanceMethods?: RubyMethod[];
  classMethods?: RubyMethod[];
  ivars?: string[];
  __pkg?: string;
}

export interface RubyPackage {
  classes?: Record<string, RubyEntity>;
  modules?: Record<string, RubyEntity>;
}

/**
 * Every entity of `packages` by FQN, across packages: an include like
 * `ActiveModel::API` resolves from activerecord into activemodel.
 */
export function indexEntities(packages: Record<string, RubyPackage>): Map<string, RubyEntity> {
  const entityByFqn = new Map<string, RubyEntity>();
  for (const [pkg, rubyPkg] of Object.entries(packages)) {
    for (const e of [
      ...Object.values(rubyPkg.classes ?? {}),
      ...Object.values(rubyPkg.modules ?? {}),
    ]) {
      e.__pkg = pkg;
      entityByFqn.set(e.fqn, e);
    }
  }
  return entityByFqn;
}

/** `ruby`'s packages in the shape {@link indexEntities} reads. */
export function rubyPackages(ruby: ApiManifest): Record<string, RubyPackage> {
  const entities = (of: Record<string, ClassInfo>): Record<string, RubyEntity> =>
    Object.fromEntries(
      Object.entries(of).map(([fqn, e]) => [fqn, { ...e, fqn, file: e.file ?? "" }]),
    );
  return Object.fromEntries(
    Object.entries(ruby.packages).map(([pkg, { classes, modules }]) => [
      pkg,
      { classes: entities(classes), modules: entities(modules) },
    ]),
  );
}

// Resolve a possibly-unqualified include reference to a full FQN.
// Walks parent namespaces of the host entity, then falls back to a
// global lookup. Returns null if no entity matches.
function resolveInclude(
  host: RubyEntity,
  ref: string,
  entityByFqn: ReadonlyMap<string, RubyEntity>,
): RubyEntity | null {
  const parts = host.fqn.split("::");
  for (let i = parts.length - 1; i >= 0; i--) {
    const found = entityByFqn.get([...parts.slice(0, i), ref].join("::"));
    if (found === undefined) continue;
    if (Object.hasOwn(APP_PACKAGE_ROOTS, found.__pkg!) && found.__pkg !== host.__pkg) continue;
    return found;
  }
  return null;
}

/**
 * Every entity that contributes methods to `host`'s effective surface, `host`
 * first: `instance` through `includes`, `klass` through `extends` and, by the
 * `ActiveSupport::Concern` convention, the `ClassMethods` of each included module.
 */
export function ancestorsFor(
  host: RubyEntity,
  entityByFqn: ReadonlyMap<string, RubyEntity>,
): { instance: RubyEntity[]; klass: RubyEntity[] } {
  const seenI = new Set<string>([host.fqn]);
  const seenC = new Set<string>([host.fqn]);
  const instance: RubyEntity[] = [host];
  const klass: RubyEntity[] = [host];

  const queue: RubyEntity[] = [host];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const ref of cur.includes ?? []) {
      const target = resolveInclude(host, ref, entityByFqn);
      if (!target || seenI.has(target.fqn)) continue;
      seenI.add(target.fqn);
      instance.push(target);
      queue.push(target);
      // The Rails convention: `include Foo` triggers `extend Foo::ClassMethods`
      // automatically via the included hook. Mirror that.
      const cmFqn = `${target.fqn}::ClassMethods`;
      const cm = entityByFqn.get(cmFqn);
      if (cm && !seenC.has(cm.fqn)) {
        seenC.add(cm.fqn);
        klass.push(cm);
      }
    }
    for (const ref of cur.extends ?? []) {
      const target = resolveInclude(host, ref, entityByFqn);
      if (!target || seenC.has(target.fqn)) continue;
      seenC.add(target.fqn);
      klass.push(target);
    }
  }
  return { instance, klass };
}
