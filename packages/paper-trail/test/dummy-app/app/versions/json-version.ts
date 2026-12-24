import { constSet } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class JsonVersion extends PaperTrail.Version {
  static {
    constSet(TopLevel, "JsonVersion", this);
    this.tableName = "json_versions";
  }
}
