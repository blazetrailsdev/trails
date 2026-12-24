import { constSet } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class CustomPrimaryKeyRecordVersion extends PaperTrail.Version {
  static {
    constSet(TopLevel, "CustomPrimaryKeyRecordVersion", this);
    this.tableName = "custom_primary_key_record_versions";
  }
}
