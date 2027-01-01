import { ApplicationRecord } from "./application-record.ts";

/** A password reset must not sign in, since only the password step asks for the security key. */
export class PasskeyUser extends ApplicationRecord {
  static {
    this.devise(
      "databaseAuthenticatable",
      "registerable",
      "recoverable",
      "validatable",
      "passkeyAuthenticatable",
      "webauthnTwoFactorAuthenticatable",
      { signInAfterResetPassword: false },
    );
  }
}
