import { Migration } from "@blazetrails/activerecord";

export class CreateWebauthnCredentials extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("webauthn_credentials", (t) => {
      t.string("external_id", { null: false });
      t.string("name", { null: false });
      t.text("public_key", { null: false });
      t.integer("sign_count", { limit: 8, null: false });
      t.references("passkey_user", { null: false, foreignKey: true });
      t.integer("authentication_factor", { limit: 1, null: false });
      t.boolean("discoverable", { null: false, default: false });
      t.boolean("uv_initialized", { null: false, default: false });

      t.timestamps();
    });
    await this.addIndex("webauthn_credentials", "external_id", { unique: true });
  }
}
