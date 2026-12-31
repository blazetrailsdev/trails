import { Devise } from "@blazetrails/devise";
import { ApplicationRecord } from "./application-record.ts";

export interface User
  extends
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.Recoverable,
    Devise.Models.Rememberable,
    Devise.Models.Validatable,
    Devise.Models.Confirmable,
    Devise.Models.Lockable,
    Devise.Models.Timeoutable,
    Devise.Models.Trackable {}

export class User extends ApplicationRecord {
  declare static findForDatabaseAuthentication: Devise.Models.DatabaseAuthenticatable.ClassMethods["findForDatabaseAuthentication"];
  declare static maximumAttempts: Devise.Models.Lockable.ClassMethods["maximumAttempts"];
  declare static passwordLength: Devise.Models.Validatable.ClassMethods["passwordLength"];
  declare static timeoutIn: Devise.Models.Timeoutable.ClassMethods["timeoutIn"];
  declare static unlockIn: Devise.Models.Lockable.ClassMethods["unlockIn"];

  static {
    this.devise(
      "databaseAuthenticatable",
      "registerable",
      "recoverable",
      "rememberable",
      "validatable",
      "confirmable",
      "lockable",
      "timeoutable",
      "trackable",
      "omniauthable",
    );
  }

  /** A new, confirmed account, with a password nobody knows: "Forgot your password?" sets one. */
  static fromOmniauth(provider: string, uid: string, email: string): User {
    const user = new User({ provider, uid, email, password: Devise.friendlyToken() });
    user.skipConfirmationBang();
    return user;
  }
}
