import { describe, it } from "vitest";
import { assertUnsafe, assertSafe, isPostgresql, isSqlite } from "./test-helper.js";
import {
  ValidateForeignKeyNoTransaction,
  ValidateForeignKeySameTransaction,
} from "./migrations/validate-foreign-key.js";

describe.skipIf(isSqlite())("ValidateForeignKeyTest", () => {
  it.skipIf(!isPostgresql())("same transaction", async () => {
    await assertUnsafe(ValidateForeignKeySameTransaction);
  });

  it.skipIf(!isPostgresql())("no transaction", async () => {
    await assertSafe(ValidateForeignKeyNoTransaction);
  });
});
