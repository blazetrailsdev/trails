import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Plant } from "./plant.js";

export class Tomato extends Plant {
  static {
    constSet(TopLevel, "Tomato", this);
  }

  static override stiName(): string {
    return "tomato";
  }
}
