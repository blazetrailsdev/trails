import { MIGRATION_CLASS } from "../../config/initializers/migration-class.js";

export class AddConfirmableColumns extends MIGRATION_CLASS {
  async change(): Promise<void> {
    await this.addColumn("users", "confirmation_token", "string");
    await this.addColumn("users", "confirmed_at", "datetime");
    await this.addColumn("users", "confirmation_sent_at", "datetime");
    await this.addColumn("users", "unconfirmed_email", "string");
  }
}
