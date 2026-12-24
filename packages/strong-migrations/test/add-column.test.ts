import { arVersion, postgresqlVersion } from "./test-helper.js";
import { describe, it } from "vitest";
import {
  assertUnsafe,
  assertSafe,
  isPostgresql,
  isMysql,
  isMariadb,
  isLockOption,
  isAlgorithmOption,
  isSqlite,
} from "./test-helper.js";
import {
  AddColumnAlgorithmCopy,
  AddColumnAlgorithmInstant,
  AddColumnBigserial,
  AddColumnDefault,
  AddColumnDefaultCallable,
  AddColumnDefaultCallableNow,
  AddColumnDefaultCallableNowSafe,
  AddColumnDefaultNotNull,
  AddColumnDefaultNull,
  AddColumnDefaultSafe,
  AddColumnDefaultUUID,
  AddColumnDefaultUUIDSafe,
  AddColumnJson,
  AddColumnLockNone,
  AddColumnLockShared,
  AddColumnPrimaryKey,
  AddColumnSerial,
  AddColumnVirtual,
  AddColumnVirtualStored,
} from "./migrations/add-column.js";

describe.skipIf(isSqlite())("AddColumnTest", () => {
  it("default", async () => {
    await assertSafe(AddColumnDefault);
  });

  it.skipIf(!isPostgresql())("default null", async () => {
    await assertSafe(AddColumnDefaultNull);
  });

  it.skipIf(!isPostgresql())("default not null", async () => {
    await assertUnsafe(AddColumnDefaultNotNull, "Then add the NOT NULL constraint");
  });

  it("default safe", async () => {
    await assertSafe(AddColumnDefaultSafe);
  });

  it("default callable", async () => {
    if (isPostgresql()) {
      await assertUnsafe(AddColumnDefaultCallable, "is volatile");
    } else {
      await assertUnsafe(AddColumnDefaultCallableNow, "is an expression");
    }
  });

  it.skipIf(isPostgresql())("default callable safe", async () => {
    await assertSafe(AddColumnDefaultCallableNowSafe);
  });

  it.skipIf(!isPostgresql())("default uuid", async () => {
    await assertUnsafe(AddColumnDefaultUUID);
  });

  it.skipIf(!isPostgresql())("default uuid safe", async () => {
    await assertSafe(AddColumnDefaultUUIDSafe);
  });

  it.skipIf(!isPostgresql())("json", async () => {
    await assertUnsafe(AddColumnJson);
  });

  it.skipIf(isPostgresql() && (postgresqlVersion() < 18 || arVersion() < 8.1))(
    "virtual",
    async () => {
      await assertSafe(AddColumnVirtual);
    },
  );

  it("virtual stored", async () => {
    await assertUnsafe(AddColumnVirtualStored);
  });

  it("primary key", async () => {
    if (isMysql() || isMariadb()) {
      await assertUnsafe(AddColumnPrimaryKey, "statement-based replication");
    } else {
      await assertUnsafe(AddColumnPrimaryKey);
    }
  });

  it.skipIf(!isPostgresql())("serial", async () => {
    await assertUnsafe(AddColumnSerial);
  });

  it.skipIf(!isPostgresql())("bigserial", async () => {
    await assertUnsafe(AddColumnBigserial);
  });

  it.skipIf(!isAlgorithmOption())("algorithm copy", async () => {
    await assertUnsafe(AddColumnAlgorithmCopy);
  });

  it.skipIf(!isAlgorithmOption())("algorithm instant", async () => {
    await assertSafe(AddColumnAlgorithmInstant);
  });

  it.skipIf(!isLockOption())("lock shared", async () => {
    await assertUnsafe(AddColumnLockShared);
  });

  it.skipIf(!isLockOption())("lock none", async () => {
    await assertSafe(AddColumnLockNone);
  });
});
