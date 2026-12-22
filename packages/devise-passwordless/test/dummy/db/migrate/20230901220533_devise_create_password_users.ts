import { Migration } from "@blazetrails/activerecord";

export class DeviseCreatePasswordUsers extends Migration.get(6.0) {
  async change(): Promise<void> {
    await this.createTable("password_users", {}, (t) => {
      t.string("email", { null: false, default: "" });
      t.string("encrypted_password", { null: false, default: "" });

      t.string("reset_password_token");
      t.datetime("reset_password_sent_at");

      t.datetime("remember_created_at");

      t.timestamps({ null: false });
    });

    await this.addIndex("password_users", "email", { unique: true });
    await this.addIndex("password_users", "reset_password_token", { unique: true });
  }
}
