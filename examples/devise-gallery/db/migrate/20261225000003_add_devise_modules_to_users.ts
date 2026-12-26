import { Migration } from "@blazetrails/activerecord";

export class AddDeviseModulesToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.changeTable("users", { bulk: true }, (t) => {
      // Recoverable
      t.string("reset_password_token");
      t.datetime("reset_password_sent_at");

      // Rememberable
      t.datetime("remember_created_at");

      // Trackable
      t.integer("sign_in_count", { default: 0, null: false });
      t.datetime("current_sign_in_at");
      t.datetime("last_sign_in_at");
      t.string("current_sign_in_ip");
      t.string("last_sign_in_ip");

      // Confirmable
      t.string("confirmation_token");
      t.datetime("confirmed_at");
      t.datetime("confirmation_sent_at");
      t.string("unconfirmed_email");

      // Lockable
      t.integer("failed_attempts", { default: 0, null: false });
      t.string("unlock_token");
      t.datetime("locked_at");
    });

    await this.addIndex("users", "reset_password_token", { unique: true });
    await this.addIndex("users", "confirmation_token", { unique: true });
    await this.addIndex("users", "unlock_token", { unique: true });
  }
}
