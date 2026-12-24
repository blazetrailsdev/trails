import { TestMigration } from "../support/active-record.js";

export class RemoveColumn extends TestMigration {
  async change(): Promise<void> {
    await this.removeColumn("users", "name", "string");
  }
}

export class RemoveColumns extends TestMigration {
  async change(): Promise<void> {
    await this.removeColumns("users", "name", "other");
  }
}

export class RemoveColumnsType extends TestMigration {
  async change(): Promise<void> {
    await this.removeColumns("users", "name", "other", { type: "text" });
  }
}

export class RemoveTimestamps extends TestMigration {
  async change(): Promise<void> {
    await this.removeTimestamps("users");
  }
}

export class RemoveReference extends TestMigration {
  async change(): Promise<void> {
    await this.removeReference("users", "device");
  }
}

export class RemoveReferencePolymorphic extends TestMigration {
  async change(): Promise<void> {
    await this.removeReference("users", "device", { polymorphic: true });
  }
}

export class RemoveBelongsTo extends TestMigration {
  async change(): Promise<void> {
    await this.removeBelongsTo("users", "device");
  }
}
