import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { UuidParent } from "./uuid-parent.js";
import { Base } from "../../lib/base.js";

export class UuidChild extends Base {
  static {
    this.belongsTo("uuidParent");
  }
}
constSet(TopLevel, "UuidChild", UuidChild);
DescendantsTracker.registerSubclass(Base, UuidChild);
export interface UuidChild {
  get uuidParent(): UuidParent | null | Promise<UuidParent | null>;
  set uuidParent(value: UuidParent | null);
}
