import { EachValidator, ArgumentError } from "@blazetrails/activemodel";
import { kernelArray } from "@blazetrails/activesupport";
import {
  rbClassSuperclass,
  rbModSingletonP,
  rbObjAsString,
  rbObjRespondTo,
  rtest,
  toS,
} from "@blazetrails/ruby-compat/object";
import { UnknownPrimaryKey } from "../errors.js";
import { stripThenable } from "@blazetrails/activesupport";
import type { Base } from "../base.js";
import type { Relation } from "../relation.js";
import type { SingularAssociation } from "../associations/singular-association.js";

type Scope = Omit<Relation<Base>, "then" | "catch" | "finally">;

export function validatesUniquenessOf(
  this: {
    _mergeAttributes(attrNames: unknown[]): Record<string, unknown>;
    validatesWith(validatorClass: unknown, opts: Record<string, unknown>): void;
  },
  ...attrNames: unknown[]
): void {
  this.validatesWith(UniquenessValidator, this._mergeAttributes(attrNames));
}

export class UniquenessValidator extends EachValidator {
  private _klass: typeof Base;

  /** @internal */
  protected _covered: string[] | null = null;

  /** @internal */
  declare isCoveredByUniqueIndex: typeof isCoveredByUniqueIndex;

  constructor(options: Record<string, unknown>) {
    if (rtest(options.conditions) && !rbObjRespondTo(options.conditions, "call")) {
      throw new ArgumentError(
        `${rbObjAsString(options.conditions)} was passed as :conditions but is not callable. ` +
          "Pass a callable instead: `conditions: -> { where(approved: true) }`",
      );
    }
    if (!kernelArray(options.scope).every((scope) => typeof scope === "string")) {
      throw new ArgumentError(
        `${rbObjAsString(options.scope)} is not supported format for :scope option. ` +
          "Pass a symbol or an array of symbols instead: `scope: :user_id`",
      );
    }
    super(options);
    this._klass = options.class as typeof Base;
    if (rbModSingletonP(this._klass)) this._klass = rbClassSuperclass(this._klass) as typeof Base;
  }

  async validateEach(record: Base, attribute: string, value: unknown): Promise<void> {
    const finderClass = this.findFinderClassFor(record)!;
    value = mapEnumAttribute(finderClass, attribute, value);

    if (record.isPersisted() && !(await isValidationNeeded(this, finderClass, record, attribute))) {
      return;
    }

    let relation = await this.buildRelation(finderClass, attribute, value);
    if (record.isPersisted()) {
      if (finderClass.primaryKey != null) {
        relation = relation.where().not(new Map([[finderClass.primaryKey, [record.idInDatabase]]]));
      } else {
        throw new UnknownPrimaryKey(
          finderClass,
          "Cannot validate uniqueness for persisted record without primary key.",
        );
      }
    }
    relation = await this.scopeRelation(record, relation);

    if (rtest(this.options.conditions)) {
      const conditions = this.options.conditions as (this: Scope, record?: Base) => Scope;
      relation =
        conditions.length === 0 ? conditions.call(relation) : conditions.call(relation, record);
    }

    if (await relation.isExists()) {
      const { caseSensitive, scope, conditions, ...errorOptions } = this.options;
      errorOptions.value = value;

      record.errors.add(attribute, ":taken", errorOptions);
    }
  }

  /** @internal */
  private findFinderClassFor(record: Base): typeof Base | null {
    let currentClass = record.constructor;
    let foundClass: typeof Base | null = null;
    for (;;) {
      if (!currentClass.isAbstractClass()) foundClass = currentClass;
      if (currentClass === this._klass) break;
      currentClass = rbClassSuperclass(currentClass) as typeof Base;
    }
    return foundClass;
  }

