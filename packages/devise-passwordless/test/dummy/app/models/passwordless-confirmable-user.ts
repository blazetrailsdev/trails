import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";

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
