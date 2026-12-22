import { MIGRATION_CLASS } from "../../config/initializers/migration-class.js";

export class AddRecoverableColumns extends MIGRATION_CLASS {
  async change(): Promise<void> {
    await this.addColumn("users", "reset_password_token", "string");
    await this.addColumn("users", "reset_password_sent_at", "datetime");
  }
}
