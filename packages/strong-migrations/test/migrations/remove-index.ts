import { TestMigration } from "../support/active-record.js";

export class RemoveIndex extends TestMigration {
  async change(): Promise<void> {
    await this.removeIndex("users", "name");
  }
}

export class RemoveIndexPartitioned extends TestMigration {
  async change(): Promise<void> {
    await this.removeIndex("items", "name");
  }
}

export class RemoveIndexColumn extends TestMigration {
  async change(): Promise<void> {
    await this.removeIndex("users", { column: "name" });
  }
}

export class RemoveIndexName extends TestMigration {
  async change(): Promise<void> {
    await this.removeIndex("users", { name: "my_index" });
  }
}

export class RemoveIndexOptions extends TestMigration {
  async change(): Promise<void> {
    await this.removeIndex("users", "name", { name: "my_index", ifExists: true });
  }
}

export class RemoveIndexConcurrently extends TestMigration {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.removeIndex("users", { column: "name", algorithm: "concurrently" });
  }
}

export class RemoveIndexAlgorithmCopy extends TestMigration {
  async change(): Promise<void> {
    await this.removeIndex("users", { column: "name", algorithm: "copy" });
  }
}

export class RemoveIndexAlgorithmInplace extends TestMigration {
  async change(): Promise<void> {
    await this.removeIndex("users", { column: "name", algorithm: "inplace" });
  }
}

export class RemoveIndexLockShared extends TestMigration {
  async change(): Promise<void> {
    await this.removeIndex("users", { column: "name", lock: "shared" } as object);
  }
}

export class RemoveIndexLockNone extends TestMigration {
  async change(): Promise<void> {
    await this.removeIndex("users", { column: "name", lock: "none" } as object);
  }
}

export class RemoveIndexExtraArguments extends TestMigration {
  async change(): Promise<void> {
    // @ts-expect-error an extra argument is an ArgumentError
    await this.removeIndex("users", "name", "extra");
  }
}
