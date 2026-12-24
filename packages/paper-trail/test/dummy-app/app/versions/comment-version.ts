import { constSet } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class CommentVersion extends PaperTrail.Version {
  static {
    constSet(TopLevel, "CommentVersion", this);
    this.tableName = "comment_versions";
    this.validates("whodunnit", { presence: true });
  }
}
