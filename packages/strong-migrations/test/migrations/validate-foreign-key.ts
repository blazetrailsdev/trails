import { TestMigration } from "../support/active-record.js";

export class ValidateForeignKeySameTransaction extends TestMigration {
  async change(): Promise<void> {
    await this.addForeignKey("users", "orders", { validate: false });
    await this.validateForeignKey("users", "orders");
  }
}

export class ValidateForeignKeyNoTransaction extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addForeignKey("users", "orders", { validate: false });
    await this.validateForeignKey("users", "orders");
  }
}
