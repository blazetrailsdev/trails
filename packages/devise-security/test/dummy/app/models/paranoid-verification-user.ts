import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationUserRecord } from "./application-user-record.js";

export class ParanoidVerificationUser extends ApplicationUserRecord {
  static {
    this.devise(
      "databaseAuthenticatable",
      "confirmable",
      "expirable",
      "lockable",
      "omniauthable",
      "paranoidVerification",
      "passwordArchivable",
      "passwordExpirable",
      "recoverable",
      "registerable",
      "rememberable",
      "secureValidatable",
      "securityQuestionable",
      "sessionLimitable",
      "timeoutable",
      "trackable",
      "validatable",
    );
  }
}
constSet(TopLevel, "ParanoidVerificationUser", ParanoidVerificationUser);
