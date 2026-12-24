import { describe, it } from "vitest";
import {
  migrate,
  assertUnsafe,
  assertSafe,
  StrongMigrations,
  isPostgresql,
  isSqlite,
} from "./test-helper.js";
import { AddColumnDefault } from "./migrations/add-column.js";
import { AddIndexConcurrently } from "./migrations/add-index.js";
import {
  CheckDown,
  CheckDownChange,
  CheckDownChangeSafe,
  CheckDownSafe,
  CheckDownSafetyAssured,
} from "./migrations/check-down.js";

describe.skipIf(isSqlite())("CheckDownTest", () => {
  it("basic", async () => {
    await migrate(CheckDown);
    await withCheckDown(async () => {
      await assertUnsafe(CheckDown, null, { direction: "down" });
    });
    await assertSafe(CheckDown, { direction: "down" });
  });

  it("safe", async () => {
    await migrate(CheckDownSafe);
    await withCheckDown(async () => {
      await assertSafe(CheckDownSafe, { direction: "down" });
    });
  });

  it.skipIf(!isPostgresql())("change", async () => {
    await migrate(CheckDownChange);
    await withCheckDown(async () => {
      await assertUnsafe(CheckDownChange, null, { direction: "down" });
    });
    await assertSafe(CheckDownChange, { direction: "down" });
  });

  it.skipIf(!isPostgresql())("change safe", async () => {
    await migrate(CheckDownChangeSafe);
    await withCheckDown(async () => {
      await assertSafe(CheckDownChangeSafe, { direction: "down" });
    });
  });

  it("safety assured", async () => {
    await migrate(CheckDownSafetyAssured);
    await withCheckDown(async () => {
      await assertUnsafe(CheckDownSafetyAssured, null, { direction: "down" });
    });
    await assertSafe(CheckDownSafetyAssured, { direction: "down" });
  });

  it("add column", async () => {
    await migrate(AddColumnDefault);
    await withCheckDown(async () => {
      await assertUnsafe(AddColumnDefault, null, { direction: "down" });
    });
    await assertSafe(AddColumnDefault, { direction: "down" });
  });

  it.skipIf(!isPostgresql())("add index", async () => {
    await migrate(AddIndexConcurrently);
    await withCheckDown(async () => {
      await assertSafe(AddIndexConcurrently, { direction: "down" });
    });
  });

  async function withCheckDown(block: () => Promise<void>): Promise<void> {
    try {
      StrongMigrations.checkDown = true;
      await block();
    } finally {
      StrongMigrations.checkDown = false;
    }
  }
});
