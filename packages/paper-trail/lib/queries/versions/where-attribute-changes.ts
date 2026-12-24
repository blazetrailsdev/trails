import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Relation } from "@blazetrails/activerecord";
import { UnsupportedColumnType } from "../../errors.js";
import { PaperTrail } from "../../namespaces.js";
import type { VersionClass, VersionRecord } from "../../version-concern.js";

type Adapter = {
  whereAttributeChanges(klass: VersionClass, attribute: string): Relation<VersionRecord>;
};

export class WhereAttributeChanges {
  private readonly _versionModelClass: VersionClass;
  private readonly _attribute: string;

  constructor(versionModelClass: VersionClass, attribute: string) {
    this._versionModelClass = versionModelClass;
    this._attribute = attribute;
  }

  execute(): Relation<VersionRecord> {
    if (rbObjRespondTo(PaperTrail.config().objectChangesAdapter, "whereAttributeChanges")) {
      return (PaperTrail.config().objectChangesAdapter as Adapter).whereAttributeChanges(
        this._versionModelClass,
        this._attribute,
      );
    }
    const columnType = this._versionModelClass.columnsHash()["object_changes"].type;
    switch (columnType) {
      case "jsonb":
      case "json":
        return this.json();
      default:
        throw new UnsupportedColumnType({
          method: "where_attribute_changes",
          expected: "json or jsonb",
          actual: columnType,
        });
    }
  }

  /** @internal */
  private json(): Relation<VersionRecord> {
    const sql = "object_changes -> ? IS NOT NULL";

    return this._versionModelClass.where(sql, this._attribute);
  }
}
