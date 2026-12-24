import { Base } from "@blazetrails/activerecord";
import type { PaperTrailModel } from "@blazetrails/paper-trail";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ApplicationRecord extends PaperTrailModel {}

export class ApplicationRecord extends Base {
  static {
    constSet(TopLevel, "ApplicationRecord", this);
    this.abstractClass = true;
  }
}
