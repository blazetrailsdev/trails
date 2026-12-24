import { TestMigration } from "../support/active-record.js";

export class CheckDown extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "age", "integer");
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "age");
  }
}

export class CheckDownSafe extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "age", "integer");
  }

  async down(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.removeColumn("users", "age");
    });
  }
}

export class CheckDownChange extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addIndex("users", "name", { algorithm: "concurrently" });
    await this.removeIndex("users", "name");
  }
}

export class CheckDownChangeSafe extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addIndex("users", "name", { algorithm: "concurrently" });
    await this.removeIndex("users", { column: "name", algorithm: "concurrently" });
  }
}

export class CheckDownSafetyAssured extends TestMigration {
  async change(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.addColumn("users", "age", "integer");
    });
  }
}
