import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-invitable";
import { ApplicationRecord } from "./application-record.ts";

export interface Teammate
  extends
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Recoverable,
    Devise.Models.Rememberable,
    Devise.Models.Validatable,
    Devise.Models.Invitable {}

export class Teammate extends ApplicationRecord {
  declare static invitationLimit: Devise.Models.Invitable.ClassMethods["invitationLimit"];
  declare static inviteBang: Devise.Models.Invitable.ClassMethods["inviteBang"];
  declare static inviteFor: Devise.Models.Invitable.ClassMethods["inviteFor"];

  static {
    this.devise(
      "databaseAuthenticatable",
      "recoverable",
      "rememberable",
      "validatable",
      "invitable",
    );
  }
}
