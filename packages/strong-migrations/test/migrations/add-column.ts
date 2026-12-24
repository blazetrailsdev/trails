import { TestMigration } from "../support/active-record.js";

export class AddColumnDefault extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "boolean", { default: true });
  }
}

export class AddColumnDefaultNull extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "boolean", { default: null });
  }
}

export class AddColumnDefaultNotNull extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "uuid", { default: "gen_random_uuid()", null: false });
  }
}

export class AddColumnDefaultSafe extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "boolean");
    await this.changeColumnDefault("users", "nice", { from: true, to: false });
  }
}

export class AddColumnDefaultCallable extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "datetime", { default: () => "clock_timestamp()" });
  }
}

export class AddColumnDefaultCallableNow extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "datetime", { default: () => "(now())" });
  }
}

export class AddColumnDefaultCallableNowSafe extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "nice", "datetime");
    await this.changeColumnDefault("users", "nice", () => "(now())");
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "nice");
  }
}

export class AddColumnDefaultUUID extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "uuid", { default: "gen_random_uuid()" });
  }
}

export class AddColumnDefaultUUIDSafe extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "nice", "uuid");
    await this.changeColumnDefault("users", "nice", "gen_random_uuid()");
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "nice");
  }
}

export class AddColumnJson extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "properties", "json");
  }
}

export class AddColumnVirtual extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "virtual", { type: "string", as: "LOWER(city)" });
  }
}

export class AddColumnVirtualStored extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "virtual", {
      type: "string",
      as: "LOWER(city)",
      stored: true,
    });
  }
}

export class AddColumnPrimaryKey extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "primary_key");
  }
}

export class AddColumnSerial extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "serial");
  }
}

export class AddColumnBigserial extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "bigserial");
  }
}

export class AddColumnAlgorithmCopy extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "boolean", { algorithm: "copy" } as object);
  }
}

export class AddColumnAlgorithmInstant extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "boolean", { algorithm: "instant" } as object);
  }
}

export class AddColumnLockShared extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "boolean", { lock: "shared" } as object);
  }
}

export class AddColumnLockNone extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "nice", "boolean", { lock: "none" } as object);
  }
}
