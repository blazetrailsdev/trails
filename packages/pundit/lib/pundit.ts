import "./trailtie.js";
import { rbFCallerLocations } from "@blazetrails/ruby-compat/backtrace-location";
import { classModule, constSet, include, included } from "@blazetrails/ruby-compat/include";
import { File } from "@blazetrails/ruby-compat/file";
import { LOAD_PATH } from "@blazetrails/ruby-compat/load";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Authorization, type Policy } from "./authorization.js";
import { CacheStore } from "./cache-store.js";
import { LegacyStore, type PolicyHash } from "./cache-store/legacy-store.js";
import { Context, type AuthorizedRecord, type PunditModel, type ResolvedScope } from "./context.js";
import {
  AuthorizationNotPerformedError,
  Error,
  InvalidConstructorError,
  NotAuthorizedError,
  NotDefinedError,
  PolicyScopingNotPerformedError,
} from "./error.js";
import { Helper } from "./helper.js";
import { PolicyFinder, type PolicyClass } from "./policy-finder.js";
import { VERSION } from "./version.js";

export type { Policy } from "./authorization.js";
export type { PolicyClass, ScopeClass } from "./policy-finder.js";
export {
  Authorization,
  AuthorizationNotPerformedError,
  CacheStore,
  Context,
  Error,
  Helper,
  InvalidConstructorError,
  NotAuthorizedError,
  NotDefinedError,
  PolicyFinder,
  PolicyScopingNotPerformedError,
  VERSION,
};

export class Pundit {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly SUFFIX = PolicyFinder.SUFFIX;

  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION: typeof VERSION = VERSION;
  static readonly Authorization: typeof Authorization = Authorization;
  static readonly AuthorizationNotPerformedError: typeof AuthorizationNotPerformedError =
    AuthorizationNotPerformedError;
  static readonly CacheStore: typeof CacheStore = CacheStore;
  static readonly Context: typeof Context = Context;
  static readonly Error: typeof Error = Error;
  static readonly Helper: typeof Helper = Helper;
  static readonly InvalidConstructorError: typeof InvalidConstructorError = InvalidConstructorError;
  static readonly NotAuthorizedError: typeof NotAuthorizedError = NotAuthorizedError;
  static readonly NotDefinedError: typeof NotDefinedError = NotDefinedError;
  static readonly PolicyFinder: typeof PolicyFinder = PolicyFinder;
  static readonly PolicyScopingNotPerformedError: typeof PolicyScopingNotPerformedError =
    PolicyScopingNotPerformedError;

  /**
   * @missingRailsArgs caller_locations — PERMANENT
   * @noRailsEquivalent PERMANENT
   */
  static [included](base: abstract new (...args: never[]) => unknown): void {
    const location = rbFCallerLocations(2, 1)[0];
    warn(
      "'include Pundit' is deprecated. Please use 'include Pundit::Authorization' instead.\n" +
        ` (called from ${location.label} at ${location.path}:${location.lineno})\n`,
    );
    include(base, Authorization);
  }

  static async authorize<const T>(
    user: unknown,
    record: T,
    query: string,
    {
      policyClass = null,
      cache = null,
    }: { policyClass?: PolicyClass | null; cache?: PolicyHash | null } = {},
  ): Promise<AuthorizedRecord<PunditModel<T>>> {
    let context: Context;
    if (cache != null) {
      const policyCache = new LegacyStore(cache);
      context = new Context({ user, policyCache });
    } else {
      context = new Context({ user });
    }

    return context.authorize(record, { query, policyClass });
  }

  static policyScope<const T>(user: unknown, scope: T): ResolvedScope<PunditModel<T>> | null {
    return new Context({ user }).policyScope(scope);
  }

  static policyScopeBang<const T>(user: unknown, scope: T): ResolvedScope<PunditModel<T>> {
    return new Context({ user }).policyScopeBang(scope);
  }

  static policy<P = Policy>(user: unknown, record: unknown): P | null {
    return new Context({ user }).policy(record);
  }

  static policyBang<P = Policy>(user: unknown, record: unknown): P {
    return new Context({ user }).policyBang(record);
  }
}

constSet(TopLevel, "Pundit", Pundit);

const LIB = File.expandPath(decodeURIComponent(new URL(".", import.meta.url).pathname));
if (!LOAD_PATH.includes(LIB)) LOAD_PATH.push(LIB);
