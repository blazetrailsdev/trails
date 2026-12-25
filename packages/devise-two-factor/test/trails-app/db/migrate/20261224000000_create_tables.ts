import { Migration } from "@blazetrails/activerecord";
import { isPostgres } from "../../config/database.js";

export class CreateTables extends Migration.get(8.1) {
  async change(): Promise<void> {
    for (const table of ["users", "admins", "bypass_users"]) {
      await this.createTable(table, {}, (t) => {
        t.string("email", { null: false, default: "" });
        t.string("encrypted_password", { null: false, default: "" });

        t.string("otp_secret");
        t.integer("consumed_timestep");
        t.boolean("otp_required_for_login");

        t.integer("failed_attempts", { null: false, default: 0 });
        t.string("unlock_token");
        t.datetime("locked_at");
      });
    }

    if (isPostgres) await this.addColumn("users", "otp_backup_codes", "string", { array: true });
    else await this.addColumn("users", "otp_backup_codes", "text");
  }
}
