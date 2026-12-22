import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationUserRecord } from "./application-user-record.js";

export class CaptchaUser extends ApplicationUserRecord {
  static {
    this.devise(
      "databaseAuthenticatable",
      "passwordArchivable",
      "paranoidVerification",
      "passwordExpirable",
    );
  }
}
constSet(TopLevel, "CaptchaUser", CaptchaUser);
