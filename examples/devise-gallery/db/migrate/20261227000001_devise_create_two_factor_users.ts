import { Migration } from "@blazetrails/activerecord";

export class DeviseCreateTwoFactorUsers extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("two_factor_users", (t) => {
      t.string("email", { null: false, default: "" });
      t.string("encrypted_password", { null: false, default: "" });

      t.string("otp_secret");
      t.integer("consumed_timestep");
      t.boolean("otp_required_for_login", { null: false, default: false });
      t.text("otp_backup_codes");

      t.string("reset_password_token");
      t.datetime("reset_password_sent_at");

      t.integer("failed_attempts", { null: false, default: 0 });
      t.string("unlock_token");
      t.datetime("locked_at");

      t.timestamps({ null: false });
    });

    await this.addIndex("two_factor_users", "email", { unique: true });
    await this.addIndex("two_factor_users", "reset_password_token", { unique: true });
    await this.addIndex("two_factor_users", "unlock_token", { unique: true });
  }
}
