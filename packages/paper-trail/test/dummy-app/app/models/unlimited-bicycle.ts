import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Vehicle } from "./vehicle.js";

export class UnlimitedBicycle extends Vehicle {
  static {
    constSet(TopLevel, "UnlimitedBicycle", this);
    this.hasPaperTrail({ limit: null });
  }
}
