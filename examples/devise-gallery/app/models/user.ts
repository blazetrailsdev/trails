import type { Duration } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import type { Range } from "@blazetrails/ruby-compat/range";
import { ApplicationRecord } from "./application-record.ts";

export class User extends ApplicationRecord {
  declare static devise: (...modules: string[]) => void;
  declare static maximumAttempts: number;
  declare static passwordLength: Range;
  declare static timeoutIn: Duration;
  declare static unlockIn: Duration;
  declare static findForDatabaseAuthentication: (
    conditions: Record<string, unknown>,
  ) => Promise<User | null>;

  declare isAccessLocked: () => boolean;
  declare skipConfirmationBang: () => void;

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
