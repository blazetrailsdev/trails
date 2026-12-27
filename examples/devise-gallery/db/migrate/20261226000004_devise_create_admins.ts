import { Migration } from "@blazetrails/activerecord";

export class DeviseCreateAdmins extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("admins", (t) => {
      t.string("email", { null: false, default: "" });
      t.string("encrypted_password", { null: false, default: "" });

      t.string("reset_password_token");
      t.datetime("reset_password_sent_at");

      t.integer("failed_attempts", { default: 0, null: false });
      t.string("unlock_token");
      t.datetime("locked_at");

      t.datetime("password_changed_at");
      t.string("unique_session_id");
      t.datetime("last_activity_at");
      t.datetime("expired_at");

      t.timestamps({ null: false });
    });

    await this.addIndex("admins", "email", { unique: true });
    await this.addIndex("admins", "reset_password_token", { unique: true });
    await this.addIndex("admins", "unlock_token", { unique: true });
    await this.addIndex("admins", "password_changed_at");
    await this.addIndex("admins", "last_activity_at");
    await this.addIndex("admins", "expired_at");

    await this.createTable("old_passwords", (t) => {
      t.string("encrypted_password", { null: false });
      t.string("password_archivable_type", { null: false });
      t.integer("password_archivable_id", { null: false });
      t.datetime("created_at");
    });

    await this.addIndex("old_passwords", ["password_archivable_type", "password_archivable_id"], {
      name: "index_password_archivable",
    });
  }
}
