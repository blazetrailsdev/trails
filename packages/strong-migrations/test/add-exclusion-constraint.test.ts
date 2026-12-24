import { describe, it } from "vitest";
import { assertUnsafe, assertSafe, isPostgresql } from "./test-helper.js";
import {
  AddExclusionConstraint,
  AddExclusionConstraintNewTable,
} from "./migrations/add-exclusion-constraint.js";

describe.skipIf(!isPostgresql())("AddExclusionConstraintTest", () => {
  it("basic", async () => {
    await assertUnsafe(AddExclusionConstraint);
  });

  it("new table", async () => {
    await assertSafe(AddExclusionConstraintNewTable);
  });
});
