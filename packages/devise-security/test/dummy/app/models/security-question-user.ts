import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationUserRecord } from "./application-user-record.js";

export class SecurityQuestionUser extends ApplicationUserRecord {
  static {
    this.devise("databaseAuthenticatable", "lockable", "securityQuestionable");
  }
}
constSet(TopLevel, "SecurityQuestionUser", SecurityQuestionUser);
