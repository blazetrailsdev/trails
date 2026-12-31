import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-passwordless";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

export interface PasswordlessUser
  extends
    Devise.Models.Authenticatable,
    Devise.Models.MagicLinkAuthenticatable,
    Devise.Models.Registerable,
    Devise.Models.Rememberable,
    Devise.Models.Validatable {}

export class PasswordlessUser extends ApplicationRecord {
  static {
    constSet(TopLevel, "PasswordlessUser", this);
    this.devise("magicLinkAuthenticatable", "registerable", "rememberable", "validatable");
  }
}
