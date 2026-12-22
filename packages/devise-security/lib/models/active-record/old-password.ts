import type { Base } from "@blazetrails/activerecord";
import { TopLevel } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";

const ApplicationRecord = constGet(Object, "ApplicationRecord") as typeof Base;

export class OldPassword extends ApplicationRecord {
  static {
    this.belongsTo("passwordArchivable", { polymorphic: true });
  }
}

constSet(TopLevel, "OldPassword", OldPassword);
