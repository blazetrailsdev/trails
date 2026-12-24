import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  migrate,
  assertSafe,
  assertArgumentError,
  withAutoAnalyze,
  withStartAfter,
  withOption,
  withLockTimeout,
  withLockedTable,
  assertAnalyzed,
  User,
  StrongMigrations,
  assertRaises,
  isPostgresql,
  isSqlite,
} from "./test-helper.js";
import { Base, LockWaitTimeout, StatementInvalid } from "@blazetrails/activerecord";
import { PG } from "@blazetrails/pg";
import {
  AddCheckConstraint,
  AddCheckConstraintExtraArguments,
} from "./migrations/add-check-constraint.js";
import {
  AddForeignKey,
  AddForeignKeyColumn,
  AddForeignKeyExtraArguments,
  AddForeignKeyName,
} from "./migrations/add-foreign-key.js";
import {
  AddIndex,
  AddIndexExtraArguments,
  AddIndexName,
  AddIndexUnique,
  AddIndexes,
} from "./migrations/add-index.js";
import {
  AddReference,
  AddReferenceExtraArguments,
  AddReferenceForeignKey,
  AddReferenceForeignKeyOnDelete,
  AddReferenceForeignKeyToTable,
  AddReferenceForeignKeyValidateFalseIndex,
} from "./migrations/add-reference.js";
import {
  ChangeColumnNull,
  ChangeColumnNullDefault,
  ChangeColumnNullDefaultCallable,
  ChangeColumnNullDefaultUUID,
  ChangeColumnNullLongName,
} from "./migrations/change-column-null.js";
import {
  RemoveIndex,
  RemoveIndexColumn,
  RemoveIndexExtraArguments,
  RemoveIndexName,
  RemoveIndexOptions,
} from "./migrations/remove-index.js";

