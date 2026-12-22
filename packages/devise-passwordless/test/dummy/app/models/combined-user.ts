import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export class CombinedUser extends ApplicationRecord {
  static {
    constSet(TopLevel, "CombinedUser", this);
    this.devise(
      "databaseAuthenticatable",
      "magicLinkAuthenticatable",
      "registerable",
      "recoverable",
      "rememberable",
      "validatable",
    );
  }
}
