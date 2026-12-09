import { Base } from "@blazetrails/activerecord";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { DeviseModel } from "../../../orm/active-record.js";
import { SharedUserWithoutEmail } from "../../lib/shared-user-without-email.js";
import { Shim } from "./shim.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface UserWithoutEmail extends DeviseModel {
  username: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class UserWithoutEmail extends Base {
  static {
    this.tableName = "users";
    include(this, Shim);
    include(this, SharedUserWithoutEmail);
  }
}
constSet(TopLevel, "UserWithoutEmail", UserWithoutEmail);
