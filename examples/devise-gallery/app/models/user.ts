import { Devise } from "@blazetrails/devise";
import { everythingProviders } from "../../config/everything-providers.ts";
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

  /** Every provider but those of `Everything`. */
  static get omniauthProviders(): string[] {
    const others = everythingProviders();
    return Devise.omniauthProviders.filter((name) => !others.includes(name));
  }

  /** A new, confirmed account, with a password nobody knows: "Forgot your password?" sets one. */
  static fromOmniauth(provider: string, uid: string, email: string): User {
    const user = new User({ provider, uid, email, password: Devise.friendlyToken() });
    user.skipConfirmationBang();
    return user;
  }
}
