import { describe, expect, it } from "vitest";
import {
  TestSchema,
  migrationVersion,
  migrate,
  assertUnsafe,
  assertSafe,
  assertArgumentError,
  withAutoAnalyze,
  withOption,
  withLockTimeout,
  withLockedTable,
  assertAnalyzed,
  refuteAnalyzed,
  assertRaises,
  isPostgresql,
  isMysql,
  isMariadb,
  isLockOption,
  isSqlite,
} from "./test-helper.js";
import { LockWaitTimeout, StatementInvalid, VERSION } from "@blazetrails/activerecord";
import { PG } from "@blazetrails/pg";
import {
  AddIndex,
  AddIndexAlgorithmCopy,
  AddIndexAlgorithmInplace,
  AddIndexColumns,
  AddIndexColumnsUnique,
  AddIndexConcurrently,
  AddIndexConcurrentlyExpression,
  AddIndexConcurrentlyExtraArguments,
  AddIndexExtraArguments,
  AddIndexLockDefault,
  AddIndexLockExclusive,
  AddIndexLockNone,
  AddIndexLockShared,
  AddIndexNewTable,
  AddIndexPartitioned,
  AddIndexSafetyAssured,
  AddIndexSchema,
  AddIndexUp,
} from "./migrations/add-index.js";

describe.skipIf(isSqlite())("AddIndexTest", () => {
  it("non concurrently", async () => {
    if (isPostgresql()) {
      await assertUnsafe(
        AddIndex,
        `Adding an index non-concurrently blocks writes. Instead, use:

export class AddIndex extends Migration.get(${VERSION.MAJOR}.${VERSION.MINOR}) {
  static {
    this.disableDdlTransactionBang();
  }

  async change(): Promise<void> {
    await this.addIndex("users", "name", { algorithm: "concurrently" });
  }
}
`,
      );
    } else {
      await assertSafe(AddIndex);
    }
  });

  it.skipIf(!isPostgresql())("partitioned", async () => {
    await assertUnsafe(AddIndexPartitioned, "Add an index concurrently to each partition");
  });

  it("up", async () => {
    if (isPostgresql()) {
      await assertUnsafe(AddIndexUp);
    } else {
      await assertSafe(AddIndexUp);
    }
  });

  it("safety assured", async () => {
    await assertSafe(AddIndexSafetyAssured);
  });

  it("new table", async () => {
    await assertSafe(AddIndexNewTable);
  });

  it("schema", async () => {
    await assertSafe(AddIndexSchema);
  });

  it("versioned schema", async () => {
    await TestSchema.get(migrationVersion()).define({}, async (schema) => {
      await schema.addIndex("users", "name", { name: "boom2" });
      await schema.removeIndex("users", { name: "boom2" });
    });
  });

  it.skipIf(!isPostgresql())("concurrently", async () => {
    await assertSafe(AddIndexConcurrently);
  });

  it.skipIf(!isMysql() && !isMariadb())("algorithm copy", async () => {
    await assertUnsafe(AddIndexAlgorithmCopy);
  });

  it.skipIf(!isMysql() && !isMariadb())("algorithm inplace", async () => {
    await assertSafe(AddIndexAlgorithmInplace);
  });

  it.skipIf(!isLockOption())("lock shared", async () => {
    await assertUnsafe(AddIndexLockShared);
  });

  it.skipIf(!isLockOption())("lock exclusive", async () => {
    await assertUnsafe(AddIndexLockExclusive);
  });

  it.skipIf(!isLockOption())("lock none", async () => {
    await assertSafe(AddIndexLockNone);
  });

  it.skipIf(!isLockOption())("lock default", async () => {
    await assertSafe(AddIndexLockDefault);
  });

  it("columns", async () => {
    await assertUnsafe(AddIndexColumns, "more than three columns");
  });

  it.skipIf(!isPostgresql())("columns unique", async () => {
    await assertSafe(AddIndexColumnsUnique);
  });

  it("auto analyze", async () => {
    await withAutoAnalyze(async () => {
      await assertAnalyzed(AddIndexSafetyAssured);
    });
  });

  it("auto analyze false", async () => {
    await refuteAnalyzed(AddIndexSafetyAssured);
  });

  it("extra arguments", async () => {
    if (isPostgresql()) {
      await assertUnsafe(AddIndexExtraArguments);
    } else {
      await assertArgumentError(AddIndexExtraArguments);
    }
  });

  it("concurrently extra arguments", async () => {
    await assertArgumentError(AddIndexConcurrentlyExtraArguments);
  });

  it.skipIf(!isPostgresql())("remove invalid indexes", async () => {
    await withLockedTable("users", async () => {
      await withLockTimeout(0.1, async () => {
        await assertRaises(LockWaitTimeout, async () => {
          await migrate(AddIndexConcurrently);
        });
      });
    });

    await assertRaises(StatementInvalid, async () => {
      await migrate(AddIndexConcurrently);
    });

    await withOption("removeInvalidIndexes", true, async () => {
      await migrate(AddIndexConcurrently);

      const error = await assertRaises(StatementInvalid, async () => {
        await migrate(AddIndexConcurrently);
      });
      expect(error.cause).toBeInstanceOf(PG.DuplicateTable);
    });

    await migrate(AddIndexConcurrently, { direction: "down" });
  });

  it.skipIf(!isPostgresql())("remove invalid indexes expression", async () => {
    await withLockedTable("users", async () => {
      await withLockTimeout(0.1, async () => {
        await assertRaises(LockWaitTimeout, async () => {
          await migrate(AddIndexConcurrentlyExpression);
        });
      });
    });

    await assertRaises(StatementInvalid, async () => {
      await migrate(AddIndexConcurrentlyExpression);
    });

    await withOption("removeInvalidIndexes", true, async () => {
      await migrate(AddIndexConcurrentlyExpression);

      const error = await assertRaises(StatementInvalid, async () => {
        await migrate(AddIndexConcurrentlyExpression);
      });
      expect(error.cause).toBeInstanceOf(PG.DuplicateTable);
    });

    await migrate(AddIndexConcurrentlyExpression, { direction: "down" });
  });
});
