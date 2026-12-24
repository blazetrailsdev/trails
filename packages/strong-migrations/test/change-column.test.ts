import { describe, it } from "vitest";
import {
  execute,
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
  ChangeColumn,
  ChangeColumnAlgorithmCopy,
  ChangeColumnAlgorithmInplace,
  ChangeColumnCidrToInet,
  ChangeColumnCitextToText,
  ChangeColumnCitextToTextIndexed,
  ChangeColumnCitextToVarcharLimit,
  ChangeColumnCitextToVarcharNoLimit,
  ChangeColumnCitextToVarcharNoLimitIndexed,
  ChangeColumnConstraint,
  ChangeColumnDatetimeDecreasePrecision,
  ChangeColumnDatetimeIncreasePrecision,
  ChangeColumnDecimalChangeScale,
  ChangeColumnDecimalDecreasePrecision,
  ChangeColumnDecimalIncreasePrecision,
  ChangeColumnInetToCidr,
  ChangeColumnIntervalDecreasePrecision,
  ChangeColumnIntervalIncreasePrecision,
  ChangeColumnLockNone,
  ChangeColumnLockShared,
  ChangeColumnMissingTable,
  ChangeColumnOtherConstraints,
  ChangeColumnTextToCitext,
  ChangeColumnTextToCitextIndexed,
  ChangeColumnTextToCitextIndexedExpression,
  ChangeColumnTextToVarcharLimit,
  ChangeColumnTextToVarcharNoLimit,
  ChangeColumnTimeDecreasePrecision,
  ChangeColumnTimeIncreasePrecision,
  ChangeColumnTimestampDecreaseLimit,
  ChangeColumnTimestampIncreaseLimit,
  ChangeColumnTimestamps,
  ChangeColumnTimestamptzDecreaseLimit,
  ChangeColumnTimestamptzIncreaseLimit,
  ChangeColumnVarcharAddLimit,
  ChangeColumnVarcharDecreaseLimit,
  ChangeColumnVarcharIncreaseLimit,
  ChangeColumnVarcharIncreaseLimit256,
  ChangeColumnVarcharIncreaseLimit64,
  ChangeColumnVarcharRemoveLimit,
  ChangeColumnVarcharToCitext,
  ChangeColumnVarcharToText,
  ChangeColumnWithNotNull,
} from "./migrations/change-column.js";

