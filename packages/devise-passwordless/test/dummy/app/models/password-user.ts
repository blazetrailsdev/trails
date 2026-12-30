import type { Devise } from "@blazetrails/devise";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export interface PasswordUser
  extends
    Devise.Models.Authenticatable,
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Registerable,
    Devise.Models.Recoverable,
    Devise.Models.Rememberable,
    Devise.Models.Validatable {}

export class PasswordUser extends ApplicationRecord {
  static {
    constSet(TopLevel, "PasswordUser", this);
    this.devise(
      "databaseAuthenticatable",
      "registerable",
      "recoverable",
      "rememberable",
      "validatable",
    );
  }
}
