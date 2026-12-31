import { ArgumentError } from "@blazetrails/activemodel";
import { isPlainObject } from "@blazetrails/activesupport";
import { defineModule } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { AbstractModel, Base } from "../base.js";

import { Relation } from "../relation.js";
import { isDangerousClassMethod, isMethodDefinedWithin } from "../attribute-methods.js";
import { Default } from "./default.js";
import { Scoping } from "../namespaces.js";
import * as Named from "./named.js";

export type ScopeMethod<T extends Base, A extends unknown[] = []> = (...args: A) => Relation<T>;

export type ScopeOn<T extends Base, M extends Base, A extends unknown[] = []> = [T] extends [M]
  ? ScopeMethod<T, A>
  : never;

type CallableScope = { call(...args: any[]): any };

export function scope<T extends AbstractModel>(
  this: T,
  name: string,
  body:
    (((this: Relation<InstanceType<T>>, ...args: any[]) => any) & CallableScope) | CallableScope,
  block?: Record<string, (...args: any[]) => any>,
): void {
  const modelClass = this;

  if (!rbObjRespondTo(body, "call")) {
    throw new ArgumentError("The scope body needs to be callable.");
  }

  if (isDangerousClassMethod.call(modelClass, name)) {
    throw new ArgumentError(
      `You tried to define a scope named "${name}" on the model ` +
        `"${modelClass.name}", but Active Record already defined a class ` +
        `method with the same name.`,
    );
  }

  if (isMethodDefinedWithin.call(modelClass, name, Relation)) {
    throw new ArgumentError(
      `You tried to define a scope named "${name}" on the model ` +
        `"${modelClass.name}", but ActiveRecord::Relation already defined an ` +
        `instance method with the same name.`,
    );
  }

  const extension = block != null ? defineModule(block) : undefined;

  if (typeof body === "function") {
    rbModDefineMethod({ prototype: modelClass }, name, function (this: any, ...args: any[]) {
      let scope = this.all()._execScope(...args, body);
      if (extension) scope = scope.extending(extension);
      return scope;
    });
  } else {
    rbModDefineMethod({ prototype: modelClass }, name, function (this: any, ...args: any[]) {
      let scope = body.call(...args) || this.all();
      if (extension) scope = scope.extending(extension);
      return scope;
    });
  }

  modelClass.generateRelationMethod(name);
}

interface NamedHost {
  currentScope?(skipInheritedScope?: boolean): any;
  defaultScopes?: import("./default.js").DefaultScope[];
  relation?(): any;
}

export function scopeForAssociation(this: NamedHost, scope?: any): any {
  const rel = scope ?? this.relation?.();
  if (this.currentScope?.()?.isEmptyScope) {
    return rel;
  }
  return defaultScoped.call(this, rel);
}

export function defaultScoped(this: NamedHost, options: { allQueries?: boolean | null }): any;
export function defaultScoped(
  this: NamedHost,
  scope?: any,
  options?: { allQueries?: boolean | null },
): any;
export function defaultScoped(
  this: NamedHost,
  scope: any = this.relation!(),
  options: { allQueries?: boolean | null } = {},
): any {
  if (isPlainObject(scope)) {
    options = scope;
    scope = this.relation!();
  }
  return Default.buildDefaultScope.call(this, scope, { allQueries: options.allQueries }) || scope;
}

export function defaultExtensions(this: NamedHost): any[] {
  const scope = scopeForAssociation.call(this) || Default.buildDefaultScope.call(this);
  if (scope != null && scope !== false) {
    return scope.extensions;
  } else {
    return [];
  }
}

export const ClassMethods = {
  scope,
  scopeForAssociation,
  defaultScoped,
  defaultExtensions,
};

Scoping.Named = Named;
