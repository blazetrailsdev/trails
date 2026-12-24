import { TestMigration } from "../support/active-record.js";

export class ChangeColumnNull extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumnNull("users", "name", false);
  }
}

export class ChangeColumnNullConstraint extends TestMigration {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.execute(
        'ALTER TABLE "users" ADD CONSTRAINT "test" CHECK ("name" IS NOT NULL) NOT VALID',
      );
      await this.execute('ALTER TABLE "users" VALIDATE CONSTRAINT "test"');
    });
    await this.changeColumnNull("users", "name", false);
  }

  async down(): Promise<void> {
    await this.execute('ALTER TABLE "users" DROP CONSTRAINT "test"');
    await this.changeColumnNull("users", "name", true);
  }
}

export class ChangeColumnNullConstraintMethods extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async up(): Promise<void> {
    await this.addCheckConstraint("users", "name IS NOT NULL", { name: "test", validate: false });
    await this.validateCheckConstraint("users", { name: "test" });
    await this.changeColumnNull("users", "name", false);
    await this.removeCheckConstraint("users", undefined, { name: "test" });
  }

  async down(): Promise<void> {
    await this.changeColumnNull("users", "name", true);
  }
}

export class ChangeColumnNullConstraintUnvalidated extends TestMigration {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.execute(
        'ALTER TABLE "users" ADD CONSTRAINT "test" CHECK ("name" IS NOT NULL) NOT VALID',
      );
    });
    await this.changeColumnNull("users", "name", false);
  }

  async down(): Promise<void> {
    await this.execute('ALTER TABLE "users" DROP CONSTRAINT "test"');
    await this.changeColumnNull("users", "name", true);
  }
}

export class ChangeColumnNullConstraintDefault extends TestMigration {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.execute(
        'ALTER TABLE "users" ADD CONSTRAINT "test" CHECK ("name" IS NOT NULL) NOT VALID',
      );
      await this.execute('ALTER TABLE "users" VALIDATE CONSTRAINT "test"');
    });
    await this.changeColumnNull("users", "name", false, "Andy");
  }

  async down(): Promise<void> {
    await this.execute('ALTER TABLE "users" DROP CONSTRAINT "test"');
    await this.changeColumnNull("users", "name", true);
  }
}

export class ChangeColumnNullDefault extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumnNull("users", "name", false, "Andy");
  }
}

export class ChangeColumnNullDefaultCallable extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumnNull("users", "deleted_at", false, () => "clock_timestamp()");
  }
}

export class ChangeColumnNullDefaultUUID extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "uuid");
    await this.changeColumnNull("users", "nice", false, "gen_random_uuid()");
  }
}

export class ChangeColumnNullQuoted extends TestMigration {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.execute(
        'ALTER TABLE "users" ADD CONSTRAINT "test" CHECK ("interval" IS NOT NULL) NOT VALID',
      );
      await this.execute('ALTER TABLE "users" VALIDATE CONSTRAINT "test"');
    });
    await this.changeColumnNull("users", "interval", false);
  }

  async down(): Promise<void> {
    await this.execute('ALTER TABLE "users" DROP CONSTRAINT "test"');
    await this.changeColumnNull("users", "interval", true);
  }
}

export class ChangeColumnNullLongName extends TestMigration {
  async change(): Promise<void> {
    const column = "a".repeat(53);
    await this.addColumn("users", column, "string");
    await this.changeColumnNull("users", column, false);
  }
}
