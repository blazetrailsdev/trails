import type { Base, Relation } from "@blazetrails/activerecord";
import {
  extend,
  isBlank,
  pluralize,
  reverseMerge,
  stripThenable,
} from "@blazetrails/activesupport";
import { Nodes } from "@blazetrails/arel";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbCallSuper, rbObjClone } from "@blazetrails/ruby-compat/include";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbModName, rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

export type EntryNameOptions = { count?: number | null; default?: unknown } & Record<
  string,
  unknown
>;

type AnyRelation = Relation<Base, boolean>;

interface RelationHost extends Omit<AnyRelation, "_records" | "limitValue" | "offsetValue"> {
  _totalCount?: number | null;
  _records: Base[];
  limitValue: number | null;
  offsetValue: number;
  maxPages(): number | null;
  countGroups(relation: AnyRelation): Promise<number>;
}

export const ActiveRecordRelationMethods = {
  entryName(this: RelationHost, options: EntryNameOptions = {}): string {
    const modelName = this.model.modelName;
    const defaultName = options.count === 1 ? modelName.human() : pluralize(modelName.human());
    return modelName.human(reverseMerge(options, { default: defaultName }));
  },

  reset(this: RelationHost): unknown {
    this._totalCount = null;
    return rbCallSuper(this, ActiveRecordRelationMethods.reset);
  },

  async totalCount(
    this: RelationHost,
    columnName: string = ":all",
    _options: unknown = null,
  ): Promise<number> {
    if (this._totalCount != null) return this._totalCount;

    if (this.isLoaded && (this.limitValue ?? 0) !== 0) {
      if (this.currentPage() === 1 && this._records.length === 0) return (this._totalCount = 0);
      if (this._records.length > 0 && this._records.length < this.limitValue!)
        return (this._totalCount = this.offsetValue + this._records.length);
    }

    let c = this.except("offset", "limit", "order") as AnyRelation;
    if (!this.isEagerLoading) c = c.except("includes", "preload") as AnyRelation;

    const maxPages = this.maxPages();
    if (maxPages != null && typeof maxPages === "number" && (this.limitValue ?? 0) !== 0)
      c = c.limit(maxPages * this.limitValue!);

    if (c.groupValues.length > 0 && !c.isEagerLoading)
      return (this._totalCount = await this.countGroups(c));

    const count: unknown = await c.count(columnName as never);
    if (count instanceof Hash) {
      this._totalCount = count.size;
    } else if (rbObjRespondTo(count, "count")) {
      this._totalCount = (await (count as AnyRelation).count(columnName as never)) as number;
    } else {
      this._totalCount = count as number;
    }
    return this._totalCount;
  },

  withoutCount(this: RelationHost): unknown {
    return extend(this, PaginatableWithoutCount);
  },

  /** @internal */
  limitAndOffset(this: RelationHost, newLimit: number, newOffset: number): unknown {
    return this.spawn().limitBang(newLimit).offsetBang(newOffset);
  },

  /** @internal */
  async countGroups(this: RelationHost, relation: AnyRelation): Promise<number> {
    relation = relation.except("distinct") as AnyRelation;
    const having = !relation.havingClause.isEmpty();
    if (!(having && relation.selectValues.length > 0))
      relation = relation.except("select").select("1");

    let sql = relation.toSql();
    if (isBlank(sql)) return 0;

    sql = `SELECT COUNT(*) FROM (${sql}) subquery_for_count`;
    const count = await this.model.withConnection((connection) =>
      connection.selectValue(sql, `${rbModName(this.model)} Count`),
    );
    return Number(toI(count));
  },
};

interface WithoutCountHost extends Omit<
  RelationHost,
  "_arel" | "_values" | "_loadResult" | "_loadToken" | "loadRecords" | "buildCastValue"
> {
  _hasNext?: boolean;
  _loadResult: Promise<Base[]> | null;
  _loadToken: number;
  loadRecords(records: Base[]): void;
  _values: { limit?: number };
  _arel?: { limit: unknown } | null;
  buildCastValue(name: string, value: unknown): unknown;
}

export const LimitValueSetter = {
  /** @internal */
  setLimitValue(this: WithoutCountHost, newLimit: number): void {
    this._values.limit = newLimit;

    if (this._arel) {
      const limit = this._arel.limit;
      if (typeof limit === "number") {
        this._arel.limit = newLimit;
      } else if (rbObjClassname(limit) === "ActiveModel::Attribute::WithCastValue") {
        this._arel.limit = this.buildCastValue("LIMIT", newLimit);
      } else if (limit instanceof Nodes.BindParam) {
        if (rbObjRespondTo(limit, "value")) {
          this._arel.limit = new Nodes.BindParam(
            (limit.value as { withCastValue(value: unknown): unknown }).withCastValue(newLimit),
          );
        }
      }
    }
  },
};

export const PaginatableWithoutCount = {
  async load(this: WithoutCountHost, block?: (record: Base) => void): Promise<unknown> {
    if (this._loadResult) await this._loadResult;
    if (this.isLoaded || this.limitValue == null) {
      return rbCallSuper(this, PaginatableWithoutCount.load, block);
    } else {
      const token = this._loadToken;
      const relation = rbObjClone(this);
      LimitValueSetter.setLimitValue.call(relation, relation.limitValue! + 1);
      const loadResult = (async () => {
        await rbCallSuper(relation, PaginatableWithoutCount.load, block);
        return relation._records;
      })();
      this._loadResult = loadResult;
      let records: Base[];
      try {
        records = await loadResult;
      } finally {
        if (this._loadResult === loadResult) this._loadResult = null;
      }

      if (token === this._loadToken) {
        this.loadRecords(records);
        if (this._records.length > 0) {
          const frozen = Object.isFrozen(this._records);
          if (frozen) this._records = [...this._records];
          this._hasNext = this._records.splice(this.limitValue, 1).length > 0;
          if (frozen) Object.freeze(this._records);
        }
      }

      return stripThenable(this);
    }
  },

  async isLastPage(this: WithoutCountHost): Promise<boolean> {
    return !(await this.isOutOfRange()) && !this._hasNext;
  },

  async isOutOfRange(this: WithoutCountHost): Promise<boolean> {
    if (!this.isLoaded) await this.load();
    return this._records.length === 0;
  },

  async totalCount(this: WithoutCountHost): Promise<never> {
    throw new RuntimeError(
      "This scope is marked as a non-count paginable scope and can't be used in combination " +
        "with `#paginate' or `#pageEntriesInfo'. Use #linkToNextPage or #linkToPreviousPage instead.",
    );
  },
};
