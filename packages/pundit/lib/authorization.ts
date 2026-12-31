import {
  Concern,
  extend,
  upcaseFirst,
  type HashWithIndifferentAccess,
} from "@blazetrails/activesupport";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { defineModule, type Included } from "@blazetrails/ruby-compat/include";
import { rbFSend, rbModToS, rbObjClass, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { LegacyStore } from "./cache-store/legacy-store.js";
import {
  Context,
  newPolicy,
  type AuthorizedRecord,
  type PunditModel,
  type ResolvedScope,
} from "./context.js";
import { AuthorizationNotPerformedError, PolicyScopingNotPerformedError } from "./error.js";
import { Helper } from "./helper.js";
import { PolicyFinder, type PolicyClass, type ScopeClass } from "./policy-finder.js";

/** @noRailsEquivalent PERMANENT */
export interface Policy {
  [query: `is${string}`]: () => Promise<boolean>;
}

interface AuthorizationHost {
  actionName: string;
  params: { require(key: string): PermitParams };
  /** @internal */
  _pundit: Context | null | undefined;
  /** @internal */
  _punditPolicies: Hash<unknown, unknown> | null | undefined;
  /** @internal */
  _punditPolicyScopes: Hash<unknown, unknown> | null | undefined;
  /** @internal */
  _punditPolicyAuthorized: boolean | string | null | undefined;
  /** @internal */
  _punditPolicyScoped: boolean | string | null | undefined;
  pundit(): Context;
  punditUser(): unknown;
  currentUser(): unknown;
  isPunditPolicyAuthorized(): boolean;
  policies(): Hash<unknown, unknown>;
  policy(record: unknown): object;
  isPunditPolicyScoped(): boolean;
  policyScopes(): Hash<unknown, unknown>;
  punditPolicyScope(scope: unknown): unknown;
  punditParamsFor(record: unknown): PermitParams;
}

interface PermitParams {
  permit(...filters: unknown[]): PermitParams;
  toH(): HashWithIndifferentAccess<unknown>;
}

interface AuthorizationClass {
  helper(mod: object): void;
  helperMethod(...methods: string[]): void;
}

export const Authorization = defineModule(
  {},
  {
    /** @internal */
    pundit(this: AuthorizationHost): Context {
      return (this._pundit ??= new Context({
        user: this.punditUser(),
        policyCache: new LegacyStore(this.policies()),
      }));
    },

    /** @internal */
    punditUser(): unknown {
      return (this as unknown as AuthorizationHost).currentUser();
    },

    /** @internal */
    punditResetBang(this: AuthorizationHost): void {
      this._pundit = null;
      this._punditPolicies = null;
      this._punditPolicyScopes = null;
      this._punditPolicyAuthorized = null;
      this._punditPolicyScoped = null;
    },

    /** @internal */
    async authorize<const T>(
      record: T,
      query: string | { policyClass?: PolicyClass | null } | null = null,
      { policyClass = null }: { policyClass?: PolicyClass | null } = {},
    ): Promise<AuthorizedRecord<PunditModel<T>>> {
      const self = this as unknown as AuthorizationHost;
      if (query !== null && typeof query === "object") {
        ({ policyClass = null } = query);
        query = null;
      }
      query ??= `is${upcaseFirst(self.actionName)}`;

      self._punditPolicyAuthorized = true;

      return self.pundit().authorize(record, { query, policyClass });
    },

    /** @internal */
    skipAuthorization(this: AuthorizationHost): string {
      return (this._punditPolicyAuthorized = ":skipped");
    },

    /** @internal */
    isPunditPolicyAuthorized(this: AuthorizationHost): boolean {
      return !!this._punditPolicyAuthorized;
    },

    /** @internal */
    verifyAuthorized(this: AuthorizationHost): void {
      if (!this.isPunditPolicyAuthorized()) {
        throw new AuthorizationNotPerformedError(rbModToS(rbObjClass(this)));
      }
    },

    /** @internal */
    policies(this: AuthorizationHost): Hash<unknown, unknown> {
      return (this._punditPolicies ??= new Hash());
    },

    /** @internal */
    policy<P = Policy>(record: unknown): P {
      return (this as unknown as AuthorizationHost).pundit().policyBang(record) as P;
    },

    /** @internal */
    policyScope<const T>(
      scope: T,
      { policyScopeClass = null }: { policyScopeClass?: ScopeClass | null } = {},
    ): ResolvedScope<PunditModel<T>> {
      const self = this as unknown as AuthorizationHost;
      self._punditPolicyScoped = true;
      return (
        policyScopeClass != null
          ? newPolicy(policyScopeClass, self.punditUser(), scope).resolve()
          : self.punditPolicyScope(scope)
      ) as ResolvedScope<PunditModel<T>>;
    },

    /** @internal */
    skipPolicyScope(this: AuthorizationHost): string {
      return (this._punditPolicyScoped = ":skipped");
    },

    /** @internal */
    isPunditPolicyScoped(this: AuthorizationHost): boolean {
      return !!this._punditPolicyScoped;
    },

    /** @internal */
    verifyPolicyScoped(this: AuthorizationHost): void {
      if (!this.isPunditPolicyScoped()) {
        throw new PolicyScopingNotPerformedError(rbModToS(rbObjClass(this)));
      }
    },

    /** @internal */
    policyScopes(this: AuthorizationHost): Hash<unknown, unknown> {
      return (this._punditPolicyScopes ??= new Hash());
    },

    /** @internal */
    async permittedAttributes(
      this: AuthorizationHost,
      record: unknown,
      action: string = this.actionName,
    ): Promise<PermitParams> {
      const policy = this.policy(record);
      const methodName = rbObjRespondTo(policy, `permittedAttributesFor${upcaseFirst(action)}`)
        ? `permittedAttributesFor${upcaseFirst(action)}`
        : "permittedAttributes";
      return this.punditParamsFor(record).permit(...rbFArray(await rbFSend(policy, methodName)));
    },

    /** @internal */
    punditParamsFor(this: AuthorizationHost, record: unknown): PermitParams {
      return this.params.require(new PolicyFinder(record).paramKey());
    },
  },
  {
    /** @internal */
    punditPolicyScope(this: AuthorizationHost, scope: unknown): unknown {
      const policyScopes = this.policyScopes();
      const cached = policyScopes.get(scope);
      if (cached != null && cached !== false) return cached;
      const policyScope = this.pundit().policyScopeBang(scope);
      policyScopes.set(scope, policyScope);
      return policyScope;
    },
  },
);
extend(Authorization, Concern);
(
  Authorization as unknown as {
    included(base: null, block: (this: AuthorizationClass) => void): void;
  }
).included(null, function () {
  if (rbObjRespondTo(this, "helper")) this.helper(Helper);
  if (rbObjRespondTo(this, "helperMethod")) {
    this.helperMethod("policy");
    this.helperMethod("punditPolicyScope");
    this.helperMethod("punditUser");
  }
});

declare module "@blazetrails/actionview" {
  interface Base
    extends
      Included<typeof Helper>,
      Pick<Included<typeof Authorization>, "policy" | "punditPolicyScope" | "punditUser"> {}
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Authorization, null, "Pundit::Authorization"]]);
