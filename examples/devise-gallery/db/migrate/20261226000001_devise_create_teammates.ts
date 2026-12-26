import { Migration } from "@blazetrails/activerecord";

export class DeviseCreateTeammates extends Migration.get(8.1) {
  async change(): Promise<void> {
    await this.createTable("teammates", (t) => {
      t.string("email", { null: false, default: "" });
      t.string("encrypted_password", { null: false, default: "" });

      t.string("reset_password_token");
      t.datetime("reset_password_sent_at");

      t.datetime("remember_created_at");

      t.integer("invitation_limit");

      t.timestamps({ null: false });
    });

    await this.addIndex("teammates", "email", { unique: true });
    await this.addIndex("teammates", "reset_password_token", { unique: true });
  }
}
