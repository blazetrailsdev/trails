import type * as Arel from "@blazetrails/arel";
import { Nodes, type ArelNode } from "@blazetrails/arel";
import type { Relation } from "../../relation.js";
import type { Base } from "../../base.js";
import { deepDup } from "@blazetrails/activesupport";
import { Substitute } from "../../statement-cache.js";
import type { TableMetadata } from "../../table-metadata.js";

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

/** @noRailsEquivalent PERMANENT */
export function deferUntilSchemaLoads<V, T extends object>(
  table: TableMetadata,
  columnName: string,
  value: V,
  build: (value: V) => T,
): T {
  const isCold = (): boolean =>
    table.hasColumn(columnName) === false && Object.keys(table.klass!.columnsHash()).length === 0;
  if (!isCold()) return build(value);

  if (!(value instanceof Substitute) && !Object.isFrozen(value)) value = deepDup(value);
  let node = build(value);
  let cold = true;
  const built = (): T => {
    if (cold && !isCold()) {
      cold = false;
      node = build(value);
    }
    return node;
  };

  return new Proxy({} as T, {
    get: (_, name) => Reflect.get(built(), name),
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
}
