import type { AssociationReflection, ThroughReflection } from "../reflection.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { eachWithObject } from "@blazetrails/ruby-compat/enumerable";
import { hashAset, update } from "@blazetrails/ruby-compat/hash";
import { rbObjDup, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import {
  rbCBasicObject as BasicObject,
  rbFSend,
  rbObjAsString as toS,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { Set } from "@blazetrails/ruby-compat/set";
import type * as Arel from "@blazetrails/arel";
import { arelNode, Nodes, sql } from "@blazetrails/arel";
import { kernelArray, stringifyKeys, Tryable, wrap } from "@blazetrails/activesupport";

import { QueryAttribute } from "./query-attribute.js";
import { ArrayHandler } from "./predicate-builder/array-handler.js";
import { RangeHandler } from "./predicate-builder/range-handler.js";
import { BasicObjectHandler } from "./predicate-builder/basic-object-handler.js";
import { RelationHandler } from "./predicate-builder/relation-handler.js";
import {
  deferUntilSchemaLoads,
  DeferredPluck,
} from "./predicate-builder/deferred-distinct-pk-in.js";
import { AssociationQueryValue } from "./predicate-builder/association-query-value.js";
import { ActiveRecord } from "../namespaces.js";
import { PolymorphicArrayValue } from "./predicate-builder/polymorphic-array-value.js";
import type { TableMetadata } from "../table-metadata.js";

export class PredicateBuilder {
  declare static ArrayHandler: typeof ArrayHandler;
  declare static BasicObjectHandler: typeof BasicObjectHandler;
  declare static RangeHandler: typeof RangeHandler;
  declare static RelationHandler: typeof RelationHandler;
  private _table: TableMetadata;

  /** @internal */
  get table(): TableMetadata {
    return this._table;
  }

  protected set table(value: TableMetadata) {
    this._table = value;
  }
  private handlers: Array<[any, { call(attr: Arel.Attribute, value: any): Nodes.Node }]> = [];

  constructor(table: TableMetadata) {
    this._table = table;

    this.registerHandler(BasicObject, new BasicObjectHandler(this));
    this.registerHandler(Range, new RangeHandler(this));
    this.registerHandler(ActiveRecord.Relation, new RelationHandler());
    this.registerHandler(Array, new ArrayHandler(this));
    this.registerHandler(Set, new ArrayHandler(this));
  }

  buildFromHash(
    attributes: Attributes,
    block?: (tableName: string) => unknown,
  ): (Nodes.Node | Nodes.SqlLiteral)[] {
    attributes = this.convertDotNotationToHash(attributes);
    return this.expandFromHash(attributes, block);
  }

  /** @inventedArm if — PERMANENT */
  protected expandFromHash(
    attributes: Attributes,
    block?: (tableName: string) => unknown,
  ): (Nodes.Node | Nodes.SqlLiteral)[] {
    const entries = entriesOf(attributes);
    if (entries.length === 0) return [sql("1=0", { retryable: true })];

    return entries.flatMap(([key, value]) => {
      let associatedReflection: AssociationReflection | ThroughReflection | null;
      if (value instanceof DeferredPluck) {
        const arelTable = this.table.arelTable;
        return value.in(
          Array.isArray(key)
            ? new Nodes.Grouping(key.map((col) => arelTable.get(col)))
            : arelTable.get(key),
        );
      }

      if (Array.isArray(key) && key.length === 1) {
        key = key[0];
        value = (value as unknown[]).flat(Infinity);
      }

      if (Array.isArray(key)) {
        const cols = key;
        const queries = kernelArray(value).map((idsSet) => {
          if (!Array.isArray(idsSet)) {
            throw new ArgumentError(`Expected corresponding value for ${toS(cols)} to be an Array`);
          }
          return this.expandFromHash(
            this.convertDotNotationToHash(
              Object.fromEntries(cols.map((col, i) => [col, idsSet[i] ?? null])),
            ),
          );
        });
        return this.groupingQueries(queries);
      } else if (isHash(value) && !this.table.hasColumn(key)) {
        return this.table
          .associatedTable(key, block as (name: string) => never)
          .predicateBuilder.expandFromHash(stringifyKeys(value));
      } else if ((associatedReflection = this.table.associatedWith(key)) != null) {
        let klass: QueryValueClass | undefined;

        if (associatedReflection.isPolymorphic()) {
          if (!Array.isArray(value)) value = [value];
          klass = PolymorphicArrayValue as QueryValueClass;
        } else if (associatedReflection.isThroughReflection()) {
          const associatedTable = this.table.associatedTable(key);

          return associatedTable.predicateBuilder.expandFromHash(
            new Map([[associatedTable.primaryKey, value]]),
          );
        }

        klass ||= AssociationQueryValue;
        const queries = new klass(associatedReflection as AssociationReflection, value)
          .queries()
          .map((query) =>
            isSameHash(query, attributes) ? [this.get(key, value)] : this.expandFromHash(query),
          );

        return this.groupingQueries(queries);
      } else if (this.table.aggregatedWith(key)) {
        const mapping: [string, string][] = this.table.reflectOnAggregation(key).mapping();
        let values: unknown[] = value === null || value === undefined ? [null] : wrap(value);
        if (mapping.length === 1 || values.length === 0) {
          const [columnName, aggrAttr] = mapping[0];
          values = values.map((object) =>
            rbObjRespondTo(object, aggrAttr) ? rbFSend(object, aggrAttr) : object,
          );
          return this.get(columnName, values);
        } else {
          const queries = values.map((object) =>
            mapping.map(([fieldAttr, aggregateAttr]) =>
              this.get(fieldAttr, Tryable.tryBang(object, aggregateAttr)),
            ),
          );

          return this.groupingQueries(queries);
        }
      } else {
        return this.get(key, value);
      }
    });
  }

  /** @internal */
  private groupingQueries(
    queries: (Nodes.Node | Nodes.SqlLiteral)[][],
  ): (Nodes.Node | Nodes.SqlLiteral)[];
  private groupingQueries(
    queries: (Nodes.Node | Nodes.SqlLiteral)[][] | (Nodes.Node | Nodes.SqlLiteral)[] | Nodes.Or,
  ): (Nodes.Node | Nodes.SqlLiteral)[] {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- TS 7 narrows through this cast, which typescript-eslint's TS 6 checker reads as unnecessary
    queries = queries as (Nodes.Node | Nodes.SqlLiteral)[][];
    if (queries.length === 1) return queries[0];
    queries = queries.map((query) =>
      query.reduce((left, right) => (left as Nodes.Node).and(right as Nodes.Node)),
    );
    queries = new Nodes.Or(queries);
    return [new Nodes.Grouping(queries)];
  }

  get(attrName: string, value: unknown, operator: string | null = null): Nodes.Node {
    return this.build(this.table.arelTable.get(attrName), value, operator);
  }

  /** @missingRailsName name — PERMANENT */
  build(attribute: Arel.Attribute, value: unknown, operator: string | null = null): Nodes.Node {
    if (respondsToId(value)) value = value.id;
    const given = operator;
    const node = (value: unknown): Nodes.Node => {
      let operator = given;
      if (
        rtest(
          (operator ||= (rtest(this.table.type(toS(attribute.name)).isForceEquality(value)) &&
            "eq") as string | null),
        )
      ) {
        const bind = this.buildBindAttribute(toS(attribute.name), value);
        return rbFSend(attribute, operator, bind) as Nodes.Node;
      } else {
        return this.handlerFor(value).call(attribute, value);
      }
    };
    if (operator || value === null || typeof value !== "object") return node(value);
    if (value instanceof ActiveRecord.Relation || arelNode(value)) return node(value);
    return deferUntilSchemaLoads(this.table, toS(attribute.name), value, node);
  }

  registerHandler(
    klass: any,
    handler: { call(attr: Arel.Attribute, value: any): Nodes.Node },
  ): void {
    this.handlers.unshift([klass, handler]);
  }

  buildBindAttribute(columnName: string, value: unknown): QueryAttribute {
    return deferUntilSchemaLoads(
      this.table,
      columnName,
      value,
      (value) => new QueryAttribute(columnName, value, this.table.type(columnName)),
    );
  }

  resolveArelAttribute(
    tableName: string,
    columnName: string,
    fallback?: (name: string) => unknown,
  ): Arel.Attribute {
    return this.table
      .associatedTable(tableName, fallback as (name: string) => never)
      .arelTable.get(columnName);
  }

  with(table: TableMetadata): PredicateBuilder {
    const builder = new PredicateBuilder(table);
    builder.handlers = this.handlers;
    return builder;
  }

  static references(attributes: string[] | Attributes): Nodes.SqlLiteral[] {
    let idx: number;
    return eachWithObject(
      entriesOf(attributes),
      [] as Nodes.SqlLiteral[],
      ([key, value], result) => {
        if (isHash(value)) {
          result.push(sql(key as string, { retryable: true }));
        } else if ((idx = key.lastIndexOf(".")) !== -1) {
          result.push(sql((key as string).slice(0, idx), { retryable: true }));
        }
      },
    );
  }

  references(): string[] {
    return [];
  }

  private convertDotNotationToHash(attributes: Attributes): Attributes {
    let existing: Record<string, unknown> | undefined;
    let idx: number;
    return eachWithObject(
      entriesOf(attributes),
      new Map<string | string[], unknown>(),
      ([key, value], converted) => {
        if (isHash(value)) {
          if ((existing = converted.get(key) as Record<string, unknown> | undefined)) {
            // eslint-disable-next-line blazetrails/ruby-compat-native-required -- either side may be a Map
            update(existing, value);
          } else {
            converted.set(key, value instanceof Map ? rbObjDup(value) : { ...value });
          }
        } else if ((idx = key.lastIndexOf(".")) !== -1) {
          const [tableName, columnName] = [
            (key as string).slice(0, idx),
            (key as string).slice(idx + 1),
          ];

          if ((existing = converted.get(tableName) as Record<string, unknown> | undefined)) {
            hashAset(existing, columnName, value);
          } else {
            converted.set(tableName, { [columnName]: value });
          }
        } else {
          converted.set(key, value);
        }
      },
    );
  }

  private handlerFor(object: unknown): { call(attr: Arel.Attribute, value: any): Nodes.Node } {
    return (this.handlers.find(([klass]) => rbObjIsKindOf(object, klass))!.at(-1) ?? null) as {
      call(attr: Arel.Attribute, value: any): Nodes.Node;
    };
  }
}

ActiveRecord.PredicateBuilder = PredicateBuilder;
PredicateBuilder.ArrayHandler = ArrayHandler;
PredicateBuilder.BasicObjectHandler = BasicObjectHandler;
PredicateBuilder.RangeHandler = RangeHandler;
PredicateBuilder.RelationHandler = RelationHandler;

type Attributes = Record<string, unknown> | Map<unknown, unknown>;
type QueryValueClass = new (
  ...args: ConstructorParameters<typeof AssociationQueryValue>
) => AssociationQueryValue | PolymorphicArrayValue;

function entriesOf(attributes: string[] | Attributes): [string | string[], unknown][] {
  if (Array.isArray(attributes)) return attributes.map((key) => [key, undefined]);
  return attributes instanceof Map
    ? ([...attributes] as [string | string[], unknown][])
    : Object.entries(attributes);
}

function respondsToId(value: unknown): value is { id: unknown } {
  return (
    value != null &&
    typeof value === "object" &&
    !isPlainObject(value) &&
    rbObjRespondTo(value, "id")
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isHash(value: unknown): value is Record<string, unknown> {
  return value instanceof Map || isPlainObject(value);
}

function isSameHash(a: Attributes, b: Attributes): boolean {
  const aEntries = entriesOf(a);
  const bEntries = entriesOf(b);
  if (aEntries.length !== bEntries.length) return false;
  for (const [k, v] of aEntries) {
    const other = bEntries.find(([bk]) => isSameValue(bk, k));
    if (!other || !isSameValue(v, other[1])) return false;
  }
  return true;
}

function isSameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => isSameValue(v, b[i]));
  }
  return false;
}