describe.skipIf(isSqlite())("ChangeColumnTest", () => {
  it("unsafe", async () => {
    await assertUnsafe(ChangeColumn);
  });

  it.skipIf(!isPostgresql())("varchar to text", async () => {
    await assertSafe(ChangeColumnVarcharToText);
  });

  it.skipIf(!isPostgresql())("varchar to citext", async () => {
    await assertSafe(ChangeColumnVarcharToCitext);
  });

  it("varchar increase limit", async () => {
    await assertSafe(ChangeColumnVarcharIncreaseLimit);
  });

  it("varchar increase limit over 64", async () => {
    if (isPostgresql()) {
      await assertSafe(ChangeColumnVarcharIncreaseLimit64);
    } else if (isMysql() || isMariadb()) {
      await assertUnsafe(ChangeColumnVarcharIncreaseLimit64);
    }
  });

  it("varchar increase limit over 256", async () => {
    if (isPostgresql()) {
      await assertSafe(ChangeColumnVarcharIncreaseLimit256);
    } else if (isMysql() || isMariadb()) {
      await assertUnsafe(ChangeColumnVarcharIncreaseLimit256);
    }
  });

  it("varchar decrease limit", async () => {
    await assertUnsafe(ChangeColumnVarcharDecreaseLimit);
  });

  it.skipIf(!isPostgresql())("varchar remove limit", async () => {
    await assertSafe(ChangeColumnVarcharRemoveLimit);
  });

  it.skipIf(!isPostgresql())("text to varchar limit", async () => {
    await assertUnsafe(ChangeColumnTextToVarcharLimit);
  });

  it.skipIf(!isPostgresql())("text to varchar no limit", async () => {
    await assertSafe(ChangeColumnTextToVarcharNoLimit);
  });

  it.skipIf(!isPostgresql())("varchar add limit", async () => {
    await assertUnsafe(ChangeColumnVarcharAddLimit);
  });

  it.skipIf(!isPostgresql())("text to citext", async () => {
    await assertSafe(ChangeColumnTextToCitext);
  });

  it.skipIf(!isPostgresql())("text to citext indexed", async () => {
    await assertUnsafe(ChangeColumnTextToCitextIndexed);
  });

  it.skipIf(!isPostgresql())("text to citext indexed expression", async () => {
    await assertUnsafe(ChangeColumnTextToCitextIndexedExpression);
  });

  it.skipIf(!isPostgresql())("citext to text", async () => {
    await assertSafe(ChangeColumnCitextToText);
  });

  it.skipIf(!isPostgresql())("citext to text indexed", async () => {
    await assertUnsafe(ChangeColumnCitextToTextIndexed);
  });

  it.skipIf(!isPostgresql())("citext to varchar limit", async () => {
    await assertUnsafe(ChangeColumnCitextToVarcharLimit);
  });

  it.skipIf(!isPostgresql())("citext to varchar no limit", async () => {
    await assertSafe(ChangeColumnCitextToVarcharNoLimit);
  });

  it.skipIf(!isPostgresql())("citext to varchar no limit indexed", async () => {
    await assertUnsafe(ChangeColumnCitextToVarcharNoLimitIndexed);
  });

  it.skipIf(!isPostgresql())("decimal decrease precision", async () => {
    await assertUnsafe(ChangeColumnDecimalDecreasePrecision);
  });

  it.skipIf(!isPostgresql())("decimal change scale", async () => {
    await assertUnsafe(ChangeColumnDecimalChangeScale);
  });

  it.skipIf(!isPostgresql())("decimal increase precision", async () => {
    await assertSafe(ChangeColumnDecimalIncreasePrecision);
  });

  it.skipIf(!isPostgresql())("decimal unconstrained", async () => {
    await assertSafe(ChangeColumnDecimalIncreasePrecision);
  });

  it.skipIf(!isPostgresql())("timestamps", async () => {
    await assertSafe(ChangeColumnTimestamps);
  });

  it.skipIf(!isPostgresql())("timestamps non utc", async () => {
    await withTimeZone(async () => {
      await assertUnsafe(ChangeColumnTimestamps);
    });
  });

  it.skipIf(!isPostgresql())("datetime increase precision", async () => {
    await assertSafe(ChangeColumnDatetimeIncreasePrecision);
  });

  it.skipIf(!isPostgresql())("datetime decrease precision", async () => {
    await assertUnsafe(ChangeColumnDatetimeDecreasePrecision);
  });

  it.skipIf(!isPostgresql())("timestamp increase limit", async () => {
    await assertSafe(ChangeColumnTimestampIncreaseLimit);
  });

  it.skipIf(!isPostgresql())("timestamp decrease limit", async () => {
    await assertUnsafe(ChangeColumnTimestampDecreaseLimit);
  });

  it.skipIf(!isPostgresql())("timestamptz increase limit", async () => {
    await assertSafe(ChangeColumnTimestamptzIncreaseLimit);
  });

  it.skipIf(!isPostgresql())("timestamptz decrease limit", async () => {
    await assertUnsafe(ChangeColumnTimestamptzDecreaseLimit);
  });

  it.skipIf(!isPostgresql())("time increase precision", async () => {
    await assertSafe(ChangeColumnTimeIncreasePrecision);
  });

  it.skipIf(!isPostgresql())("time decrease precision", async () => {
    await assertUnsafe(ChangeColumnTimeDecreasePrecision);
  });

  it.skipIf(!isPostgresql())("interval increase precision", async () => {
    await assertSafe(ChangeColumnIntervalIncreasePrecision);
  });

  it.skipIf(!isPostgresql())("interval decrease precision", async () => {
    await assertUnsafe(ChangeColumnIntervalDecreasePrecision);
  });

  it.skipIf(!isPostgresql())("cidr to inet", async () => {
    await assertSafe(ChangeColumnCidrToInet);
  });

  it.skipIf(!isPostgresql())("inet to cidr", async () => {
    await assertUnsafe(ChangeColumnInetToCidr);
  });

  it.skipIf(!isPostgresql())("constraint", async () => {
    await assertUnsafe(ChangeColumnConstraint);
  });

  it.skipIf(!isPostgresql())("other constraints", async () => {
    await assertSafe(ChangeColumnOtherConstraints);
  });

  it("with not null", async () => {
    await assertUnsafe(ChangeColumnWithNotNull);
  });

  it("missing table", async () => {
    await assertUnsafe(ChangeColumnMissingTable);
  });

  it.skipIf(!isAlgorithmOption())("algorithm copy", async () => {
    await assertUnsafe(ChangeColumnAlgorithmCopy);
  });

  it.skipIf(!isAlgorithmOption())("algorithm inplace", async () => {
    await assertSafe(ChangeColumnAlgorithmInplace);
  });

  it.skipIf(!isLockOption())("lock shared", async () => {
    await assertUnsafe(ChangeColumnLockShared);
  });

  it.skipIf(!isLockOption())("lock none", async () => {
    await assertSafe(ChangeColumnLockNone);
  });

  async function withTimeZone(block: () => Promise<void>): Promise<void> {
    try {
      await execute("SET timezone = 'America/Los_Angeles'");
      await block();
    } finally {
      await execute("SET timezone = 'UTC'");
    }
  }
});
