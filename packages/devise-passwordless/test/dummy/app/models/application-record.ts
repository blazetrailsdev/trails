import { Base } from "@blazetrails/activerecord";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export interface ApplicationRecord {
  email: string;
}

export class ApplicationRecord extends Base {
  static {
    constSet(TopLevel, "ApplicationRecord", this);
    this.primaryAbstractClass();
  }
}
