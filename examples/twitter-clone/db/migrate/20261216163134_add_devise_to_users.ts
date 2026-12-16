import { Migration, IrreversibleMigration } from "@blazetrails/activerecord";

export class AddDeviseToUsers extends Migration.get(8.1) {
  async up(): Promise<void> {
    await this.changeTable("users", async (t) => {
      // Database authenticatable
      await t.string("email", { null: false, default: "" });
      await t.string("encrypted_password", { null: false, default: "" });

      // Recoverable
      await t.string("reset_password_token");
      await t.datetime("reset_password_sent_at");

      // Rememberable
      await t.datetime("remember_created_at");

      // Trackable
      await t.integer("sign_in_count", { default: 0, null: false });
      await t.datetime("current_sign_in_at");
      await t.datetime("last_sign_in_at");
      await t.string("current_sign_in_ip");
      await t.string("last_sign_in_ip");

      // Confirmable
      await t.string("confirmation_token");
      await t.datetime("confirmed_at");
      await t.datetime("confirmation_sent_at");
      await t.string("unconfirmed_email"); // Only if using reconfirmable

      // Lockable
      await t.integer("failed_attempts", { default: 0, null: false }); // Only if lock strategy is "failedAttempts"
      await t.string("unlock_token"); // Only if unlock strategy is "email" or "both"
      await t.datetime("locked_at");

      // Uncomment below if timestamps were not included in your original model.
      // await t.timestamps({ null: false });
    });

    await this.addIndex("users", "email", { unique: true });
    await this.addIndex("users", "reset_password_token", { unique: true });
    await this.addIndex("users", "confirmation_token", { unique: true });
    await this.addIndex("users", "unlock_token", { unique: true });
  }

  async down(): Promise<void> {
    // By default, we don't want to make any assumption about how to roll back a migration when your
    // model already existed. Please edit below which fields you would like to remove in this migration.
    throw new IrreversibleMigration();
  }
}
