import { Base } from "@blazetrails/activerecord";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class ApplicationRecord extends Base {
  static {
    this.primaryAbstractClass();
  }
}

constSet(TopLevel, "ApplicationRecord", ApplicationRecord);
