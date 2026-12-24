import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { toA } from "@blazetrails/ruby-compat/array";
import { eachPair } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import type { Nodes } from "@blazetrails/arel";
import type { Relation } from "@blazetrails/activerecord";
import { Error } from "../../errors.js";
import { PaperTrail } from "../../namespaces.js";
import type { VersionClass, VersionRecord } from "../../version-concern.js";

type Attributes = Record<string, unknown> | Map<string, unknown>;

export class WhereObject {
  private readonly _versionModelClass: VersionClass;
  private readonly _attributes: Attributes;

  constructor(versionModelClass: VersionClass, attributes: Attributes) {
    this._versionModelClass = versionModelClass;
    this._attributes = attributes;
  }

  execute(): Relation<VersionRecord> {
    const column = this._versionModelClass.columnsHash()["object"];
    if (!column) throw new Error("where_object requires an object column");

    switch (column.type) {
      case "jsonb":
        return this.jsonb();
      case "json":
        return this.json();
      default:
        return this.text();
    }
  }

  /** @internal */
  private json(): Relation<VersionRecord> {
    const predicates: string[] = [];
    const values: unknown[] = [];
    eachPair(this._attributes, (field, value) => {
      predicates.push("object->>? = ?");
      values.push(field, rbObjAsString(value));
    });
    const sql = predicates.join(" and ");
    return this._versionModelClass.where(sql, ...values);
  }

  /** @internal */
  private jsonb(): Relation<VersionRecord> {
    return this._versionModelClass.where("object @> ?", ActiveSupportJSON.encode(this._attributes));
  }

  /** @internal */
  private text(): Relation<VersionRecord> {
    const arelField = this._versionModelClass.arelTable.get("object");

    const whereConditions = (toA(this._attributes) as [string, unknown][])
      .map(([field, value]) => PaperTrail.serializer.whereObjectCondition(arelField, field, value))
      .reduce<Nodes.Node | null>((a, e) => (a == null ? e : a.and(e)), null);
    return this._versionModelClass.where(whereConditions!);
  }
}
