import { TestMigration } from "../support/active-record.js";

export class ValidateCheckConstraintSameTransaction extends TestMigration {
  async change(): Promise<void> {
    await this.addCheckConstraint("users", "credit_score > 0", {
      name: "credit_check",
      validate: false,
    });
    await this.validateCheckConstraint("users", { name: "credit_check" });
  }
}

export class ValidateCheckConstraintNoTransaction extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addCheckConstraint("users", "credit_score > 0", {
      name: "credit_check",
      validate: false,
    });
    await this.validateCheckConstraint("users", { name: "credit_check" });
  }
}
