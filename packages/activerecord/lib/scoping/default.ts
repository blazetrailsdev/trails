import { ArgumentError } from "@blazetrails/activemodel";
import { any } from "@blazetrails/activesupport";
import { methodCacheSerial, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { AbstractModel } from "../base.js";
import { Relation } from "../relation.js";
import { ScopeRegistry, isScopeAttributes as baseIsScopeAttributes } from "../scoping.js";
import { ActiveRecord, Scoping } from "../namespaces.js";

type DefaultScopeBody<R = any> = ((this: R) => any) | { call(): any };

export class DefaultScope {
  readonly scope: DefaultScopeBody;
  readonly allQueries: boolean;

  constructor(scope: DefaultScopeBody, allQueries = false) {
    this.scope = scope;
    this.allQueries = allQueries;
  }
}

export class Default {
  /** @internal */
  static buildDefaultScope(
    this: any,
    relation: any = this.relation(),
    { allQueries }: { allQueries?: boolean | null } = {},
  ): any {
    if (this.isAbstractClass()) return undefined;

    if (this.defaultScopeOverride == null) {
      this.defaultScopeOverride = !rbObjIsKindOf(
        ActiveRecord.Base,
        rbObjMethod(this, "defaultScope").owner(),
      );
    }

    if (this.defaultScopeOverride) {
      return evaluateDefaultScope.call(this, () => relation.scoping(() => this.defaultScope()));
    } else if (any(this.defaultScopes)) {
      return evaluateDefaultScope.call(this, () =>
        (this.defaultScopes as DefaultScope[]).reduce((combinedScope, scopeObj) => {
          if (isExecuteScope(allQueries, scopeObj)) {
            const scope =
              typeof scopeObj.scope === "function"
                ? scopeObj.scope
                : scopeObj.scope.call.bind(scopeObj.scope);

            return scope.call(combinedScope) || combinedScope;
          } else {
            return combinedScope;
          }
        }, relation),
      );
    }
  }

  static unscoped(this: AbstractModel, block?: () => any): any {
    return block ? this.relation().scoping(block) : this.relation();
  }
}

export function defaultScope<T extends AbstractModel>(
  this: T,
  scope: DefaultScopeBody<Relation<InstanceType<T>>>,
  options?: { allQueries?: boolean },
): void;
export function defaultScope<T extends AbstractModel>(
  this: T,
  scope: DefaultScopeBody<Relation<InstanceType<T>>>,
  allQueries?: boolean,
): void;
export function defaultScope<T extends AbstractModel>(
  this: T,
  scope: DefaultScopeBody<Relation<InstanceType<T>>>,
  optionsOrAllQueries?: { allQueries?: boolean } | boolean,
): void {
  if (scope instanceof Relation || !rbObjRespondTo(scope, "call")) {
    throw new ArgumentError(
      "Support for calling #default_scope without a block is removed. For " +
        "example instead of `default_scope where(color: 'red')`, please use " +
        "`default_scope { where(color: 'red') }`. (Alternatively you can just " +
        "redefine self.default_scope.)",
    );
  }

  const allQueries =
    typeof optionsOrAllQueries === "boolean"
      ? optionsOrAllQueries
      : (optionsOrAllQueries?.allQueries ?? false);

  const scopeObj = new DefaultScope(scope, allQueries);
  this.defaultScopes = [...this.defaultScopes, scopeObj];
}

export function unscoped<T extends AbstractModel>(this: T): Relation<InstanceType<T>>;
export function unscoped<T extends AbstractModel, R>(
  this: T,
  block: () => R | Promise<R>,
): Promise<R>;
export function unscoped<T extends AbstractModel, R>(
  this: T,
  block?: () => R | Promise<R>,
): Relation<InstanceType<T>> | Promise<R> {
  return Default.unscoped.call(this, block) as Relation<InstanceType<T>> | Promise<R>;
}

/**
 * @inventedArm rbObjIsKindOf — PERMANENT
 * @inventedArm rbObjMethod — PERMANENT
 * @inventedArm owner — PERMANENT
 * @perf 600ns — PERMANENT
 */
export function isScopeAttributes(this: {
  currentScope?(skipInheritedScope?: boolean): unknown;
  defaultScopes: DefaultScope[];
}): boolean {
  if (baseIsScopeAttributes.call(this) || any(this.defaultScopes)) {
    return true;
  }
  const method = (this as { defaultScope?: unknown }).defaultScope;
  let memo = _defaultScopeOwners.get(this);
  if (memo === undefined || memo.serial !== methodCacheSerial || memo.method !== method) {
    memo = {
      serial: methodCacheSerial,
      method,
      overridden: !rbObjIsKindOf(ActiveRecord.Base, rbObjMethod(this, "defaultScope").owner()),
    };
    _defaultScopeOwners.set(this, memo);
  }
  return memo.overridden;
}

/** @perf 600ns — PERMANENT */
const _defaultScopeOwners = new WeakMap<
  object,
  { serial: number; method: unknown; overridden: boolean }
>();

export function isDefaultScopes(
  this: { defaultScopes?: DefaultScope[] },
  options?: { allQueries?: boolean },
): boolean {
  const scopes = this.defaultScopes ?? [];
  if (options?.allQueries) {
    return scopes.some((s) => s.allQueries);
  }
  return scopes.length > 0;
}

/** @internal */
function isExecuteScope(
  allQueries: boolean | null | undefined,
  defaultScopeObj: DefaultScope,
): boolean {
  return allQueries == null || (!!allQueries && defaultScopeObj.allQueries);
}

/** @internal */
export function isIgnoreDefaultScope(this: AbstractModel): boolean {
  return !!ScopeRegistry.ignoreDefaultScope(this.baseClass);
}

/** @internal */
function setIgnoreDefaultScope(this: AbstractModel, ignore: boolean | null): void {
  ScopeRegistry.setIgnoreDefaultScope(this.baseClass, ignore);
}

/** @internal */
function evaluateDefaultScope(this: AbstractModel, fn: () => unknown): unknown {
  if (isIgnoreDefaultScope.call(this)) return undefined;

  try {
    setIgnoreDefaultScope.call(this, true);
    return fn();
  } finally {
    setIgnoreDefaultScope.call(this, false);
  }
}

Scoping.Default = Default;
