import type * as Arel from "@blazetrails/arel";
import { arelNode, Nodes, sql, TreeManager, type ArelNode } from "@blazetrails/arel";
import type { Relation } from "../../relation.js";
import type { Base } from "../../base.js";
import { deepDup, isPlainObject } from "@blazetrails/activesupport";
import { Substitute } from "../../statement-cache.js";
import type { TableMetadata } from "../../table-metadata.js";
import { ActiveRecord } from "../../namespaces.js";
import { FromClause } from "../from-clause.js";
import { QueryAttribute } from "../query-attribute.js";
import { WhereClause } from "../where-clause.js";

type DeferredIds = { ids(): unknown[] | Promise<unknown[]> };

/** @noRailsEquivalent PERMANENT */
export class DeferredPluck implements PromiseLike<unknown[]> {
  private plucked?: Promise<unknown[]>;

  /** @noRailsEquivalent PERMANENT */
  constructor(
    private readonly relation: Relation<Base, boolean>,
    private readonly columnNames: string[],
  ) {}

  /** @noRailsEquivalent PERMANENT */
  ids(): Promise<unknown[]> {
    return (this.plucked ??= this.relation.pluck(...this.columnNames).catch((error) => {
      this.plucked = undefined;
      throw error;
    }));
  }

  /** @noRailsEquivalent PERMANENT */
  then<A = unknown[], B = never>(
    onfulfilled?: ((value: unknown[]) => A | PromiseLike<A>) | null,
    onrejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    return this.ids().then(onfulfilled, onrejected);
  }

  /** @noRailsEquivalent PERMANENT */
  in(left: Arel.Attribute | Nodes.Grouping): DeferredIdsIn {
    return new DeferredIdsIn(left, this.relation.select(...this.columnNames).arel().ast, [this]);
  }
}

/** @noRailsEquivalent PERMANENT */
export class DeferredIdsIn extends Nodes.In {
  constructor(
    attribute: Arel.Attribute | Nodes.Grouping,
    inlineSubquery: ArelNode,
    /** @noRailsEquivalent PERMANENT */
    readonly innerRelations: DeferredIds[],
  ) {
    super(attribute, inlineSubquery);
  }

  invert(): DeferredIdsNotIn {
    return new DeferredIdsNotIn(
      this.left as Arel.Attribute | Nodes.Grouping,
      this.right as ArelNode,
      this.innerRelations,
    );
  }
}

/** @noRailsEquivalent PERMANENT */
export class DeferredIdsNotIn extends Nodes.NotIn {
  constructor(
    attribute: Arel.Attribute | Nodes.Grouping,
    inlineSubquery: ArelNode,
    /** @noRailsEquivalent PERMANENT */
    readonly innerRelations: DeferredIds[],
  ) {
    super(attribute, inlineSubquery);
  }

  invert(): DeferredIdsIn {
    return new DeferredIdsIn(
      this.left as Arel.Attribute | Nodes.Grouping,
      this.right as ArelNode,
      this.innerRelations,
    );
  }
}

const awaitingSchema = new WeakMap<object, typeof Base>();
const coldModels = new Set<typeof Base>();

export interface PendingNone {
  table: TableMetadata;
  columnName: string;
  isNone(): boolean;
}

/** @noRailsEquivalent PERMANENT */
export function whereUnlessNone(
  pendingNone: readonly PendingNone[],
  whereClause: WhereClause,
): WhereClause {
  const isCold = ({ table, columnName }: PendingNone) => isSchemaCold(table, columnName);
  if (pendingNone.some((pending) => !isCold(pending) && pending.isNone())) {
    return new WhereClause([sql("1=0")]);
  }
  const cold = pendingNone.filter(isCold);
  if (cold.length === 0) return whereClause;
  const conditions: ArelNode = whereClause.isEmpty() ? sql("1=1") : whereClause.ast;
  const node = cold.reduce<ArelNode>(
    (node, pending) =>
      deferUntilSchemaLoads<null, ArelNode>(pending.table, pending.columnName, null, () =>
        !isCold(pending) && pending.isNone() ? sql("1=0") : node,
      ),
    conditions,
  );
  return new WhereClause([node as Nodes.Node]);
}

