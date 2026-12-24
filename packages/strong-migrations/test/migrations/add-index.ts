import type { Migration } from "@blazetrails/activerecord";
import { TestMigration, TestSchema } from "../support/active-record.js";

export class AddIndex extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name");
  }
}

export class AddIndexPartitioned extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("items", "name");
  }
}

export class AddIndexes extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name");
    await this.addIndex("users", "city");
  }
}

export class AddIndexUnique extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name", { unique: true });
  }
}

export class AddIndexUp extends TestMigration {
  static async up(this: Migration): Promise<void> {
    await this.methodMissing("addIndex", "users", "name");
  }

  static async down(this: Migration): Promise<void> {
    await this.methodMissing("removeIndex", "users", "name");
  }
}

export class AddIndexConcurrently extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addIndex("users", "name", { algorithm: "concurrently" });
  }
}

export class AddIndexConcurrentlyExpression extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addIndex("users", "lower(name)", { algorithm: "concurrently" });
  }
}

export class AddIndexAlgorithmCopy extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name", { algorithm: "copy" });
  }
}

export class AddIndexAlgorithmInplace extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name", { algorithm: "inplace" });
  }
}

export class AddIndexLockShared extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name", { lock: "shared" } as object);
  }
}

export class AddIndexLockExclusive extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name", { lock: "exclusive" } as object);
  }
}

export class AddIndexLockNone extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name", { lock: "none" } as object);
  }
}

export class AddIndexLockDefault extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name", { lock: "default" } as object);
  }
}

export class AddIndexSafetyAssured extends TestMigration {
  async change(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.addIndex("users", "name", { name: "boom" });
    });
  }
}

export class AddIndexNewTable extends TestMigration {
  async change(): Promise<void> {
    await this.createTable("new_users", (t) => {
      t.string("name");
    });

    await this.addIndex("new_users", "name");
  }
}

export class AddIndexSchema extends TestSchema {
  async change(): Promise<void> {
    await this.addIndex("users", "name", { name: "boom2" });
  }
}

export class AddIndexColumns extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", ["name", "city", "country", "deleted_at"]);
  }
}

export class AddIndexColumnsUnique extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addIndex("users", ["name", "city", "country", "deleted_at"], {
      unique: true,
      algorithm: "concurrently",
    });
  }
}

export class AddIndexName extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name", { name: "my_index" });
  }
}

export class AddIndexExtraArguments extends TestMigration {
  async change(): Promise<void> {
    await this.addIndex("users", "name", "extra");
  }
}

export class AddIndexConcurrentlyExtraArguments extends TestMigration {
  async change(): Promise<void> {
    // @ts-expect-error an extra argument is an ArgumentError
    await this.addIndex("users", "name", "extra", { algorithm: "concurrently" });
  }
}
