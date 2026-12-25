import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class Admin extends ApplicationRecord {
  static {
    this.devise("twoFactorAuthenticatable", "lockable", "validatable");
  }
}

constSet(TopLevel, "Admin", Admin);
