/**
 * The include / extend graph a Ruby entity's effective surface is read through.
 * `build-rails-privates-manifest.ts` and `lint-visibility.ts` share it, so the
 * lint's manifest and the visibility gate cannot resolve one `include` two ways.
 */
import type { ClassInfo } from "@blazetrails/parity/types";
import { APP_PACKAGE_ROOTS } from "./config.js";

export type RubyEntity = Partial<ClassInfo> & { fqn: string; file: string; __pkg?: string };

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
    for (const entities of [rubyPkg.classes ?? {}, rubyPkg.modules ?? {}]) {
      for (const [fqn, e] of Object.entries(entities)) {
        entityByFqn.set(fqn, Object.assign(e, { fqn, __pkg: pkg }));
      }
    }
  }
  return entityByFqn;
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

/** The modules `cur` includes or extends, the nearest in Ruby's ancestors first. */
function nearestFirst(cur: RubyEntity, kind: "include" | "extend"): Set<string> {
  const statements = [...(cur.mixinOrder ?? []), ...(cur.includedHookMixins ?? [])];
  const written = statements.filter((s) => s.kind === kind).reverse();
  const flat = (kind === "include" ? cur.includes : cur.extends) ?? [];
  const ordered = written.flatMap((s) => s.names).filter((name) => flat.includes(name));
  return new Set([...ordered, ...[...flat].reverse()]);
}

/**
 * Every entity that contributes methods to `host`'s effective surface, `host`
 * first: `instance` through `includes`, `klass` through `extends` and, by the
 * `ActiveSupport::Concern` convention, the `ClassMethods` of each included module.
 * Nearest first: a later statement precedes an earlier one, and the first argument
 * of a statement its second (vendor/ruby/v3.3.11/eval.c:1139).
 */
export function ancestorsFor(
  host: RubyEntity,
  entityByFqn: ReadonlyMap<string, RubyEntity>,
): { instance: RubyEntity[]; klass: RubyEntity[] } {
  const seenI = new Set<string>([host.fqn]);
  const seenC = new Set<string>([host.fqn]);
  const instance: RubyEntity[] = [host];
  const klass: RubyEntity[] = [host];

  const walk = (cur: RubyEntity): void => {
    for (const ref of nearestFirst(cur, "extend")) {
      const target = resolveInclude(host, ref, entityByFqn);
      if (!target || seenC.has(target.fqn)) continue;
      seenC.add(target.fqn);
      klass.push(target);
    }
    for (const ref of nearestFirst(cur, "include")) {
      const target = resolveInclude(host, ref, entityByFqn);
      if (!target || seenI.has(target.fqn)) continue;
      seenI.add(target.fqn);
      instance.push(target);
      // The Rails convention: `include Foo` triggers `extend Foo::ClassMethods`
      // automatically via the included hook. Mirror that.
      const cm = entityByFqn.get(`${target.fqn}::ClassMethods`);
      if (cm && !seenC.has(cm.fqn)) {
        seenC.add(cm.fqn);
        klass.push(cm);
      }
      walk(target);
    }
  };
  walk(host);
  return { instance, klass };
}
