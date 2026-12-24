import { TestMigration } from "../support/active-record.js";

export class ChangeColumnDefault extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumnDefault("users", "name", "Test");
  }
}

export class ChangeColumnDefaultHash extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumnDefault("users", "name", { from: null, to: "Test" });
  }
}

export class ChangeColumnDefaultNewColumn extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "boolean");
    await this.changeColumnDefault("users", "nice", { from: null, to: true });
  }
}
