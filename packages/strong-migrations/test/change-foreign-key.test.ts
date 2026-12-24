import { describe, it } from "vitest";
import { assertUnsafe, isEnforcedOption, postgresqlVersion, isSqlite } from "./test-helper.js";
import { ChangeForeignKeyEnforced } from "./migrations/change-foreign-key.js";

describe.skipIf(isSqlite())("ChangeForeignKeyTest", () => {
  it.skipIf(!isEnforcedOption() || postgresqlVersion() < 19)("enforced", async () => {
    await assertUnsafe(ChangeForeignKeyEnforced);
  });
});
