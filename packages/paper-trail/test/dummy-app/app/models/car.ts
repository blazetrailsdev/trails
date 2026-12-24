import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { rbModAttrReader, rbModAttrWriter } from "@blazetrails/ruby-compat/object";
import { Vehicle } from "./vehicle.js";

export class Car extends Vehicle {
  declare color: string | null;
  declare topSpeed: number | null;

  static {
    constSet(TopLevel, "Car", this);
    this.hasPaperTrail();
    this.attribute("color", null, { type: "string" });
    rbModAttrReader(this, "topSpeed");
    rbModAttrWriter(this, "topSpeed");
  }
}
