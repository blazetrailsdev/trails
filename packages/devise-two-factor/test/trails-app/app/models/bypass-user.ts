import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class BypassUser extends ApplicationRecord {
  static {
    this.devise("databaseAuthenticatable", "twoFactorAuthenticatable", "validatable");
  }
}

constSet(TopLevel, "BypassUser", BypassUser);
