import { describe, it } from "vitest";
import { assertUnsafe, assertSafe, isPostgresql, isSqlite } from "./test-helper.js";
import {
  ValidateCheckConstraintNoTransaction,
  ValidateCheckConstraintSameTransaction,
} from "./migrations/validate-check-constraint.js";

describe.skipIf(isSqlite())("ValidateCheckConstraintTest", () => {
  it("same transaction", async () => {
    await assertUnsafe(ValidateCheckConstraintSameTransaction);
  });

  it("no transaction", async () => {
    if (isPostgresql()) {
      await assertSafe(ValidateCheckConstraintNoTransaction);
    } else {
      await assertUnsafe(ValidateCheckConstraintNoTransaction);
    }
  });
});
