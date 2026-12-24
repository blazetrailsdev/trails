import { constSet } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "@blazetrails/paper-trail";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class JoinedVersion extends PaperTrail.Version {
  static {
    constSet(TopLevel, "JoinedVersion", this);
    this.defaultScope(function () {
      return this.joins("INNER JOIN widgets ON widgets.id = versions.item_id");
    });
  }
}
