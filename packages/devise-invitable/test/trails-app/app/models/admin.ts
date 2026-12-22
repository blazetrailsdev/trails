import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Inviter } from "@blazetrails/devise-invitable";
import { PARENT_MODEL_CLASS } from "../../config/application.js";
import type { InviterModel, InviterModelClass } from "../../../orm/active-record.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Admin extends InviterModel {}

export class Admin extends (PARENT_MODEL_CLASS as typeof PARENT_MODEL_CLASS & InviterModelClass) {
  static {
    this.devise("databaseAuthenticatable", "validatable", "registerable");
    include(this, Inviter);
  }
}

constSet(TopLevel, "Admin", Admin);
