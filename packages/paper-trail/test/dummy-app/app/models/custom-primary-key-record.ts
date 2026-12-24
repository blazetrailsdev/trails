import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { ApplicationRecord } from "./application-record.js";
import "../versions/custom-primary-key-record-version.js";

export class CustomPrimaryKeyRecord extends ApplicationRecord {
  declare uuid: string | null;
  declare name: string | null;

  static {
    constSet(TopLevel, "CustomPrimaryKeyRecord", this);
    this.primaryKey = "uuid";
    this.hasPaperTrail({ versions: { className: "CustomPrimaryKeyRecordVersion" } });
    this.defaultScope(function () {
      return this.where({ name: "custom_primary_key_record" });
    });
    this.beforeCreate((record) => {
      record.uuid ??= SecureRandom.uuid();
    });
  }
}
