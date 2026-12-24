import { TestMigration } from "../support/active-record.js";

export class AddCheckConstraint extends TestMigration {
  async change(): Promise<void> {
    await this.addCheckConstraint("users", "credit_score > 0");
  }
}

export class AddCheckConstraintSafe extends TestMigration {
  async change(): Promise<void> {
    await this.addCheckConstraint("users", "credit_score > 0", { validate: false });
  }
}

export class AddCheckConstraintEnforcedFalse extends TestMigration {
  async change(): Promise<void> {
    await this.addCheckConstraint("users", "credit_score > 0", { enforced: false });
  }
}

export class AddCheckConstraintNewTable extends TestMigration {
  async change(): Promise<void> {
    await this.createTable("new_users", (t) => {
      t.string("name");
    });

    await this.addCheckConstraint("new_users", "name IS NOT NULL");
  }
}

export class AddCheckConstraintName extends TestMigration {
  async change(): Promise<void> {
    await this.addCheckConstraint("users", "credit_score > 0", { name: "credit_check" });
  }
}

export class AddCheckConstraintExtraArguments extends TestMigration {
  async change(): Promise<void> {
    // @ts-expect-error an extra argument is an ArgumentError
    await this.addCheckConstraint("users", "credit_score > 0", "extra");
  }
}
