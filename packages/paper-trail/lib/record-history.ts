import type { Relation } from "@blazetrails/activerecord";
import type { Attribute, Table } from "@blazetrails/arel";
import type { VersionClass, VersionRecord } from "./version-concern.js";

export class RecordHistory {
  private readonly _versions: Relation<VersionRecord>;
  private readonly _versionClass: VersionClass;

  constructor(versions: Relation<VersionRecord>, versionClass: VersionClass) {
    this._versions = versions;
    this._versionClass = versionClass;
  }

  async index(version: VersionRecord): Promise<number | null> {
    const index = (await this.sequence().toArray()).findIndex((v) => v.equals(version));
    return index === -1 ? null : index;
  }

  /** @internal */
  private sequence(): Relation<VersionRecord> {
    if (this._versionClass.isPrimaryKeyIsInt()) {
      return this._versions.select([this.primaryKey()]).order(this.primaryKey().asc());
    } else {
      return this._versions
        .select([this.table().get("created_at"), this.primaryKey()])
        .order(this._versionClass.timestampSortOrder());
    }
  }

  /** @internal */
  private primaryKey(): Attribute {
    return this.table().get(this._versionClass.primaryKey as string);
  }

  /** @internal */
  private table(): Table {
    return this._versionClass.arelTable;
  }
}
