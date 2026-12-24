import { TestMigration } from "../support/active-record.js";

export class AddExclusionConstraint extends TestMigration {
  async change(): Promise<void> {
    await this.addExclusionConstraint("users", "credit_score WITH =", { using: "gist" });
  }
}

export class AddExclusionConstraintNewTable extends TestMigration {
  async change(): Promise<void> {
    await this.createTable("new_users", (t) => {
      t.decimal("credit_score", { precision: 10, scale: 5 });
    });

    await this.addExclusionConstraint("new_users", "credit_score WITH =", { using: "gist" });
  }
}
