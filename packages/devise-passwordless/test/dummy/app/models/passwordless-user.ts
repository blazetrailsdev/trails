import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class PasswordlessUser extends ApplicationRecord {
  static {
    constSet(TopLevel, "PasswordlessUser", this);
    this.devise("magicLinkAuthenticatable", "registerable", "rememberable", "validatable");
  }
}
