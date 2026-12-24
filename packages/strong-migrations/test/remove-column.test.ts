import { describe, it } from "vitest";
import { assertUnsafe, isSqlite } from "./test-helper.js";
import {
  RemoveBelongsTo,
  RemoveColumn,
  RemoveColumns,
  RemoveColumnsType,
  RemoveReference,
  RemoveReferencePolymorphic,
  RemoveTimestamps,
} from "./migrations/remove-column.js";

describe.skipIf(isSqlite())("RemoveColumnTest", () => {
  it("remove column", async () => {
    await assertUnsafe(RemoveColumn);
  });

  it("remove columns", async () => {
    await assertUnsafe(RemoveColumns);
  });

  it("remove columns type", async () => {
    await assertUnsafe(
      RemoveColumnsType,
      'this.ignoredColumns = [...this.ignoredColumns, "name", "other"]',
    );
  });

  it("remove timestamps", async () => {
    await assertUnsafe(RemoveTimestamps);
  });

  it("remove reference", async () => {
    await assertUnsafe(RemoveReference);
  });

  it("remove reference polymorphic", async () => {
    await assertUnsafe(RemoveReferencePolymorphic);
  });

  it("remove belongs to", async () => {
    await assertUnsafe(RemoveBelongsTo);
  });
});
