import { describe, it } from "vitest";
import { assertUnsafe, isEnforcedOption, postgresqlVersion, isSqlite } from "./test-helper.js";
import { ChangeCheckConstraintEnforced } from "./migrations/change-check-constraint.js";

describe.skipIf(isSqlite())("ChangeCheckConstraintTest", () => {
  it.skipIf(!isEnforcedOption() || postgresqlVersion() < 19)("enforced", async () => {
    await assertUnsafe(ChangeCheckConstraintEnforced);
  });
});
