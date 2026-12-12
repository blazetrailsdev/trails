import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import { DATS } from "./namespace.js";

export class DATSComment extends Base {
  static {
    constSet(DATS, "Comment", this);
    DescendantsTracker.registerSubclass(Base, this);
  }

  static {
    this.inheritanceColumn = null;
  }
}
