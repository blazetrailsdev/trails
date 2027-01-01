import { Migration } from "@blazetrails/activerecord";

export class DeviseCreateEverythings extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("everythings", (t) => {
      t.string("email", { null: false, default: "" });
      t.string("encrypted_password", { null: false, default: "" });
      t.string("otp_secret");
      t.integer("consumed_timestep");
      t.boolean("otp_required_for_login", { null: false, default: false });
      t.text("otp_backup_codes");
      t.string("webauthn_id");
      t.integer("invitation_limit");
      t.datetime("remember_created_at");
      t.string("provider");
      t.string("uid");
      t.string("reset_password_token");
      t.datetime("reset_password_sent_at");
      t.string("confirmation_token");
      t.datetime("confirmed_at");
      t.datetime("confirmation_sent_at");
      t.string("unconfirmed_email");
      t.integer("failed_attempts", { null: false, default: 0 });
      t.string("unlock_token");
      t.datetime("locked_at");
      t.integer("sign_in_count", { null: false, default: 0 });
      t.datetime("current_sign_in_at");
      t.datetime("last_sign_in_at");
      t.string("current_sign_in_ip");
      t.string("last_sign_in_ip");
      t.datetime("password_changed_at");
      t.string("unique_session_id");
      t.datetime("last_activity_at");
      t.datetime("expired_at");
      t.integer("security_question_id");
      t.string("security_question_answer");
      t.string("paranoid_verification_code");
      t.integer("paranoid_verification_attempt", { default: 0 });
      t.datetime("paranoid_verified_at");

      t.timestamps({ null: false });
    });
    for (const column of [
      "email",
      "webauthn_id",
      "reset_password_token",
      "confirmation_token",
      "unlock_token",
      ["provider", "uid"],
    ]) {
      await this.addIndex("everythings", column, { unique: true });
    }

    await this.changeColumnNull("webauthn_credentials", "passkey_user_id", true);
    await this.addReference("webauthn_credentials", "everything", { foreignKey: true });
  }
}
