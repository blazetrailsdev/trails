import { Devise } from "@blazetrails/devise";
import { ApplicationRecord } from "./application-record.ts";

export class User extends ApplicationRecord {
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

  /** Every provider but the one that `Everything` has to itself. */
  static get omniauthProviders(): string[] {
    return Devise.omniauthProviders.filter((name) => name !== "everything_developer");
  }

  /** A new, confirmed account, with a password nobody knows: "Forgot your password?" sets one. */
  static fromOmniauth(provider: string, uid: string, email: string): User {
    const user = new User({ provider, uid, email, password: Devise.friendlyToken() });
    user.skipConfirmationBang();
    return user;
  }
}
