import { TestMigration } from "../support/active-record.js";

export class Version extends TestMigration {
  constructor() {
    super("Version", 20260101000001);
  }

  async change(): Promise<void> {
    await this.changeColumnNull("users", "city", false, "San Francisco");
  }
}
