import type { Devise } from "@blazetrails/devise";
import type {} from "@blazetrails/devise-security";
import { ApplicationRecord } from "./application-record.ts";

export interface Admin
  extends
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Recoverable,
    Devise.Models.Lockable,
    Devise.Models.SecureValidatable,
    Devise.Models.PasswordExpirable,
    Devise.Models.PasswordArchivable,
    Devise.Models.SessionLimitable,
    Devise.Models.Expirable,
    Devise.Models.ParanoidVerification {}

export class Admin extends ApplicationRecord {
  declare static expireAfter: Devise.Models.Expirable.ClassMethods["expireAfter"];
  declare static expirePasswordAfter: Devise.Models.PasswordExpirable.ClassMethods["expirePasswordAfter"];
  declare static maximumAttempts: Devise.Models.Lockable.ClassMethods["maximumAttempts"];
  declare static passwordArchivingCount: Devise.Models.PasswordArchivable.ClassMethods["passwordArchivingCount"];
  declare static passwordComplexity: Devise.Models.SecureValidatable.ClassMethods["passwordComplexity"];
  declare static passwordLength: Devise.Models.SecureValidatable.ClassMethods["passwordLength"];

  static {
    this.devise(
      "databaseAuthenticatable",
      "recoverable",
      "lockable",
      "secureValidatable",
      "passwordExpirable",
      "passwordArchivable",
      "sessionLimitable",
      "expirable",
      "securityQuestionable",
      "paranoidVerification",
    );
  }
}