describe.skipIf(isSqlite())("SafeByDefaultTest", () => {
  beforeEach(() => {
    StrongMigrations.safeByDefault = true;
  });

  afterEach(() => {
    StrongMigrations.safeByDefault = false;
  });

  it("add index", async () => {
    await assertSafe(AddIndexes);
  });

  it.skipIf(!isPostgresql())("add index invalid", async () => {
    await withLockedTable("users", async () => {
      await withLockTimeout(0.1, async () => {
        await assertRaises(LockWaitTimeout, async () => {
          await migrate(AddIndexes);
        });
      });
    });

    const error = await assertRaises(StatementInvalid, async () => {
      await migrate(AddIndexes);
    });
    expect(error.cause).toBeInstanceOf(PG.DuplicateTable);

    await withOption("removeInvalidIndexes", true, async () => {
      let error = await assertRaises(StatementInvalid, async () => {
        await migrate(AddIndexUnique);
      });
      expect(error.cause).toBeInstanceOf(PG.DuplicateTable);

      await migrate(AddIndexes);

      error = await assertRaises(StatementInvalid, async () => {
        await migrate(AddIndexes);
      });
      expect(error.cause).toBeInstanceOf(PG.DuplicateTable);
    });

    await migrate(AddIndexes, { direction: "down" });
  });

  it("add index auto analyze", async () => {
    await withAutoAnalyze(async () => {
      await assertAnalyzed(AddIndexes);
    });
  });

  it("add index extra arguments", async () => {
    await assertArgumentError(AddIndexExtraArguments);
  });

  it("remove index", async () => {
    try {
      await migrate(AddIndex);
      await assertSafe(RemoveIndex);
      await assertSafe(RemoveIndexColumn);
    } finally {
      await migrate(AddIndex, { direction: "down" });
    }
  });

  it("remove index name", async () => {
    await migrate(AddIndexName);
    await migrate(RemoveIndexName);
  });

  it("remove index options", async () => {
    await migrate(RemoveIndexOptions);
  });

  it("remove index extra arguments", async () => {
    await assertArgumentError(RemoveIndexExtraArguments);
  });

  it("add reference", async () => {
    await assertSafe(AddReference);
  });

  it.skipIf(!isPostgresql())("add reference foreign key", async () => {
    await assertSafe(AddReferenceForeignKey);
  });

  it.skipIf(!isPostgresql())("add reference foreign key validate false", async () => {
    await assertSafe(AddReferenceForeignKeyValidateFalseIndex);
  });

  it.skipIf(!isPostgresql())("add reference foreign key to table", async () => {
    await assertSafe(AddReferenceForeignKeyToTable);
  });

  it.skipIf(!isPostgresql())("add reference foreign key on delete", async () => {
    await assertSafe(AddReferenceForeignKeyOnDelete);
  });

  it("add reference auto analyze", async () => {
    await withAutoAnalyze(async () => {
      await assertAnalyzed(AddReference);
    });
  });

  it("add reference extra arguments", async () => {
    await assertArgumentError(AddReferenceExtraArguments);
  });

  it.skipIf(!isPostgresql())("add foreign key", async () => {
    await assertSafe(AddForeignKey);
  });

  it.skipIf(!isPostgresql())("add foreign key extra arguments", async () => {
    await assertArgumentError(AddForeignKeyExtraArguments);
  });

  it.skipIf(!isPostgresql())("add foreign key name", async () => {
    await migrate(AddForeignKeyName);
    const foreignKeys = await usersForeignKeys();
    expect(foreignKeys.length).toBe(2);
    if (isPostgresql()) {
      expect(foreignKeys.every((fk) => fk.options.validate)).toBeTruthy();
    }

    await migrate(AddForeignKeyName, { direction: "down" });
    expect((await usersForeignKeys()).length).toBe(0);
  });

  it.skipIf(!isPostgresql())("add foreign key column", async () => {
    await migrate(AddForeignKeyColumn);
    const foreignKeys = await usersForeignKeys();
    expect(foreignKeys.length).toBe(2);
    if (isPostgresql()) {
      expect(foreignKeys.every((fk) => fk.options.validate)).toBeTruthy();
    }

    await migrate(AddForeignKeyColumn, { direction: "down" });
    expect((await usersForeignKeys()).length).toBe(0);
  });

  it.skipIf(!isPostgresql())("add foreign key invalid", async () => {
    try {
      const user = await User.createBang({ order_id: 1 });

      const error = await assertRaises(StatementInvalid, async () => {
        await migrate(AddForeignKey);
      });
      expect(error.cause).toBeInstanceOf(PG.ForeignKeyViolation);

      await user.updateBang({ order_id: null });

      await migrate(AddForeignKey);

      await assertRaises(StatementInvalid, async () => {
        await migrate(AddForeignKey);
      });

      await migrate(AddForeignKey, { direction: "down" });
    } finally {
      await User.deleteAll();
    }
  });

  it.skipIf(!isPostgresql())("add check constraint", async () => {
    await assertSafe(AddCheckConstraint);
  });

  it.skipIf(!isPostgresql())("add check constraint extra arguments", async () => {
    await assertArgumentError(AddCheckConstraintExtraArguments);
  });

  it.skipIf(!isPostgresql())("add check constraint invalid", async () => {
    try {
      const user = await User.createBang({ credit_score: -1 });

      const error = await assertRaises(StatementInvalid, async () => {
        await migrate(AddCheckConstraint);
      });
      expect(error.cause).toBeInstanceOf(PG.CheckViolation);

      await user.updateBang({ credit_score: 1 });

      await migrate(AddCheckConstraint);

      await assertRaises(StatementInvalid, async () => {
        await migrate(AddCheckConstraint);
      });

      await migrate(AddCheckConstraint, { direction: "down" });
    } finally {
      await User.deleteAll();
    }
  });

  it.skipIf(!isPostgresql())("change column null", async () => {
    await assertSafe(ChangeColumnNull);
  });

  it.skipIf(!isPostgresql())("change column null default", async () => {
    try {
      await User.createBang({ name: "Existing" });
      await User.insertAllBang(Array.from({ length: 10000 }, () => ({ city: "Test" })));

      await assertSafe(ChangeColumnNullDefault);

      expect((await User.first())!.name).toBe("Existing");
      expect((await User.last())!.name).toBe("Andy");
    } finally {
      await User.deleteAll();
    }
  });

  it.skipIf(!isPostgresql())("change column null default callable", async () => {
    try {
      await User.createBang();
      await assertSafe(ChangeColumnNullDefaultCallable);
      expect((await User.last())!.deletedAt).not.toBeNull();
    } finally {
      await User.deleteAll();
    }
  });

  it.skipIf(!isPostgresql())("change column null default uuid", async () => {
    try {
      await User.createBang();
      await assertSafe(ChangeColumnNullDefaultUUID);
    } finally {
      await User.deleteAll();
    }
  });

  it.skipIf(!isPostgresql())("change column null default version safe", async () => {
    await withStartAfter(20260101000001, async () => {
      await assertSafe(ChangeColumnNullDefault);
    });
  });

  it.skipIf(!isPostgresql())("change column null invalid", async () => {
    try {
      const user = await User.createBang();

      const error = await assertRaises(StatementInvalid, async () => {
        await migrate(ChangeColumnNull);
      });
      expect(error.cause).toBeInstanceOf(PG.CheckViolation);

      await user.updateBang({ name: "Test" });

      await assertSafe(ChangeColumnNull);
    } finally {
      await User.deleteAll();
    }
  });

  it.skipIf(!isPostgresql())("change column null long name", async () => {
    await assertSafe(ChangeColumnNullLongName);
  });

  async function usersForeignKeys() {
    return await (await Base.leaseConnection()).foreignKeys("users");
  }
});
