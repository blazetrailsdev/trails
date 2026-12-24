import { describe, it } from "vitest";
import { assertUnsafe, assertSafe, isPostgresql } from "./test-helper.js";
import {
  AddUniqueConstraint,
  AddUniqueConstraintNewTable,
  AddUniqueConstraintUsingIndex,
} from "./migrations/add-unique-constraint.js";

describe.skipIf(!isPostgresql())("AddUniqueConstraintTest", () => {
  it("basic", async () => {
    await assertUnsafe(AddUniqueConstraint);
  });

  it("using index", async () => {
    await assertSafe(AddUniqueConstraintUsingIndex);
  });

  it("new table", async () => {
    await assertSafe(AddUniqueConstraintNewTable);
  });
});
