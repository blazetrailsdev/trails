import { ApplicationRecord } from "./application-record.ts";

/** The public half of a passkey, as `devise:webauthn:install` writes it. */
export class WebauthnCredential extends ApplicationRecord {
  static {
    this.belongsTo("passkey_user");
    this.validates("external_id", "public_key", "name", "sign_count", { presence: true });
    this.validates("external_id", { uniqueness: true });

    this.enum("authentication_factor", { first_factor: 0, second_factor: 1 });

    this.scope("passkey", function () {
      return this.firstFactor();
    });
  }
}
