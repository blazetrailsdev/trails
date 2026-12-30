import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { PARENT_MODEL_CLASS } from "../../config/application.js";

export class Octopussy extends PARENT_MODEL_CLASS {
  static {
    this.devise("databaseAuthenticatable", "validatable", "confirmable");
  }
}

constSet(TopLevel, "Octopussy", Octopussy);
