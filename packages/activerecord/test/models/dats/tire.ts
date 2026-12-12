import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import { DATS } from "./namespace.js";

export class DATSTire extends Base {
  static {
    constSet(DATS, "Tire", this);
    DescendantsTracker.registerSubclass(Base, this);
  }
}
