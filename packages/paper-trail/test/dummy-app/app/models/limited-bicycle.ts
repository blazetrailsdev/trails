import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Vehicle } from "./vehicle.js";

export class LimitedBicycle extends Vehicle {
  static {
    constSet(TopLevel, "LimitedBicycle", this);
    this.hasPaperTrail({ limit: 3 });
  }
}
