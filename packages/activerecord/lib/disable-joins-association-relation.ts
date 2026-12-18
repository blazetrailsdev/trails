import { Relation, type LoadedRelation } from "./relation.js";
import { ActiveRecord } from "./namespaces.js";
import { take, uniq } from "@blazetrails/ruby-compat/array";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { stripThenable } from "@blazetrails/activesupport";
import type { Base } from "./base.js";

export type DjarIds = unknown[] | PromiseLike<unknown[]>;

export class DisableJoinsAssociationRelation<T extends Base> extends Relation<T, boolean> {
  readonly key: string | string[];
  private readonly _ids: DjarIds;

  constructor(klass: Relation<T>["model"], key: string | string[], ids: DjarIds) {
    super(klass);
    this._ids = ids;
    this.key = key;
  }

  override async ids(): Promise<unknown[]> {
    return uniq(await this._ids);
  }

  /** @ts-expect-error TS2416: docs/porting/override-arity.md, "Override signature on the instance side". */
  override async limit(value: number | null): Promise<T[]> {
    const records = await this.toArray();
    return take(records, value as number);
  }

  /** @missingRailsCall limit — PERMANENT */
  override first(): Promise<T | null>;
  override first(n: number): Promise<T[]>;
  override async first(limit?: number): Promise<T | T[] | null> {
    const records = await this.toArray();
    if (limit != null) {
      return (rbFSend(records, "limit", limit) as Relation<T>).first();
    } else {
      return records[0] ?? null;
    }
  }

  override async load(block?: (record: T) => void): Promise<LoadedRelation<this>> {
    await super.load(block);
    let records: (T | undefined)[] = this._records;

    const recordsById = groupBy(records as T[], (record) =>
      Array.isArray(this.key) ? this.key.map((column) => record.get(column)) : record.get(this.key),
    );

    records = (await this.ids()).flatMap((id) => recordsById.get(id));
    records = records.filter((x) => x != null);

    this._records = records as T[];
    return stripThenable(this);
  }
}

ActiveRecord.DisableJoinsAssociationRelation = DisableJoinsAssociationRelation;
