import { describe, expect, it } from "vitest";
import {
  migrate,
  assertUnsafe,
  assertSafe,
  withTargetVersion,
  StrongMigrations,
  assertRaises,
  isPostgresql,
  isSqlite,
} from "./test-helper.js";
import { Base } from "@blazetrails/activerecord";
import { AddColumnDefault } from "./migrations/add-column.js";
import { CreateTableForce } from "./migrations/misc.js";

describe.skipIf(isSqlite())("MultipleDatabasesTest", () => {
  it.skipIf(!isPostgresql())("target version", async () => {
    await withTargetVersion({ primary: 15, animals: 19 }, async () => {
      await withDatabase("primary", async () => {});
      await withDatabase("animals", async () => {
        await assertSafe(AddColumnDefault);
      });
    });
  });

  it("target version unconfigured", async () => {
    const error = await assertRaises(StrongMigrations.Error, async () => {
      await withTargetVersion({ primary: 15 }, async () => {
        await withDatabase("animals", async () => {
          await assertSafe(AddColumnDefault);
        });
      });
    });
    expect(error.message).toBe(
      "StrongMigrations.targetVersion is not configured for :animals database",
    );
  });

  it("skip database", async () => {
    await withSkipDatabase("animals", async () => {
      await withDatabase("primary", async () => {
        await assertUnsafe(CreateTableForce);
      });
      await withDatabase("animals", async () => {
        await assertSafe(CreateTableForce, { direction: "up" });
      });
    });
    expect(await (await Base.leaseConnection()).tableExists("admins")).toBeTruthy();
    await migrate(CreateTableForce, { direction: "down" });
  });

  async function withDatabase(database: string, block: () => Promise<void>): Promise<void> {
    const previousConfigurations = Base.configurations();
    const previousDbConfig = Base.connectionDbConfig();
    const configuration = previousDbConfig.configurationHash;

    try {
      Base.configurations({ test: { primary: configuration, animals: configuration } });
      await Base.establishConnection(`:${database}`);
      await block();
    } finally {
      Base.configurations(previousConfigurations);
      await Base.establishConnection(previousDbConfig);
    }
  }

  async function withSkipDatabase(database: string, block: () => Promise<void>): Promise<void> {
    try {
      StrongMigrations.skipDatabase(database);
      await block();
    } finally {
      StrongMigrations.skippedDatabases.length = 0;
    }
  }
});
