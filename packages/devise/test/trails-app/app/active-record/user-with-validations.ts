import { Base } from "@blazetrails/activerecord";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { DeviseModel } from "../../../orm/active-record.js";
import { SharedUser } from "../../lib/shared-user.js";
import { Shim } from "./shim.js";

export interface UserWithValidations extends DeviseModel {
  username: string | null;
}

export class UserWithValidations extends Base {
  static {
    this.tableName = "users";
    include(this, Shim);
    include(this, SharedUser);

    this.validates("email", { presence: true });
  }
}
constSet(TopLevel, "UserWithValidations", UserWithValidations);
