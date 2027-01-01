import { ApplicationRecord } from "./application-record.ts";

/** The public half of a passkey or a security key, for the account types that have them. */
export class WebauthnCredential extends ApplicationRecord {
  static {
    this.belongsTo("passkey_user", { optional: true });
    this.belongsTo("everything", { optional: true });
    this.validates("passkey_user", { presence: true, if: ":isWithoutEverything" });
    this.validates("external_id", "public_key", "name", "sign_count", { presence: true });
    this.validates("external_id", { uniqueness: true });

    this.enum("authentication_factor", { first_factor: 0, second_factor: 1 });

    this.scope("passkey", function () {
      return this.firstFactor();
    });

    this.afterCreate(":endRememberMe");
  }

  isWithoutEverything(): boolean {
    return this.everything_id == null;
  }

  /** A key turns the second step on, so cookies made without one must stop working. */
  async endRememberMe(): Promise<void> {
    const everything = await this.everything;
    everything?.endRememberMe();
    await everything?.save({ validate: false });
  }
}
