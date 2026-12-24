import { TestMigration } from "../support/active-record.js";

export class AddReference extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { index: true });
  }
}

export class AddReferencePolymorphic extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { polymorphic: true, index: true });
  }
}

export class AddReferenceNoIndex extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "country", { index: false });
  }
}

export class AddReferenceDefault extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "ip");
  }
}

export class AddReferenceForeignKey extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { foreignKey: true, index: false });
  }
}

export class AddReferenceForeignKeyValidateFalse extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { foreignKey: { validate: false }, index: false });
  }
}

export class AddReferenceForeignKeyValidateFalseIndex extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { foreignKey: { validate: false } });
  }
}

export class AddReferenceForeignKeyEnforcedFalse extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", {
      foreignKey: { enforced: false } as object,
      index: false,
    });
  }
}

export class AddReferenceForeignKeyToTable extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { foreignKey: { toTable: "users" }, index: false });
  }
}

export class AddReferenceForeignKeyOnDelete extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", {
      foreignKey: { onDelete: "nullify" },
      index: false,
    });
  }
}

export class AddReferenceConcurrently extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addReference("users", "ip", { index: { algorithm: "concurrently" } });
  }
}

export class AddBelongsTo extends TestMigration {
  async change(): Promise<void> {
    await this.addBelongsTo("users", "device", { index: true });
  }
}

export class AddReferenceExtraArguments extends TestMigration {
  async change(): Promise<void> {
    // @ts-expect-error an extra argument is an ArgumentError
    await this.addReference("users", "device", "extra", { index: true });
  }
}

export class AddReferenceAlgorithmCopy extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { algorithm: "copy" } as object);
  }
}

export class AddReferenceAlgorithmInstant extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { algorithm: "instant" } as object);
  }
}

export class AddReferenceLockShared extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { lock: "shared" } as object);
  }
}

export class AddReferenceLockNone extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { lock: "none" } as object);
  }
}

export class AddReferenceIndexAlgorithmCopy extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { index: { algorithm: "copy" } });
  }
}

export class AddReferenceIndexAlgorithmInplace extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { index: { algorithm: "inplace" } });
  }
}

export class AddReferenceIndexLockShared extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { index: { lock: "shared" } as object });
  }
}

export class AddReferenceIndexLockNone extends TestMigration {
  async change(): Promise<void> {
    await this.addReference("users", "device", { index: { lock: "none" } as object });
  }
}
