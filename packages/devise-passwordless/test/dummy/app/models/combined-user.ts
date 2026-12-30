import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-passwordless";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export interface CombinedUser
  extends
    Devise.Models.Authenticatable,
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.MagicLinkAuthenticatable,
    Devise.Models.Registerable,
    Devise.Models.Recoverable,
    Devise.Models.Rememberable,
    Devise.Models.Validatable {
  password: string | null;
}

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
