import { TestMigration } from "../support/active-record.js";

export class AddForeignKey extends TestMigration {
  async change(): Promise<void> {
    await this.addForeignKey("users", "orders");
  }
}

export class AddForeignKeySafe extends TestMigration {
  async change(): Promise<void> {
    await this.addForeignKey("users", "orders", { validate: false });
  }
}

export class AddForeignKeyExtraArguments extends TestMigration {
  async change(): Promise<void> {
    // @ts-expect-error an extra argument is an ArgumentError
    await this.addForeignKey("users", "orders", "extra");
  }
}

export class AddForeignKeyName extends TestMigration {
  async change(): Promise<void> {
    await this.addForeignKey("users", "orders", { name: "fk1" });
    await this.addForeignKey("users", "orders", { name: "fk2" });
  }
}

export class AddForeignKeyColumn extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "other_order", { index: false });
    await this.addForeignKey("users", "orders", { column: "order_id" });
    await this.addForeignKey("users", "orders", { column: "other_order_id" });
  }
}

export class AddForeignKeyNoChecks extends TestMigration {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      try {
        await this.execute("SET SESSION foreign_key_checks = 0");
        await this.addForeignKey("users", "orders");
      } finally {
        await this.execute("SET SESSION foreign_key_checks = 1");
      }
    });
  }

  async down(): Promise<void> {
    await this.removeForeignKey("users", "orders");
  }
}

export class AddForeignKeyEnforcedFalse extends TestMigration {
  async change(): Promise<void> {
    await this.addForeignKey("users", "orders", { enforced: false } as object);
  }
}
