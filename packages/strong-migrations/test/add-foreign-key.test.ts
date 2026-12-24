import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import {
  migrate,
  assertUnsafe,
  assertSafe,
  assertRaises,
  isPostgresql,
  isMysql,
  isMariadb,
  isEnforcedOption,
  postgresqlVersion,
  isSqlite,
} from "./test-helper.js";
import {
  AddForeignKey,
  AddForeignKeyEnforcedFalse,
  AddForeignKeyExtraArguments,
  AddForeignKeyNoChecks,
  AddForeignKeySafe,
} from "./migrations/add-foreign-key.js";

describe.skipIf(isSqlite())("AddForeignKeyTest", () => {
  it("basic", async () => {
    await assertUnsafe(AddForeignKey);
  });

  it.skipIf(!isPostgresql())("safe", async () => {
    await assertSafe(AddForeignKeySafe);
  });

  it("extra arguments", async () => {
    await assertUnsafe(AddForeignKeyExtraArguments);
  });

  it.skipIf(!isMysql() && !isMariadb())("add foreign key no checks", async () => {
    await assertSafe(AddForeignKeyNoChecks);
  });

  it("enforced false", async () => {
    if (isEnforcedOption()) {
      if (postgresqlVersion() >= 18) {
        await assertSafe(AddForeignKeyEnforcedFalse);
      } else {
        const error = await assertRaises(ArgumentError, async () => {
          await migrate(AddForeignKeyEnforcedFalse);
        });
        expect(error.message).toMatch(
          "NOT ENFORCED foreign key constraints require PostgreSQL 18.4+",
        );
      }
    } else {
      await assertUnsafe(AddForeignKeyEnforcedFalse);
    }
  });
});
