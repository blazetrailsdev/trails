import { describe, it } from "vitest";
import {
  assertUnsafe,
  assertSafe,
  assertArgumentError,
  withAutoAnalyze,
  withSafetyAssured,
  assertAnalyzed,
  refuteAnalyzed,
  isPostgresql,
  isMysql,
  isMariadb,
  isLockOption,
  isAlgorithmOption,
  isEnforcedOption,
  postgresqlVersion,
  isSqlite,
} from "./test-helper.js";
import {
  AddBelongsTo,
  AddReference,
  AddReferenceAlgorithmCopy,
  AddReferenceAlgorithmInstant,
  AddReferenceConcurrently,
  AddReferenceDefault,
  AddReferenceExtraArguments,
  AddReferenceForeignKey,
  AddReferenceForeignKeyEnforcedFalse,
  AddReferenceForeignKeyValidateFalse,
  AddReferenceIndexAlgorithmCopy,
  AddReferenceIndexAlgorithmInplace,
  AddReferenceIndexLockNone,
  AddReferenceIndexLockShared,
  AddReferenceLockNone,
  AddReferenceLockShared,
  AddReferenceNoIndex,
  AddReferencePolymorphic,
} from "./migrations/add-reference.js";

describe.skipIf(isSqlite())("AddReferenceTest", () => {
  it("basic", async () => {
    if (isPostgresql()) {
      await assertUnsafe(AddReference);
    } else {
      await assertSafe(AddReference);
    }
  });

  it("polymorphic", async () => {
    if (isPostgresql()) {
      await assertUnsafe(AddReferencePolymorphic);
    } else {
      await assertSafe(AddReferencePolymorphic);
    }
  });

  it("no index", async () => {
    await assertSafe(AddReferenceNoIndex);
  });

  it("default", async () => {
    if (isPostgresql()) {
      await assertUnsafe(AddReferenceDefault);
    } else {
      await assertSafe(AddReferenceDefault);
    }
  });

  it.skipIf(!isPostgresql())("concurrently", async () => {
    await assertSafe(AddReferenceConcurrently);
  });

  it("foreign key", async () => {
    if (isPostgresql()) {
      await assertUnsafe(AddReferenceForeignKey, "Then add the foreign key in separate migrations");
    } else {
      await assertUnsafe(
        AddReferenceForeignKey,
        "Then add the foreign key in a separate migration",
      );
    }
  });

  it.skipIf(!isPostgresql())("foreign key validate false", async () => {
    await assertSafe(AddReferenceForeignKeyValidateFalse);
  });

  it.skipIf(!isEnforcedOption() || postgresqlVersion() < 18)(
    "foreign key enforced false",
    async () => {
      await assertSafe(AddReferenceForeignKeyEnforcedFalse);
    },
  );

  it("add belongs to", async () => {
    if (isPostgresql()) {
      await assertUnsafe(AddBelongsTo);
    } else {
      await assertSafe(AddBelongsTo);
    }
  });

  it("auto analyze", async () => {
    await withAutoAnalyze(async () => {
      await assertAnalyzed(isPostgresql() ? AddReferenceConcurrently : AddReference);
    });
  });

  it("auto analyze false", async () => {
    await refuteAnalyzed(isPostgresql() ? AddReferenceConcurrently : AddReference);
  });

  it("auto analyze no index", async () => {
    await withAutoAnalyze(async () => {
      await refuteAnalyzed(AddReferenceNoIndex);
    });
  });

  it("auto analyze default", async () => {
    await withAutoAnalyze(async () => {
      await withSafetyAssured(async () => {
        await assertAnalyzed(AddReferenceDefault);
      });
    });
  });

  it("auto analyze add belongs to", async () => {
    await withAutoAnalyze(async () => {
      await withSafetyAssured(async () => {
        await assertAnalyzed(AddBelongsTo);
      });
    });
  });

  it("extra arguments", async () => {
    if (isPostgresql()) {
      await assertUnsafe(AddReferenceExtraArguments);
    } else {
      await assertArgumentError(AddReferenceExtraArguments);
    }
  });

  it.skipIf(!isAlgorithmOption())("algorithm copy", async () => {
    await assertUnsafe(AddReferenceAlgorithmCopy);
  });

  it.skipIf(!isAlgorithmOption())("algorithm instant", async () => {
    await assertSafe(AddReferenceAlgorithmInstant);
  });

  it.skipIf(!isLockOption())("lock shared", async () => {
    await assertUnsafe(AddReferenceLockShared);
  });

  it.skipIf(!isLockOption())("lock none", async () => {
    await assertSafe(AddReferenceLockNone);
  });

  it.skipIf(!isMysql() && !isMariadb())("index algorithm copy", async () => {
    await assertUnsafe(AddReferenceIndexAlgorithmCopy);
  });

  it.skipIf(!isMysql() && !isMariadb())("index algorithm inplace", async () => {
    await assertSafe(AddReferenceIndexAlgorithmInplace);
  });

  it.skipIf(!isLockOption())("index lock shared", async () => {
    await assertUnsafe(AddReferenceIndexLockShared);
  });

  it.skipIf(!isLockOption())("index lock none", async () => {
    await assertSafe(AddReferenceIndexLockNone);
  });
});
