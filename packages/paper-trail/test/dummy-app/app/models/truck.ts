import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Vehicle } from "./vehicle.js";

export class Truck extends Vehicle {
  static {
    constSet(TopLevel, "Truck", this);
  }
}
