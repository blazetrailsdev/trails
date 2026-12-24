import { describe, it } from "vitest";
import { assertUnsafe, assertSafe, isSqlite } from "./test-helper.js";
import { Base } from "@blazetrails/activerecord";
import {
  ChangeColumnDefault,
  ChangeColumnDefaultHash,
  ChangeColumnDefaultNewColumn,
} from "./migrations/change-column-default.js";

describe.skipIf(isSqlite())("ChangeColumnDefaultTest", () => {
  it("partial inserts", async () => {
    await withPartialInserts(true, async () => {
      await assertUnsafe(ChangeColumnDefault);
    });
  });

  it("partial inserts hash", async () => {
    await withPartialInserts(true, async () => {
      await assertUnsafe(ChangeColumnDefaultHash);
    });
  });

  it("no partial inserts", async () => {
    await withPartialInserts(false, async () => {
      await assertSafe(ChangeColumnDefaultHash);
    });
  });

  it("new column", async () => {
    await assertSafe(ChangeColumnDefaultNewColumn);
  });

  it("default", async () => {
    await assertUnsafe(ChangeColumnDefault);
  });

  async function withPartialInserts(value: boolean, block: () => Promise<void>): Promise<void> {
    const previousValue = Base.partialInserts;
    try {
      Base.partialInserts = value;
      await block();
    } finally {
      Base.partialInserts = previousValue;
    }
  }
});
