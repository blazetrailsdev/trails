import { MIGRATION_CLASS } from "../../config/initializers/migration-class.js";

export class CreateTables extends MIGRATION_CLASS {
  static async up(): Promise<void> {
    await this.nearestDelegate!.createTable("users", {}, (t) => {
      t.string("username");
      t.string("facebook_token");

      t.string("unique_session_id");

      t.string("email", { null: false, default: "" });
      t.string("encrypted_password", { null: false, default: "" });

      t.datetime("password_changed_at");

      t.datetime("current_sign_in_at");
      t.datetime("last_sign_in_at");
      t.string("current_sign_in_ip");
      t.string("last_sign_in_ip");
      t.integer("sign_in_count", { default: 0 });
      t.integer("failed_attempts", { default: 0 });
      t.timestamps({ null: false });
    });
    await this.nearestDelegate!.addIndex("users", "password_changed_at");
    await this.nearestDelegate!.addIndex("users", "email");

    await this.nearestDelegate!.createTable("secure_users", {}, (t) => {
      t.string("email");
      t.string("encrypted_password", { null: false, default: "" });
      t.timestamps({ null: false });
    });

    await this.nearestDelegate!.createTable("old_passwords", {}, (t) => {
      t.string("encrypted_password", { null: false });
      t.string("password_salt");
      t.string("password_archivable_type", { null: false });
      t.integer("password_archivable_id", { null: false });
      t.datetime("created_at");
    });
    await this.nearestDelegate!.addIndex(
      "old_passwords",
      ["password_archivable_type", "password_archivable_id"],
      { name: "index_password_archivable" },
    );
  }

  static async down(): Promise<void> {
    await this.nearestDelegate!.dropTable("users");
    await this.nearestDelegate!.dropTable("secure_users");
    await this.nearestDelegate!.dropTable("old_passwords");
  }
}
