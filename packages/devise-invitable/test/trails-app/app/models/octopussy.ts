import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { DeviseClass } from "../../../orm/active-record.js";
import { PARENT_MODEL_CLASS } from "../../config/application.js";

export class Octopussy extends (PARENT_MODEL_CLASS as typeof PARENT_MODEL_CLASS & DeviseClass) {
  static {
    this.devise("databaseAuthenticatable", "validatable", "confirmable");
  }
}

constSet(TopLevel, "Octopussy", Octopussy);
