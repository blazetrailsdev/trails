import type { AbstractModel, Base } from "./base.js";
import type { AssociationOptions } from "./associations.js";
import { camelize, constantize, inquiry, singularize, tableize } from "@blazetrails/activesupport";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { rbFSend } from "@blazetrails/ruby-compat/object";

export interface DelegatedTypeOptions extends Omit<AssociationOptions, "scope"> {
  types: string[];
  scope?: (rel: any, owner?: any) => any;
  foreignKey?: string;
  foreignType?: string;
  primaryKey?: string;
}

export function delegatedType(
  this: AbstractModel,
  role: string,
  { types, ...options }: DelegatedTypeOptions,
): void {
  this.belongsTo(
    role,
    hashDelete(options as Record<string, unknown>, "scope") as DelegatedTypeOptions["scope"] | null,
    { ...options, polymorphic: true },
  );
  this.defineDelegatedTypeMethods(role, { types, options });
}

function defineMethod(mixin: any, methodName: string, body: (...args: any[]) => any): void {
  Object.defineProperty(mixin, methodName, {
    value: body,
    writable: true,
    configurable: true,
  });
}

/** @internal */
export function defineDelegatedTypeMethods(
  this: AbstractModel,
  role: string,
  { types, options }: { types: string[]; options: Omit<DelegatedTypeOptions, "types" | "scope"> },
): void {
  const primaryKey = options.primaryKey ?? "id";
  const roleType = options.foreignType ?? `${role}_type`;
  const roleId = options.foreignKey ?? `${role}_id`;

  Object.defineProperty(this, `${role}Types`, {
    get() {
      return types.map(String);
    },
    configurable: true,
  });

  Object.defineProperty(this.prototype, `${role}Class`, {
    get(this: Base) {
      const type = rbFSend(this, roleType) as string;
      return constantize(type) as typeof Base;
    },
    configurable: true,
  });
  rbClearMethodCache();

  Object.defineProperty(this.prototype, `${role}Name`, {
    get(this: Base) {
      return inquiry.call((rbFSend(this, `${role}Class`) as typeof Base).modelName.singular);
    },
    configurable: true,
  });
  rbClearMethodCache();

  defineMethod(
    this.prototype,
    `build${camelize(role, true)}`,
    function (this: Base, ...params: unknown[]): Base {
      const klass = rbFSend(this, `${role}Class`) as new (...params: unknown[]) => Base;
      const record = new klass(...params);
      rbFSend(this, `${role}=`, record);
      return record;
    },
  );

  for (const typeName of types) {
    const scopeSnake = tableize(typeName).replace(/\//g, "_");
    const singularSnake = singularize(scopeSnake);
    const scopeName = camelize(scopeSnake, false);
    const singularName = camelize(singularSnake, false);
    const predicateSuffix = camelize(singularSnake, true);

    this.scope(scopeName, function (this: any) {
      return this.where({ [roleType]: typeName });
    });

    const query = `is${predicateSuffix}`;
    defineMethod(this.prototype, query, function (this: Base): boolean {
      return rbFSend(this, roleType) === typeName;
    });

    Object.defineProperty(this.prototype, singularName, {
      get(this: Base) {
        if (rbFSend(this, query)) return rbFSend(this, role);
        return null;
      },
      configurable: true,
    });
    rbClearMethodCache();

    Object.defineProperty(this.prototype, camelize(`${singularSnake}_${primaryKey}`, false), {
      get(this: Base) {
        if (rbFSend(this, query)) return rbFSend(this, roleId);
        return null;
      },
      configurable: true,
    });
    rbClearMethodCache();
  }
}
