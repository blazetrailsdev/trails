import { Migration } from "@blazetrails/activerecord";

export class CreateTables extends Migration.get(5.0) {
  static async up(): Promise<void> {
    await this.nearestDelegate!.createTable("users", {}, (t) => {
      t.string("username");
      t.string("facebook_token");

      t.string("email", { null: false, default: "" });
      t.string("encrypted_password", { null: false, default: "" });

      t.string("reset_password_token");
      t.datetime("reset_password_sent_at");

      t.datetime("remember_created_at");

      t.integer("sign_in_count", { default: 0 });
      t.datetime("current_sign_in_at");
      t.datetime("last_sign_in_at");
      t.string("current_sign_in_ip");
      t.string("last_sign_in_ip");

      t.string("confirmation_token");
      t.datetime("confirmed_at");
      t.datetime("confirmation_sent_at");

      t.integer("failed_attempts", { default: 0 });
      t.string("unlock_token");
      t.datetime("locked_at");

      t.timestamps({ null: false });
    });

    await this.nearestDelegate!.createTable("admins", {}, (t) => {
      t.string("email", { null: true });
      t.string("encrypted_password", { null: true });

      t.string("reset_password_token");
      t.datetime("reset_password_sent_at");

      t.datetime("remember_created_at");

      t.string("confirmation_token");
      t.datetime("confirmed_at");
      t.datetime("confirmation_sent_at");
      t.string("unconfirmed_email");

      t.datetime("locked_at");

      t.boolean("active", { default: false });

      t.timestamps({ null: false });
    });
  }

  static async down(): Promise<void> {
    await this.nearestDelegate!.dropTable("users");
    await this.nearestDelegate!.dropTable("admins");
  }
}
