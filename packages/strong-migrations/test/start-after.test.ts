import { describe, it } from "vitest";
import { migrate, assertUnsafe, assertSafe, withStartAfter, isSqlite } from "./test-helper.js";
import { AddReferenceNoIndex } from "./migrations/add-reference.js";
import { RevertAddReference } from "./migrations/misc.js";
import { Version } from "./migrations/start-after.js";

describe.skipIf(isSqlite())("StartAfterTest", () => {
  it("version safe", async () => {
    await withStartAfter(20260101000001, async () => {
      await assertSafe(Version);
    });
  });

  it("version unsafe", async () => {
    await withStartAfter(20260101000000, async () => {
      await assertUnsafe(Version);
    });
  });

  it("revert version safe", async () => {
    try {
      await migrate(AddReferenceNoIndex);
      await withStartAfter(20260101000001, async () => {
        await assertSafe(RevertAddReference, { version: 20260101000001 });
      });
    } finally {
      await migrate(AddReferenceNoIndex, { direction: "down" });
    }
  });

  it("revert version unsafe", async () => {
    await withStartAfter(20260101000000, async () => {
      await assertUnsafe(RevertAddReference, null, { version: 20260101000001 });
    });
  });
});
