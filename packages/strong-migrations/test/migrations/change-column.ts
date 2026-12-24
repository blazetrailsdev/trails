import { TestMigration } from "../support/active-record.js";

export class ChangeColumn extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumn("users", "properties", "bad_name");
  }
}

export class ChangeColumnVarcharToText extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "name", "text");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "name", "string");
  }
}

export class ChangeColumnVarcharToCitext extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "name", "citext");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "name", "string");
  }
}

export class ChangeColumnVarcharIncreaseLimit extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 21 });
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }
}

export class ChangeColumnVarcharIncreaseLimit64 extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 64 });
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }
}

export class ChangeColumnVarcharIncreaseLimit256 extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 256 });
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }
}

export class ChangeColumnVarcharDecreaseLimit extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 19 });
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }
}

export class ChangeColumnVarcharRemoveLimit extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "country", "string");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }
}

export class ChangeColumnVarcharAddLimit extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "country", "string");
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }
}

export class ChangeColumnTextToVarcharLimit extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "description", "string", { limit: 20 });
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "description", "text");
  }
}

export class ChangeColumnTextToVarcharNoLimit extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "description", "string");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "description", "text");
  }
}

export class ChangeColumnTextToCitext extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "description", "citext");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "description", "text");
  }
}

export class ChangeColumnTextToCitextIndexed extends TestMigration {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.addIndex("users", "description");
    });
    await this.changeColumn("users", "description", "citext");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "description", "text");
    await this.removeIndex("users", "description");
  }
}

export class ChangeColumnTextToCitextIndexedExpression extends TestMigration {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.addIndex("users", "lower(description)");
    });
    await this.changeColumn("users", "description", "citext");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "description", "text");
    await this.removeIndex("users", "description");
  }
}

export class ChangeColumnCitextToText extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "code", "text");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "code", "citext");
  }
}

export class ChangeColumnCitextToTextIndexed extends TestMigration {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.addIndex("users", "code");
    });
    await this.changeColumn("users", "code", "text");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "code", "citext");
    await this.removeIndex("users", "code");
  }
}

export class ChangeColumnCitextToVarcharLimit extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "code", "string", { limit: 20 });
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "code", "citext");
  }
}

export class ChangeColumnCitextToVarcharNoLimit extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "code", "string");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "code", "citext");
  }
}

export class ChangeColumnCitextToVarcharNoLimitIndexed extends TestMigration {
  async up(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.addIndex("users", "code");
    });
    await this.changeColumn("users", "code", "string");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "code", "citext");
    await this.removeIndex("users", "code");
  }
}

export class ChangeColumnDecimalDecreasePrecision extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "credit_score", "decimal", { precision: 9, scale: 5 });
  }
}

export class ChangeColumnDecimalChangeScale extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "credit_score", "decimal", { precision: 10, scale: 6 });
  }
}

export class ChangeColumnDecimalIncreasePrecision extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "credit_score", "decimal", { precision: 11, scale: 5 });
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "credit_score", "decimal", { precision: 10, scale: 5 });
  }
}

export class ChangeColumnDecimalUnconstrained extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "credit_score", "decimal");
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "credit_score", "decimal", { precision: 10, scale: 5 });
  }
}

export class ChangeColumnTimestamps extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "deleted_at", "timestamptz");
    await this.changeColumn("users", "deleted_at", "timestamp");
  }
}

export class ChangeColumnDatetimeIncreasePrecision extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "joined_at", "datetime", { precision: 0 });
    await this.changeColumn("users", "joined_at", "datetime", { precision: 3 });
    await this.changeColumn("users", "joined_at", "datetime", { precision: 6 });
    await this.changeColumn("users", "joined_at", "datetime");
    await this.changeColumn("users", "joined_at", "datetime", { precision: 6 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "joined_at");
  }
}

export class ChangeColumnDatetimeDecreasePrecision extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "joined_at", "datetime");
    await this.changeColumn("users", "joined_at", "datetime", { precision: 3 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "joined_at");
  }
}

export class ChangeColumnTimestampIncreaseLimit extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "joined_at", "timestamp", { limit: 0 });
    await this.changeColumn("users", "joined_at", "timestamp", { limit: 3 });
    await this.changeColumn("users", "joined_at", "timestamp", { limit: 6 });
    await this.changeColumn("users", "joined_at", "timestamp");
    await this.changeColumn("users", "joined_at", "timestamp", { limit: 6 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "joined_at");
  }
}

