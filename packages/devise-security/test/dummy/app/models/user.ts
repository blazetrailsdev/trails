import { Base } from "@blazetrails/activerecord";
import type { DeviseSecurityModel } from "../../../orm/active-record.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface User extends DeviseSecurityModel {}

export class User extends ApplicationRecord {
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

    this.hasMany("widgets");
  }

  async someMethodCallingActiveRecord(): Promise<void> {
    await Base.transaction(() => {});
  }
}
constSet(TopLevel, "User", User);
