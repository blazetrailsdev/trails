import { Table as ArelTable, Nodes } from "@blazetrails/arel";
import type { Base } from "../base.js";
import type { Relation } from "../relation.js";
import type {
  AssociationReflection,
  AbstractReflection,
  PolymorphicReflection,
  ThroughReflection,
} from "../reflection.js";
import { RuntimeReflection } from "../reflection.js";
import { AliasTracker } from "./alias-tracker.js";
import { kernelArray } from "@blazetrails/activesupport";
import { eachCons } from "@blazetrails/ruby-compat/enumerable";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { union } from "@blazetrails/ruby-compat/array";
import { SimpleDelegator } from "@blazetrails/ruby-compat/delegate";
import { Associations } from "../namespaces.js";

export type ValueTransformation<T = unknown> = (v: T) => unknown;

export interface AssociationScopeable {
  readonly owner: Base;
  readonly reflection: AssociationReflection | ThroughReflection;
  readonly klass: typeof Base;
}

type ChainReflection =
  | RuntimeReflection
  | (ReflectionProxy & (AssociationReflection | ThroughReflection | PolymorphicReflection));

type ScopeRelation = Omit<Relation<Base>, "then" | "catch" | "finally">;

export class ReflectionProxy extends SimpleDelegator {
  readonly aliasedTable: ArelTable | Nodes.TableAlias;

  constructor(reflection: AbstractReflection, aliasedTable: ArelTable | Nodes.TableAlias) {
    super(reflection);
    this.aliasedTable = aliasedTable;
  }

  allIncludes<T>(_cb?: () => T): T | null {
    return null;
  }
}

export class AssociationScope {
  private readonly _valueTransformation: ValueTransformation;

  constructor(valueTransformation: ValueTransformation) {
    this._valueTransformation = valueTransformation;
  }

  static create<T extends typeof AssociationScope>(
    this: T,
    valueTransformation?: ValueTransformation,
  ): InstanceType<T> {
    return new this(valueTransformation ?? ((v: unknown) => v)) as InstanceType<T>;
  }

  static readonly INSTANCE: AssociationScope = AssociationScope.create();

  static scope(association: AssociationScopeable): unknown {
    return AssociationScope.INSTANCE.scope(association);
  }

  static getBindValues(owner: Base, chain: ReadonlyArray<AssociationReflection>): unknown[] {
    const binds: unknown[] = [];
    const lastReflection = chain.at(-1)!;

    binds.push(...lastReflection.joinIdFor(owner));
    if (lastReflection.type) {
      binds.push(owner.constructor.polymorphicName());
    }

    eachCons(chain as AssociationReflection[], 2, ([reflection, nextReflection]) => {
      if (reflection.type) {
        binds.push(nextReflection.klass.polymorphicName());
      }
    });
    return binds;
  }

  scope(association: AssociationScopeable): unknown {
    const { owner, reflection, klass } = association;
    let scope: ScopeRelation = klass.unscoped();
    const chain = this.getChain(reflection, association, scope.aliasTracker());

    scope.extendingBang(...reflection.extensions());
    scope = this.#addConstraints(scope, owner, chain);
    if (!reflection.isCollection()) scope.limitBang(1);
    return scope;
  }

  /** @internal */
  private get valueTransformation(): ValueTransformation {
    return this._valueTransformation;
  }

  private transformValue<T>(value: T): unknown {
    return this.valueTransformation(value);
  }

  private applyScope(
    scope: ScopeRelation,
    table: ArelTable | Nodes.TableAlias,
    key: string,
    value: unknown,
  ): ScopeRelation {
    if (rbEqual(scope.table, table)) {
      return scope.whereBang({ [key]: value });
    } else {
      return scope.whereBang({ [table.name as string]: { [key]: value } });
    }
  }