  /** @internal */
  protected async buildRelation(
    klass: typeof Base,
    attribute: string,
    value: unknown,
  ): Promise<Scope> {
    const relation = klass.unscoped();
    let none: Scope | null = null;
    const comparison = await klass.withConnection((connection) =>
      relation.bindAttribute(attribute, value, (attr, bind) => {
        if (bind.isUnboundable()) {
          none = relation.noneBang();
          return null;
        }

        if (!("caseSensitive" in this.options) || bind.isNil()) {
          return connection.defaultUniquenessComparison(attr, bind);
        } else if (this.options.caseSensitive) {
          return connection.caseSensitiveComparison(attr, bind);
        } else {
          return connection.caseInsensitiveComparison(attr, bind);
        }
      }),
    );

    return stripThenable(none ?? (relation.whereBang(comparison) as Relation<Base>));
  }

  /** @internal */
  private async scopeRelation(record: Base, relation: Scope): Promise<Scope> {
    for (const scopeItem of kernelArray(this.options.scope as string | string[])) {
      const scopeValue = record.constructor._reflectOnAssociation(scopeItem)
        ? await (record.association(scopeItem) as SingularAssociation).reader
        : record.readAttribute(scopeItem);
      relation = relation.where({ [scopeItem]: scopeValue });
    }

    return stripThenable(relation);
  }
}

/** @internal */
async function isValidationNeeded(
  validator: UniquenessValidator,
  klass: typeof Base,
  record: Base,
  attribute: string,
): Promise<boolean> {
  const options = validator.options;
  if (options.conditions || Object.hasOwn(options, "caseSensitive")) {
    return true;
  }
  const scope = Array.isArray(options.scope)
    ? (options.scope as string[])
    : options.scope
      ? [options.scope as string]
      : [];
  const attrs = resolveAttributes(record, [...scope, attribute]);
  const anyChangedOrNull = attrs.some(
    (a) => record.attributeChanged?.(a) || record.readAttribute?.(a) == null,
  );
  if (anyChangedOrNull) return true;
  return !(await validator.isCoveredByUniqueIndex(klass, record, attribute, scope));
}

/** @internal */
async function isCoveredByUniqueIndex(
  this: UniquenessValidator,
  klass: typeof Base,
  record: Base,
  attribute: string,
  scope: string[],
): Promise<boolean> {
  const validator = this;
  if (validator._covered == null) {
    const indexes = await tableIndexes(klass);
    const covered: string[] = [];
    for (const attr of (validator.attributes ?? []).map((a: unknown) => String(a))) {
      const attributes = resolveAttributes(record, [...scope, attr]);
      const isCovered = indexes.some((index) => {
        if (!index.unique || index.where != null) return false;
        const columns = Array.isArray(index.columns) ? index.columns : [index.columns];
        return columns.every((c) => attributes.includes(String(c)));
      });
      if (isCovered) covered.push(attr);
    }
    validator._covered = covered;
  }
  return validator._covered.includes(String(attribute));
}

/** @internal */
async function tableIndexes(
  klass: typeof Base,
): Promise<{ unique?: boolean; where?: string | null; columns?: unknown }[]> {
  const tableName = klass?.tableName;
  if (!klass || !tableName) return [];

  type Index = { unique?: boolean; where?: string | null; columns?: unknown };

  const cache = klass.connectionPool().schemaCache;
  if (!cache || typeof cache.indexes !== "function") return [];
  return await cache.indexes(tableName);
}

/** @internal */
function resolveAttributes(record: Base, attributes: string[]): string[] {
  const out: string[] = [];
  for (const attr of attributes) {
    const ctor = record.constructor;
    const refl = ctor._reflectOnAssociation?.(String(attr));
    if (!refl) {
      out.push(String(attr));
      continue;
    }
    const fk = refl.foreignKey();
    if (Array.isArray(fk)) out.push(...fk);
    else if (fk != null) out.push(fk);
    if (refl.isPolymorphic() && refl.foreignType) out.push(refl.foreignType);
  }
  return out.filter((x) => x != null);
}

/** @internal */
function mapEnumAttribute(klass: typeof Base, attribute: string, value: unknown): unknown {
  const mapping = klass.definedEnums[toS(attribute)];
  if (value != null && value !== false && mapping != null) value = mapping.get(value as string);
  return value;
}

UniquenessValidator.prototype.isCoveredByUniqueIndex = isCoveredByUniqueIndex;

export const ClassMethods = { validatesUniquenessOf };
