import { Migration } from "@blazetrails/activerecord";

export class DeviseCreatePasswordlessUsers extends Migration.get(6.0) {
  async change(): Promise<void> {
    await this.createTable("passwordless_users", {}, (t) => {
      t.string("email", { null: false });

      t.datetime("remember_created_at");
      t.string("remember_token", { limit: 20 });

      t.integer("sign_in_count", { default: 0, null: false });
      t.datetime("current_sign_in_at");
      t.datetime("last_sign_in_at");
      t.string("current_sign_in_ip");
      t.string("last_sign_in_ip");

      t.string("confirmation_token");
      t.datetime("confirmed_at");
      t.datetime("confirmation_sent_at");
      t.string("unconfirmed_email");

      t.timestamps({ null: false });
    });

    await this.addIndex("passwordless_users", "email", { unique: true });
    await this.addIndex("passwordless_users", "confirmation_token", { unique: true });
  }
}