  private lastChainScope(
    scope: ScopeRelation,
    reflection: ChainReflection,
    owner: Base,
  ): ScopeRelation {
    const primaryKey = kernelArray(reflection.joinPrimaryKey());
    const foreignKey = kernelArray(reflection.joinForeignKey);

    const table = reflection.aliasedTable;
    const primaryKeyForeignKeyPairs = primaryKey.map((key, i) => [key, foreignKey[i]] as const);
    for (const [joinKey, foreignKey] of primaryKeyForeignKeyPairs) {
      const value = this.transformValue(owner._readAttribute(foreignKey));
      scope = this.applyScope(scope, table, joinKey, value);
    }

    if (reflection.type) {
      const polymorphicType = this.transformValue(owner.constructor.polymorphicName());
      scope = this.applyScope(scope, table, reflection.type, polymorphicType);
    }

    return scope;
  }

  protected getChain(
    reflection: AssociationReflection | ThroughReflection,
    association: AssociationScopeable,
    tracker: AliasTracker,
  ): Array<ChainReflection> {
    const name = reflection.name;
    const chain: Array<ChainReflection> = [new RuntimeReflection(reflection, association)];
    for (const refl of reflection.chain.slice(1)) {
      const aliasedTable = tracker.aliasedTableFor(refl.klass.arelTable, null, () =>
        refl.aliasCandidate(name),
      );
      chain.push(new ReflectionProxy(refl, aliasedTable) as ChainReflection);
    }
    return chain;
  }

  private nextChainScope(
    scope: ScopeRelation,
    reflection: ChainReflection,
    nextReflection: ChainReflection,
  ): ScopeRelation {
    const primaryKey = kernelArray(reflection.joinPrimaryKey());
    const foreignKey = kernelArray(reflection.joinForeignKey);

    const table = reflection.aliasedTable;
    const foreignTable = nextReflection.aliasedTable;

    const primaryKeyForeignKeyPairs = primaryKey.map((key, i) => [key, foreignKey[i]] as const);
    const constraints = primaryKeyForeignKeyPairs
      .map(([joinPrimaryKey, foreignKey]): Nodes.Node =>
        table.get(joinPrimaryKey).eq(foreignTable.get(foreignKey)),
      )
      .reduce((memo, node) => memo.and(node));

    if (reflection.type) {
      const value = this.transformValue(nextReflection.klass.polymorphicName());
      scope = this.applyScope(scope, table, reflection.type, value);
    }

    return scope.joinsBang(this.join(foreignTable, constraints));
  }

  #addConstraints(scope: ScopeRelation, owner: Base, chain: Array<ChainReflection>): ScopeRelation {
    scope = this.lastChainScope(scope, chain.at(-1)!, owner);

    eachCons(chain, 2, ([reflection, nextReflection]) => {
      scope = this.nextChainScope(scope, reflection, nextReflection);
    });

    const chainHead = chain[0];
    for (const reflection of chain.slice().reverse()) {
      for (const scopeChainItem of reflection.constraints()) {
        const item = this.evalScope(reflection, scopeChainItem, owner);

        if (scopeChainItem === chainHead.scope) {
          scope.mergeBang(item.except("where", "includes", "unscope", "order"));
        } else if (item.referencesValues.length !== 0) {
          scope.mergeBang(item.only("joins", "leftOuterJoins"));

          const associations = union(item.eagerLoadValues, item.includesValues);

          if (!isEmpty(associations)) {
            scope.joinsBang(item.constructJoinDependency(associations, Nodes.OuterJoin));
          }
        }

        reflection.allIncludes(() => {
          scope.includesValues = union(scope.includesValues, item.includesValues);
        });

        scope.unscopeBang(...item.tableNameQualifiedUnscopeValues());
        scope.whereClause = scope.whereClause.plus(item.whereClause);
        scope.orderValues = union(item.orderValues, scope.orderValues);
      }
    }

    return scope;
  }

  /** @internal */
  protected evalScope(
    reflection: AbstractReflection,
    scope: (...args: unknown[]) => unknown,
    owner: Base,
  ): Relation<Base> {
    const relation: Relation<Base> = reflection.buildScope(
      (reflection as ChainReflection).aliasedTable,
    );
    return (scope.call(relation, owner) as Relation<Base> | null) || relation;
  }

  /** @internal */
  private join(
    table: ConstructorParameters<typeof Nodes.LeadingJoin>[0],
    constraint: unknown,
  ): Nodes.Join {
    return new Nodes.LeadingJoin(table, new Nodes.On(constraint));
  }
}

Associations.AssociationScope = AssociationScope;
