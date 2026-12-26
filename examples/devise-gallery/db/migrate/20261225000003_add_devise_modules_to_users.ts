import { Migration } from "@blazetrails/activerecord";

export class AddDeviseModulesToUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.changeTable("users", { bulk: true }, async (t) => {
      await t.string("reset_password_token");
      await t.datetime("reset_password_sent_at");

      await t.datetime("remember_created_at");

      await t.integer("sign_in_count", { default: 0, null: false });
      await t.datetime("current_sign_in_at");
      await t.datetime("last_sign_in_at");
      await t.string("current_sign_in_ip");
      await t.string("last_sign_in_ip");

      await t.string("confirmation_token");
      await t.datetime("confirmed_at");
      await t.datetime("confirmation_sent_at");
      await t.string("unconfirmed_email");

      await t.integer("failed_attempts", { default: 0, null: false });
      await t.string("unlock_token");
      await t.datetime("locked_at");
    });

    await this.addIndex("users", "reset_password_token", { unique: true });
    await this.addIndex("users", "confirmation_token", { unique: true });
    await this.addIndex("users", "unlock_token", { unique: true });
  }
}
