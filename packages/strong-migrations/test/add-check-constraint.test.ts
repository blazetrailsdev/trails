import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import {
  migrate,
  assertUnsafe,
  assertSafe,
  assertRaises,
  isPostgresql,
  isEnforcedOption,
  postgresqlVersion,
  isSqlite,
} from "./test-helper.js";
import {
  AddCheckConstraint,
  AddCheckConstraintEnforcedFalse,
  AddCheckConstraintExtraArguments,
  AddCheckConstraintName,
  AddCheckConstraintNewTable,
  AddCheckConstraintSafe,
} from "./migrations/add-check-constraint.js";

describe.skipIf(isSqlite())("AddCheckConstraintTest", () => {
  it("basic", async () => {
    await assertUnsafe(AddCheckConstraint);
  });

  it("safe", async () => {
    if (isPostgresql()) {
      await assertSafe(AddCheckConstraintSafe);
    } else {
      await assertUnsafe(AddCheckConstraintSafe);
    }
  });

  it("enforced false", async () => {
    if (isEnforcedOption()) {
      if (postgresqlVersion() >= 18) {
        await assertSafe(AddCheckConstraintEnforcedFalse);
      } else {
        const error = await assertRaises(ArgumentError, async () => {
          await migrate(AddCheckConstraintEnforcedFalse);
        });
        expect(error.message).toMatch("NOT ENFORCED check constraints require PostgreSQL 18+");
      }
    } else {
      await assertUnsafe(AddCheckConstraintEnforcedFalse);
    }
  });

  it("new table", async () => {
    await assertSafe(AddCheckConstraintNewTable);
  });

  it("name", async () => {
    await assertUnsafe(AddCheckConstraintName);
  });

  it("extra arguments", async () => {
    await assertUnsafe(AddCheckConstraintExtraArguments);
  });
});
