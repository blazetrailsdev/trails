import { Migration } from "@blazetrails/activerecord";

export class DeviseCreatePasskeyUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("passkey_users", (t) => {
      t.string("email", { null: false, default: "" });
      t.string("encrypted_password", { null: false, default: "" });
      t.string("webauthn_id");

      t.timestamps({ null: false });
    });

    await this.addIndex("passkey_users", "email", { unique: true });
    await this.addIndex("passkey_users", "webauthn_id", { unique: true });
  }
}
