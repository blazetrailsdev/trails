import { describe, it } from "vitest";
import {
  assertUnsafe,
  assertSafe,
  withOption,
  isPostgresql,
  isMysql,
  isMariadb,
  isSqlite,
} from "./test-helper.js";
import {
  ChangeColumnNull,
  ChangeColumnNullConstraint,
  ChangeColumnNullConstraintDefault,
  ChangeColumnNullConstraintMethods,
  ChangeColumnNullConstraintUnvalidated,
  ChangeColumnNullDefault,
  ChangeColumnNullQuoted,
} from "./migrations/change-column-null.js";

describe.skipIf(isSqlite())("ChangeColumnNullTest", () => {
  it("basic", async () => {
    if (isPostgresql()) {
      await assertUnsafe(ChangeColumnNull);
    } else {
      await assertSafe(ChangeColumnNull);
    }
  });

  it.skipIf(!isPostgresql())("constraint", async () => {
    await assertSafe(ChangeColumnNullConstraint);
  });

  it.skipIf(!isPostgresql())("constraint unvalidated", async () => {
    await assertUnsafe(ChangeColumnNullConstraintUnvalidated);
  });

  it.skipIf(!isPostgresql())("constraint default", async () => {
    await assertUnsafe(ChangeColumnNullConstraintDefault);
  });

  it("default", async () => {
    await assertUnsafe(ChangeColumnNullDefault);
  });

  it.skipIf(!isPostgresql())("constraint methods", async () => {
    await assertSafe(ChangeColumnNullConstraintMethods);
  });

  it.skipIf(!isPostgresql())("quoted", async () => {
    await assertSafe(ChangeColumnNullQuoted);
  });

  it.skipIf(!isMysql() && !isMariadb())("mysql non strict mode", async () => {
    await withoutStrictMode(async () => {
      await assertUnsafe(ChangeColumnNull);
    });
  });

  async function withoutStrictMode(block: () => Promise<void>): Promise<void> {
    await withOption("targetSqlMode", "", block);
  }
});
