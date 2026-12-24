import { TestMigration } from "../support/active-record.js";

export class ChangeCheckConstraintEnforced extends TestMigration {
  async change(): Promise<void> {
    await this.addCheckConstraint("users", "credit_score > 0", {
      name: "credit_check",
      enforced: false,
    });
    await this.methodMissing("changeCheckConstraint", "users", {
      name: "credit_check",
      enforced: true,
    });
  }
}
