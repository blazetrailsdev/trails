import { MIGRATION_CLASS } from "../../config/initializers/migration-class.js";

export class AddRememberableColumns extends MIGRATION_CLASS {
  async change(): Promise<void> {
    await this.addColumn("users", "remember_created_at", "datetime");
  }
}
