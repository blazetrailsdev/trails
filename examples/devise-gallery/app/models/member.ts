import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-passwordless";
import { ApplicationRecord } from "./application-record.ts";

export interface Member
  extends
    Devise.Models.MagicLinkAuthenticatable,
    Devise.Models.Rememberable,
    Devise.Models.Validatable {}

export class Member extends ApplicationRecord {
  static {
    this.devise("magicLinkAuthenticatable", "registerable", "rememberable", "validatable");
  }
}
