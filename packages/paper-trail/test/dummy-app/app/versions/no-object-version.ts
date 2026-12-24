import { constSet } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class NoObjectVersion extends PaperTrail.Version {
  static {
    constSet(TopLevel, "NoObjectVersion", this);
    this.tableName = "no_object_versions";
  }
}
