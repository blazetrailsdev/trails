import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Base } from "../../lib/base.js";

export class Wheel extends Base {
  declare size: number;
  declare wheelable_id: number;
  declare wheelable_type: string;

  static {
    this.belongsTo("wheelable", {
      polymorphic: true,
      counterCache: true,
      touch: "wheels_owned_at",
    });
  }
}
constSet(TopLevel, "Wheel", Wheel);
DescendantsTracker.registerSubclass(Base, Wheel);
export interface Wheel {
  get wheelable(): Base | null | Promise<Base | null>;
  set wheelable(value: Base | null);
}

export class WheelPolymorphicTouch extends Base {
  declare wheelable_id: number;
  declare wheelable_type: string;

  static {
    this.tableName = "wheels";
    this.belongsTo("wheelable", { polymorphic: true, touch: true });
  }
}
constSet(TopLevel, "WheelPolymorphicTouch", WheelPolymorphicTouch);
DescendantsTracker.registerSubclass(Base, WheelPolymorphicTouch);
export interface WheelPolymorphicTouch {
  get wheelable(): Base | null | Promise<Base | null>;
  set wheelable(value: Base | null);
}
