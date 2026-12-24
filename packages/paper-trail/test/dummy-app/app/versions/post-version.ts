import { constSet } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class PostVersion extends PaperTrail.Version {
  static {
    constSet(TopLevel, "PostVersion", this);
    this.tableName = "post_versions";
  }
}
