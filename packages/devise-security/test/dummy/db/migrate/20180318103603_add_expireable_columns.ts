import { MIGRATION_CLASS } from "../../config/initializers/migration-class.js";

export class AddExpireableColumns extends MIGRATION_CLASS {
  async change(): Promise<void> {
    await this.addColumn("users", "expired_at", "datetime");
    await this.addColumn("users", "last_activity_at", "datetime");
  }
}
