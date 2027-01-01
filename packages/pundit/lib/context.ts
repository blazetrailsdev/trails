import type { Base, Relation } from "@blazetrails/activerecord";
import { stripThenable, type Thenless } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbObjAsString, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import type { Policy } from "./authorization.js";
import type { CacheStoreInterface } from "./cache-store.js";
import { NullStore } from "./cache-store/null-store.js";
import { InvalidConstructorError, NotAuthorizedError } from "./error.js";
import { PolicyFinder, type PolicyClass, type ScopeClass } from "./policy-finder.js";

/** @noRailsEquivalent PERMANENT */
export type PunditModel<T> = T extends readonly [...unknown[], infer Last]
  ? Last
  : T extends readonly (infer Element)[]
    ? Element
    : T;

/** @noRailsEquivalent PERMANENT */
export type AuthorizedRecord<T> = T extends { then: unknown } ? Thenless<T> : T;

/** @noRailsEquivalent PERMANENT */
export type ResolvedScope<T> = T extends abstract new (...args: never) => infer Model
  ? Model extends Base
    ? Relation<Model>
    : T extends { all(this: T): infer Scope }
      ? Scope
      : unknown
  : T extends { all(this: T): infer Scope }
    ? Scope
    : T;

/**
 * `klass.new(user, record)`. Ruby raises `ArgumentError` where `initialize`
 * does not take two arguments (`vendor/ruby/v3.3.11/vm_insnhelper.c:2790`
 * `argument_arity_error`); a JS constructor ignores the extra ones, so the
 * count is read from the `length` of the nearest class that declares a
 * required parameter. A promise is refused as either argument: a policy would
 * read it as a present, truthy user or record.
 *
 * @noRailsEquivalent PERMANENT
 */
export function newPolicy<T extends object>(
  klass: { prototype: T },
  user: unknown,
  record: unknown,
): T {
  for (const [name, value] of Object.entries({ user, record })) {
    if (value instanceof Promise) {
      throw new TypeError(
        `${rbObjAsString(klass)} was given a promise as its ${name}: await the ${name} first`,
      );
    }
  }

  let arity = 0;
  for (
    let link: unknown = klass;
    typeof link === "function" && link !== Function.prototype && arity === 0;
    link = Object.getPrototypeOf(link)
  ) {
    arity = link.length;
  }
  if (arity > 2) {
    throw new ArgumentError(`wrong number of arguments (given 2, expected ${arity})`);
  }
  const policy = rbClassNewInstance(klass, user, record);
  if (arity === 0) throw new ArgumentError("wrong number of arguments (given 2, expected 0)");
  return policy;
}

export class Context {
  readonly user: unknown;
  readonly policyCache: CacheStoreInterface;

  constructor({
    user,
    policyCache = NullStore.instance,
  }: {
    user: unknown;
    policyCache?: CacheStoreInterface;
  }) {
    this.user = user;
    this.policyCache = policyCache;
  }

  async authorize<const T>(
    possiblyNamespacedRecord: T,
    { query, policyClass }: { query: string; policyClass: PolicyClass | null },
  ): Promise<AuthorizedRecord<PunditModel<T>>> {
    const record = this.punditModel(possiblyNamespacedRecord);
    const policy =
      policyClass != null
        ? newPolicy(policyClass, this.user, record)
        : this.policyBang(possiblyNamespacedRecord);

    const permitted = await rbFSend(policy, query);
    if (permitted == null || permitted === false) {
      throw new NotAuthorizedError({ query, record, policy });
    }

    return (
      rbObjRespondTo(record, "then") ? stripThenable(record as object) : record
    ) as AuthorizedRecord<PunditModel<T>>;
  }

  policy<P = Policy>(record: unknown): P | null {
    return this.cachedFind(record, (finder) => finder.policy()) as P | null;
  }

  policyBang<P = Policy>(record: unknown): P {
    return this.cachedFind(record, (finder) => finder.policyBang()) as P;
  }

  policyScope<const T>(scope: T): ResolvedScope<PunditModel<T>> | null {
    const policyScopeClass = this.policyFinder(scope).scope();
    if (policyScopeClass == null) return null;

    let policyScope: InstanceType<ScopeClass>;
    try {
      policyScope = newPolicy(policyScopeClass, this.user, this.punditModel(scope));
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      throw new InvalidConstructorError(
        `Invalid #<${rbObjAsString(policyScopeClass)}> constructor is called`,
      );
    }

    return policyScope.resolve() as ResolvedScope<PunditModel<T>>;
  }

  policyScopeBang<const T>(scope: T): ResolvedScope<PunditModel<T>> {
    const policyScopeClass = this.policyFinder(scope).scopeBang();

    let policyScope: InstanceType<ScopeClass>;
    try {
      policyScope = newPolicy(policyScopeClass, this.user, this.punditModel(scope));
    } catch (e) {
      if (!(e instanceof ArgumentError)) throw e;
      throw new InvalidConstructorError(
        `Invalid #<${rbObjAsString(policyScopeClass)}> constructor is called`,
      );
    }

    return policyScope.resolve() as ResolvedScope<PunditModel<T>>;
  }

  /** @internal */
  private cachedFind(
    record: unknown,
    block: (finder: PolicyFinder) => PolicyClass | null,
  ): object | null {
    return this.policyCache.fetch({ user: this.user, record }, () => {
      const klass = block(this.policyFinder(record));
      if (klass == null) return null;

      const model = this.punditModel(record);

      try {
        return newPolicy(klass, this.user, model);
      } catch (e) {
        if (!(e instanceof ArgumentError)) throw e;
        throw new InvalidConstructorError(
          `Invalid #<${rbObjAsString(klass)}> constructor is called`,
        );
      }
    });
  }

  /** @internal */
  private policyFinder(record: unknown): PolicyFinder {
    return new PolicyFinder(record);
  }

  /** @internal */
  private punditModel(record: unknown): unknown {
    return Array.isArray(record) ? (record.at(-1) ?? null) : record;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Context, null, "Pundit::Context"]]);
