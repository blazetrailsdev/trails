import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-webauthn";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export interface Account
  extends
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Registerable,
    Devise.Models.PasskeyAuthenticatable,
    Devise.Models.Recoverable,
    Devise.Models.Rememberable,
    Devise.Models.Validatable,
    Devise.Models.WebauthnTwoFactorAuthenticatable {
  email: string;
  webauthn_id: string | null;
}

export class Account extends ApplicationRecord {
  static {
    constSet(TopLevel, "Account", this);
    this.devise(
      "databaseAuthenticatable",
      "registerable",
      "passkeyAuthenticatable",
      "recoverable",
      "rememberable",
      "validatable",
      "webauthnTwoFactorAuthenticatable",
    );
  }
}
