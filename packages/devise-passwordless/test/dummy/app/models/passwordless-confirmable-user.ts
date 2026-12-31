import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-passwordless";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export interface PasswordlessConfirmableUser
  extends
    Devise.Models.Authenticatable,
    Devise.Models.MagicLinkAuthenticatable,
    Devise.Models.Registerable,
    Devise.Models.Confirmable,
    Devise.Models.Rememberable,
    Devise.Models.Validatable {}

export class PasswordlessConfirmableUser extends ApplicationRecord {
  static {
    constSet(TopLevel, "PasswordlessConfirmableUser", this);
    this.devise(
      "magicLinkAuthenticatable",
      "registerable",
      "confirmable",
      "rememberable",
      "validatable",
    );
  }

  static get passwordlessTokenizer(): string {
    return "MessageEncryptorTokenizer";
  }
}
