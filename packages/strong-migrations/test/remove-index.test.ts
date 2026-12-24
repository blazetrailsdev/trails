import { describe, it } from "vitest";
import {
  migrate,
  assertUnsafe,
  assertArgumentError,
  withSafetyAssured,
  StrongMigrations,
  isPostgresql,
  isMysql,
  isMariadb,
  isLockOption,
  arVersion,
  isSqlite,
} from "./test-helper.js";
import { AddIndex, AddIndexConcurrently, AddIndexPartitioned } from "./migrations/add-index.js";
import {
  RemoveIndex,
  RemoveIndexAlgorithmCopy,
  RemoveIndexAlgorithmInplace,
  RemoveIndexColumn,
  RemoveIndexConcurrently,
  RemoveIndexExtraArguments,
  RemoveIndexLockNone,
  RemoveIndexLockShared,
  RemoveIndexName,
  RemoveIndexPartitioned,
} from "./migrations/remove-index.js";

describe.skipIf(isSqlite())("RemoveIndexTest", () => {
  it.skipIf(!isPostgresql())("concurrently", async () => {
    await migrate(AddIndexConcurrently);

    await withCheckEnabled("removeIndex", async () => {
      await assertUnsafe(
        RemoveIndex,
        'this.removeIndex("users", "name", { algorithm: "concurrently" })',
      );
      await assertUnsafe(
        RemoveIndexExtraArguments,
        'this.removeIndex("users", "name", { algorithm: "concurrently" })',
      );
      await assertUnsafe(RemoveIndexColumn);
      await assertUnsafe(RemoveIndexName);
      await migrate(RemoveIndexConcurrently);
    });
  });

  it.skipIf(!isPostgresql())("partitioned", async () => {
    await withSafetyAssured(async () => {
      await migrate(AddIndexPartitioned);
    });

    await withCheckEnabled("removeIndex", async () => {
      await migrate(RemoveIndexPartitioned);
    });
  });

  it.skipIf(!isMysql() && !isMariadb())("algorithm copy", async () => {
    await migrate(AddIndex);
    if (arVersion() >= 8.2) {
      await assertUnsafe(RemoveIndexAlgorithmCopy);
      await migrate(RemoveIndex);
    } else {
      await migrate(RemoveIndexAlgorithmCopy);
    }
  });

  it.skipIf(!isMysql() && !isMariadb())("algorithm inplace", async () => {
    await migrate(AddIndex);
    await migrate(RemoveIndexAlgorithmInplace);
  });

  it.skipIf(!isLockOption())("lock shared", async () => {
    await migrate(AddIndex);
    await assertUnsafe(RemoveIndexLockShared);
    await migrate(RemoveIndex);
  });

  it.skipIf(!isLockOption())("lock none", async () => {
    await migrate(AddIndex);
    await migrate(RemoveIndexLockNone);
  });

  it("extra arguments", async () => {
    await assertArgumentError(RemoveIndexExtraArguments);
  });

  async function withCheckEnabled(key: string, block: () => Promise<void>): Promise<void> {
    if (StrongMigrations.isCheckEnabled(key)) {
      await block();
    } else {
      try {
        StrongMigrations.enableCheck(key);
        await block();
      } finally {
        StrongMigrations.disableCheck(key);
      }
    }
  }
});
