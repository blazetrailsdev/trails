import { describe, expect, it } from "vitest";
import {
  schemaMigration,
  migrate,
  assertUnsafe,
  assertSafe,
  withSafetyAssured,
  withTargetVersion,
  outsideDeveloperEnv,
  StrongMigrations,
  assertRaises,
  isPostgresql,
  isSqlite,
} from "./test-helper.js";
import { Base } from "@blazetrails/activerecord";
import { AddReferenceNoIndex } from "./migrations/add-reference.js";
import {
  CreateJoinTable,
  CreateJoinTableForce,
  CreateTableForce,
  Custom,
  ExecuteArbitrarySQL,
  RenameColumn,
  RenameEnumValue,
  RenameSchema,
  RenameTable,
  RevertAddReference,
  RevertAddReferenceSafetyAssured,
  RevertCreateTableForce,
  RevertCreateTableForceInline,
} from "./migrations/misc.js";

describe.skipIf(isSqlite())("MiscTest", () => {
  it("execute arbitrary sql", async () => {
    await assertUnsafe(ExecuteArbitrarySQL);
  });

  it("rename column", async () => {
    await assertUnsafe(RenameColumn);
  });

  it("rename table", async () => {
    await assertUnsafe(RenameTable);
  });

  it("rename schema", async () => {
    await assertUnsafe(RenameSchema);
  });

  it.skipIf(!isPostgresql())("rename enum value", async () => {
    await assertUnsafe(RenameEnumValue);
  });

  it("create table force", async () => {
    await assertUnsafe(CreateTableForce);
  });

  it("create join table", async () => {
    await assertSafe(CreateJoinTable);
  });

  it("create join table force", async () => {
    await assertUnsafe(CreateJoinTableForce);
  });

  it("revert", async () => {
    await migrate(AddReferenceNoIndex);
    await assertUnsafe(RevertAddReference);
    await migrate(RevertAddReferenceSafetyAssured);
  });

  it("revert safe", async () => {
    await withSafetyAssured(async () => {
      await migrate(CreateTableForce);
    });
    await migrate(RevertCreateTableForce);
  });

  it("revert down", async () => {
    await assertUnsafe(RevertCreateTableForce, null, { direction: "down" });
  });

  it("revert inline", async () => {
    await migrate(AddReferenceNoIndex);
    await assertUnsafe(RevertAddReference);
    await migrate(RevertAddReferenceSafetyAssured);
  });

  it("revert inline safe", async () => {
    await withSafetyAssured(async () => {
      await migrate(CreateTableForce);
    });
    await migrate(RevertCreateTableForceInline);
  });

  it("custom", async () => {
    await assertUnsafe(Custom, "Cannot add forbidden column");
  });

  it("unsupported version", async () => {
    const error = await assertRaises(StrongMigrations.UnsupportedVersion, async () => {
      await withTargetVersion(1, async () => {
        await migrate(ExecuteArbitrarySQL);
      });
    });
    expect(error.message).toMatch("version (1) not supported");
  });

  it("target version outside developer env", async () => {
    await outsideDeveloperEnv(async () => {
      await withTargetVersion(1, async () => {
        await assertUnsafe(ExecuteArbitrarySQL);
      });
    });
  });

  it("unsupported adapter", async () => {
    const previousDbConfig = Base.connectionDbConfig();
    try {
      await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
      await schemaMigration().createTable();
      await expect(() => assertUnsafe(CreateTableForce)).toOutput(
        '[strong_migrations] Unsupported adapter: SQLite. Use StrongMigrations.skipDatabase("primary") to silence this warning.\n',
        "stderr",
      );
    } finally {
      await Base.establishConnection(previousDbConfig);
    }
  });
});