/** @noRailsEquivalent PERMANENT */
export function modelsAwaitingSchema(relation: {
  _values: unknown;
  _pendingNone: readonly PendingNone[];
}): (typeof Base)[] {
  for (const klass of coldModels) {
    if (Object.keys(klass.columnsHash()).length > 0) coldModels.delete(klass);
  }
  if (coldModels.size === 0) return [];

  const found = new Set<typeof Base>();
  const seen = new Set<unknown>();
  const visit = (value: unknown): void => {
    if (typeof value !== "object" || value === null || seen.has(value)) return;
    seen.add(value);
    const klass = awaitingSchema.get(value);
    if (klass) found.add(klass);
    if (value instanceof ActiveRecord.Relation) visitRelation(value as Relation<Base>);
    else if (Array.isArray(value) || value instanceof Map) for (const v of value.values()) visit(v);
    else if (
      arelNode(value) ||
      value instanceof TreeManager ||
      value instanceof WhereClause ||
      value instanceof FromClause ||
      value instanceof QueryAttribute ||
      isPlainObject(value)
    ) {
      for (const v of Object.values(value)) visit(v);
    }
  };
  const visitRelation = ({ _values, _pendingNone }: typeof relation): void => {
    for (const { table } of _pendingNone) found.add(table.klass!);
    visit(_values);
  };
  visitRelation(relation);
  return [...found].filter((klass) => coldModels.has(klass));
}

/** @noRailsEquivalent PERMANENT */
export async function ensureSchemasLoaded(klasses: Iterable<typeof Base>): Promise<void> {
  for (const klass of klasses) {
    await klass.ensureSchemaLoaded();
    coldModels.delete(klass);
  }
}

/** @noRailsEquivalent PERMANENT */
export function isSchemaCold(table: TableMetadata, columnName: string): boolean {
  return (
    table.hasColumn(columnName) === false && Object.keys(table.klass!.columnsHash()).length === 0
  );
}

/** @noRailsEquivalent PERMANENT */
export function deferUntilSchemaLoads<V, T extends object>(
  table: TableMetadata,
  columnName: string,
  value: V,
  build: (value: V) => T,
): T {
  if (!isSchemaCold(table, columnName)) return build(value);

  if (Array.isArray(value)) {
    value = value.map((v) => (v instanceof ActiveRecord.Base! ? v : deepDup(v))) as V;
  } else if (!(value instanceof Substitute) && !Object.isFrozen(value)) {
    value = deepDup(value);
  }
  let node = build(value);
  let cold = true;
  const built = (): T => {
    if (cold && !isSchemaCold(table, columnName)) {
      cold = false;
      node = build(value);
    }
    return node;
  };

  const deferred = new Proxy({} as T, {
    get: (_, name) => {
      const member: unknown = Reflect.get(built(), name);
      if (!cold || typeof member !== "function" || (name !== "invert" && name !== "reverse")) {
        return member;
      }
      return () =>
        deferUntilSchemaLoads(table, columnName, value, (value) =>
          (build(value) as Record<typeof name, () => object>)[name](),
        );
    },
    set: (_, name, assigned) => Reflect.set(built(), name, assigned),
    has: (_, name) => Reflect.has(built(), name),
    deleteProperty: (_, name) => Reflect.deleteProperty(built(), name),
    ownKeys: () => Reflect.ownKeys(built()),
    getOwnPropertyDescriptor: (_, name) => {
      const descriptor = Reflect.getOwnPropertyDescriptor(built(), name);
      return descriptor && { ...descriptor, configurable: true };
    },
    getPrototypeOf: () => Reflect.getPrototypeOf(built()),
  });
  coldModels.add(table.klass!);
  awaitingSchema.set(deferred, table.klass!);
  return deferred;
}
