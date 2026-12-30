import { Base } from "@blazetrails/activerecord";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { UserColumns } from "../../../orm/active-record.js";
import { SharedUserWithoutOmniauth } from "../../lib/shared-user-without-omniauth.js";
import { Shim } from "./shim.js";

export interface UserOnMainApp extends SharedUserWithoutOmniauth, UserColumns {}

export class UserOnMainApp extends Base {
  static {
    this.tableName = "users";
    include(this, Shim);
    include(this, SharedUserWithoutOmniauth);
  }
}
constSet(TopLevel, "UserOnMainApp", UserOnMainApp);
