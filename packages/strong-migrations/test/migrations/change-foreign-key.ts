import { TestMigration } from "../support/active-record.js";

export class ChangeForeignKeyEnforced extends TestMigration {
  async change(): Promise<void> {
    await this.addForeignKey("users", "orders", { enforced: false } as object);
    await this.methodMissing("changeForeignKey", "users", "orders", { enforced: true });
  }
}
