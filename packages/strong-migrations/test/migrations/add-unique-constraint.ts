import { TestMigration } from "../support/active-record.js";

export class AddUniqueConstraint extends TestMigration {
  async change(): Promise<void> {
    await this.addUniqueConstraint("users", "name");
  }
}

export class AddUniqueConstraintUsingIndex extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async up(): Promise<void> {
    await this.addIndex("users", "name", { unique: true, algorithm: "concurrently" });
    await this.addUniqueConstraint("users", undefined, { usingIndex: "index_users_on_name" });
  }

  async down(): Promise<void> {
    await this.removeUniqueConstraint("users", "name");
  }
}

export class AddUniqueConstraintNewTable extends TestMigration {
  async change(): Promise<void> {
    await this.createTable("new_users", (t) => {
      t.string("name");
    });

    await this.addUniqueConstraint("new_users", "name");
  }
}
