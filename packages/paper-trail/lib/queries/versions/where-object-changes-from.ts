import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { eachPair } from "@blazetrails/ruby-compat/hash";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Relation } from "@blazetrails/activerecord";
import { UnsupportedColumnType } from "../../errors.js";
import { PaperTrail } from "../../namespaces.js";
import type { VersionClass, VersionRecord } from "../../version-concern.js";

type Adapter = {
  whereObjectChangesFrom(klass: VersionClass, attributes: Attributes): Relation<VersionRecord>;
};

type Attributes = Record<string, unknown> | Map<string, unknown>;

export class WhereObjectChangesFrom {
  private readonly _versionModelClass: VersionClass;
  private readonly _attributes: Attributes;

  constructor(versionModelClass: VersionClass, attributes: Attributes) {
    this._versionModelClass = versionModelClass;
    this._attributes = attributes;
  }

  execute(): Relation<VersionRecord> {
    if (rbObjRespondTo(PaperTrail.config().objectChangesAdapter, "whereObjectChangesFrom")) {
      return (PaperTrail.config().objectChangesAdapter as Adapter).whereObjectChangesFrom(
        this._versionModelClass,
        this._attributes,
      );
    }
    const columnType = this._versionModelClass.columnsHash()["object_changes"].type;
    switch (columnType) {
      case "jsonb":
      case "json":
        return this.json();
      default:
        throw new UnsupportedColumnType({
          method: "where_object_changes_from",
          expected: "json or jsonb",
          actual: columnType,
        });
    }
  }

  /** @internal */
  private json(): Relation<VersionRecord> {
    const predicates: string[] = [];
    const values: unknown[] = [];
    eachPair(this._attributes, (field, value) => {
      predicates.push("(object_changes->>? ILIKE ?)");
      const sanitizedValue = this._versionModelClass.sanitizeSqlLike(
        ActiveSupportJSON.encode(value),
      );
      values.push(field, `[${sanitizedValue},%`);
    });
    const sql = predicates.join(" and ");
    return this._versionModelClass.where(sql, ...values);
  }
}