export class ChangeColumnTimestampDecreaseLimit extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "joined_at", "timestamp");
    await this.changeColumn("users", "joined_at", "timestamp", { limit: 3 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "joined_at");
  }
}

export class ChangeColumnTimestamptzIncreaseLimit extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "joined_at", "timestamptz", { limit: 0 });
    await this.changeColumn("users", "joined_at", "timestamptz", { limit: 3 });
    await this.changeColumn("users", "joined_at", "timestamptz", { limit: 6 });
    await this.changeColumn("users", "joined_at", "timestamptz");
    await this.changeColumn("users", "joined_at", "timestamptz", { limit: 6 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "joined_at");
  }
}

export class ChangeColumnTimestamptzDecreaseLimit extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "joined_at", "timestamptz");
    await this.changeColumn("users", "joined_at", "timestamptz", { limit: 3 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "joined_at");
  }
}

export class ChangeColumnTimeIncreasePrecision extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "opens_at", "time", { precision: 0 });
    await this.changeColumn("users", "opens_at", "time", { precision: 3 });
    await this.changeColumn("users", "opens_at", "time", { precision: 6 });
    await this.changeColumn("users", "opens_at", "time");
    await this.changeColumn("users", "opens_at", "time", { precision: 6 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "opens_at");
  }
}

export class ChangeColumnTimeDecreasePrecision extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "opens_at", "time");
    await this.changeColumn("users", "opens_at", "time", { precision: 3 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "opens_at");
  }
}

export class ChangeColumnIntervalIncreasePrecision extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "duration", "interval", { precision: 0 });
    await this.changeColumn("users", "duration", "interval", { precision: 3 });
    await this.changeColumn("users", "duration", "interval", { precision: 6 });
    await this.changeColumn("users", "duration", "interval");
    await this.changeColumn("users", "duration", "interval", { precision: 6 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "duration");
  }
}

export class ChangeColumnIntervalDecreasePrecision extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "duration", "interval");
    await this.changeColumn("users", "duration", "interval", { precision: 3 });
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "duration");
  }
}

export class ChangeColumnCidrToInet extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "ip", "cidr");
    await this.changeColumn("users", "ip", "inet");
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "ip");
  }
}

export class ChangeColumnInetToCidr extends TestMigration {
  async up(): Promise<void> {
    await this.addColumn("users", "ip", "inet");
    await this.changeColumn("users", "ip", "cidr");
  }

  async down(): Promise<void> {
    await this.removeColumn("users", "ip");
  }
}

export class ChangeColumnWithNotNull extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20, null: false });
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }
}

export class ChangeColumnMissingTable extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumn("missing", "properties", "string");
  }
}

export class ChangeColumnConstraint extends TestMigration {
  async change(): Promise<void> {
    await this.safetyAssured(async () => {
      await this.addCheckConstraint("users", "name IS NOT NULL");
      await this.addCheckConstraint("users", "name = lower(name)");
      await this.addCheckConstraint("users", "credit_score > 0");
    });
    await this.changeColumn("users", "name", "text");
  }
}

export class ChangeColumnOtherConstraints extends TestMigration {
  async change(): Promise<void> {
    await this.addColumn("users", "new_name", "string");
    await this.safetyAssured(async () => {
      await this.addCheckConstraint("users", "new_name IS NOT NULL");
      await this.addCheckConstraint("users", "credit_score > 0");
    });
    await this.reversible(async (direction) => {
      await direction.up(async () => {
        await this.changeColumn("users", "name", "text");
      });
      await direction.down(async () => {
        await this.changeColumn("users", "name", "string");
      });
    });
  }
}

export class ChangeColumnAlgorithmCopy extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumn("users", "country", "string", {
      limit: 21,
      algorithm: "copy",
    } as object);
  }
}

export class ChangeColumnAlgorithmInplace extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "country", "string", {
      limit: 21,
      algorithm: "inplace",
    } as object);
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }
}

export class ChangeColumnLockShared extends TestMigration {
  async change(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 21, lock: "shared" } as object);
  }
}

export class ChangeColumnLockNone extends TestMigration {
  async up(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 21, lock: "none" } as object);
  }

  async down(): Promise<void> {
    await this.changeColumn("users", "country", "string", { limit: 20 });
  }
}
