import { Base } from "@blazetrails/activerecord";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class ApplicationRecord extends Base {
  declare static devise: (...modules: (string | Record<string, unknown>)[]) => void;

  static {
    this.abstractClass = true;
  }
}
constSet(TopLevel, "ApplicationRecord", ApplicationRecord);
