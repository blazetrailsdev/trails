import { Base } from "@blazetrails/activerecord";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { DeviseModel } from "../../../orm/active-record.js";
import { SharedUserWithoutOmniauth } from "../../lib/shared-user-without-omniauth.js";
import { Shim } from "./shim.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface UserOnMainApp extends DeviseModel {
  username: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class UserOnMainApp extends Base {
  static {
    this.tableName = "users";
    include(this, Shim);
    include(this, SharedUserWithoutOmniauth);
  }
}
constSet(TopLevel, "UserOnMainApp", UserOnMainApp);
