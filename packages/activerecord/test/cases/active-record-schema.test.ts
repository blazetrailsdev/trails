import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll, vi } from "vitest";
import { Time as RubyTime } from "@blazetrails/date";
import {
  assertDifference,
  assertNothingRaised,
} from "@blazetrails/activesupport/testing/assertions";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { Base, Migration, Schema, TableDefinition } from "../../lib/index.js";
import { Definition } from "../../lib/schema.js";
import { Migrator } from "../../lib/migration.js";
import { SchemaMigration } from "../../lib/schema-migration.js";
import { InternalMetadata } from "../../lib/internal-metadata.js";

import { adapterType } from "../support/test-adapter.js";
import type { AbstractAdapter as DatabaseAdapter } from "../../lib/connection-adapters/abstract-adapter.js";
import type { IndexDefinition as MysqlIndexDefinition } from "../../lib/connection-adapters/mysql/schema-definitions.js";
import { itIfSupports } from "../support/supports.js";
import { fixtures } from "../support/use-fixtures.js";

beforeAll(() => {
  vi.stubEnv("AR_NO_AUTO_SCHEMA", "1");
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe("ActiveRecordSchemaTest", () => {
  fixtures({}, { useTransactionalTests: false });

  let adapter: DatabaseAdapter;
  let schemaMigration: SchemaMigration;
  let originalVerbose: boolean | undefined;

  beforeEach(async () => {
    originalVerbose = Migration.verbose;
    Migration.verbose = false;
    adapter = await Base.leaseConnection();
    schemaMigration = Base.connectionPool().schemaMigration;
    await schemaMigration.createTable();
    await schemaMigration.deleteAllVersions();
  });

  afterEach(async () => {
    await adapter.dropTable("fruits", "has_timestamps", "multiple_indexes", "disabled_index", {
      ifExists: true,
    });
    await schemaMigration.deleteAllVersions();
    Migration.verbose = originalVerbose;
  });

  it("has primary key", async () => {
    const oldPrimaryKeyPrefixType = Base.primaryKeyPrefixType;
    Base.primaryKeyPrefixType = "table_name_with_underscore";
    try {
      expect(schemaMigration.primaryKey).toBe("version");

      await assertDifference(
        () => schemaMigration.count(),
        1,
        null,
        async () => {
          await schemaMigration.createVersion("12");
        },
      );
    } finally {
      Base.primaryKeyPrefixType = oldPrimaryKeyPrefixType;
    }
  });

  it("schema without version is the current version schema", () => {
    const schemaClass = Schema;
    expect(schemaClass.prototype instanceof Migration.get(Migration.currentVersion())).toBeTruthy();
    expect(schemaClass.prototype instanceof Migration.get(7.0)).toBeFalsy();
    expect(isModuleIncluded(schemaClass, Definition)).toBeTruthy();
  });

  it("schema version accessor", () => {
    const schemaClass = Schema.get(6.1);
    expect(schemaClass.prototype instanceof Migration.get(6.1)).toBeTruthy();
    expect(isModuleIncluded(schemaClass, Definition)).toBeTruthy();
  });

  it("schema define", async () => {
    await Schema.define({ version: 7 }, async (schema) => {
      await schema.createTable("fruits", (t) => {
        t.column("color", "string");
        t.column("fruit_size", "string");
        t.column("texture", "string");
        t.column("flavor", "string");
      });
    });

    await assertNothingRaised(() => adapter.selectAll("SELECT * FROM fruits"));
    await assertNothingRaised(() => adapter.selectAll("SELECT * FROM schema_migrations"));
    expect(await adapter.schemaVersion()).toBe(7);
  });

  it("schema define with table name prefix", async () => {
    const saved = Base.tableNamePrefix;
    Base.tableNamePrefix = "nep_";
    try {
      await Schema.define({ version: 7 }, async (schema) => {
        await schema.createTable("fruits", (t) => {
          t.string("color");
        });
      });
      expect(
        await new Migrator(
          "up",
          [],
          new SchemaMigration(adapter.pool),
          new InternalMetadata(adapter.pool),
        ).currentVersion(),
      ).toBe(7);
    } finally {
      await new SchemaMigration(adapter.pool).dropTable();
      Base.tableNamePrefix = saved;
    }
  });

  it("schema raises an error for invalid column type", () => {
    const td = new TableDefinition(adapter, "test_invalid");
    expect(() => (td as any).unknownType("col")).toThrow();
  });

  it("schema subclass", async () => {
    await class extends Schema {}.define({ version: 9 }, async (schema) => {
      await schema.createTable("fruits");
    });
    await assertNothingRaised(() => adapter.selectAll("SELECT * FROM fruits"));
  });

  it("normalize version", () => {
    expect(schemaMigration.normalizeMigrationNumber("0000118")).toBe("118");
    expect(schemaMigration.normalizeMigrationNumber("2")).toBe("002");
    expect(schemaMigration.normalizeMigrationNumber("0017")).toBe("017");
    expect(schemaMigration.normalizeMigrationNumber("20131219224947")).toBe("20131219224947");
  });

  it("schema load with multiple indexes for column of different names", async () => {
    await Schema.define(async (schema) => {
      await schema.createTable("multiple_indexes", (t) => {
        t.string("foo");
        t.index(["foo"], { name: "multiple_indexes_foo_1" });
        t.index(["foo"], { name: "multiple_indexes_foo_2" });
      });
    });

    const indexes = await adapter.indexes("multiple_indexes");

    expect(indexes.length).toBe(2);
    expect(indexes.map((i) => i.name).sort()).toEqual([
      "multiple_indexes_foo_1",
      "multiple_indexes_foo_2",
    ]);
  });

  itIfSupports("disabling_indexes", "schema load for index visibility", async () => {
    await Schema.define(async (schema) => {
      await schema.createTable("disabled_index", (t) => {
        t.string("foo");
        t.index(["foo"], { name: "disabled_foo_index", enabled: false });
      });
    });

    const indexes = (await adapter.indexes("disabled_index")).find(
      (index) => index.name === "disabled_foo_index",
    ) as MysqlIndexDefinition | undefined;
    expect(indexes?.isDisabled()).toBeTruthy();
  });

  it.skipIf(adapterType !== "postgres")("timestamps with and without zones", async () => {
    await Schema.define(async (schema) => {
      await schema.createTable("has_timestamps", (t) => {
        t.datetime("default_format");
        t.datetime("without_time_zone");
        t.timestamp("also_without_time_zone");
        (t as any).timestamptz("with_time_zone");
      });
    });

    expect(await adapter.columnExists("has_timestamps", "default_format", "datetime")).toBeTruthy();
    expect(
      await adapter.columnExists("has_timestamps", "without_time_zone", "datetime"),
    ).toBeTruthy();
    expect(
      await adapter.columnExists("has_timestamps", "also_without_time_zone", "datetime"),
    ).toBeTruthy();
    expect(
      await adapter.columnExists("has_timestamps", "with_time_zone", "timestamptz"),
    ).toBeTruthy();
  });

  it("timestamps with implicit default on create table", async () => {
    await Schema.define(async (schema) => {
      await schema.createTable("has_timestamps", (t) => {
        t.timestamps();
      });
    });

    expect(
      await adapter.columnExists("has_timestamps", "created_at", null, {
        precision: 6,
        null: false,
      }),
    ).toBeTruthy();
    expect(
      await adapter.columnExists("has_timestamps", "updated_at", null, {
        precision: 6,
        null: false,
      }),
    ).toBeTruthy();
  });

  it("timestamps with implicit default on change table", async () => {
    await Schema.define(async (schema) => {
      await schema.createTable("has_timestamps");

      await schema.changeTable("has_timestamps", {}, async (t) => {
        await t.timestamps({ default: RubyTime.now() });
      });
    });

    expect(
      await adapter.columnExists("has_timestamps", "created_at", null, {
        precision: 6,
        null: false,
      }),
    ).toBeTruthy();
    expect(
      await adapter.columnExists("has_timestamps", "updated_at", null, {
        precision: 6,
        null: false,
      }),
    ).toBeTruthy();
  });

  itIfSupports(
    "bulk_alter",
    "timestamps with implicit default on change table with bulk",
    async () => {
      await Schema.define(async (schema) => {
        await schema.createTable("has_timestamps");

        await schema.changeTable("has_timestamps", { bulk: true }, async (t) => {
          await t.timestamps({ default: RubyTime.now() });
        });
      });

      expect(
        await adapter.columnExists("has_timestamps", "created_at", null, {
          precision: 6,
          null: false,
        }),
      ).toBeTruthy();
      expect(
        await adapter.columnExists("has_timestamps", "updated_at", null, {
          precision: 6,
          null: false,
        }),
      ).toBeTruthy();
    },
  );

  it("timestamps with implicit default on add timestamps", async () => {
    await Schema.define(async (schema) => {
      await schema.createTable("has_timestamps");
      await schema.addTimestamps("has_timestamps", { default: RubyTime.now() });
    });

    expect(
      await adapter.columnExists("has_timestamps", "created_at", null, {
        precision: 6,
        null: false,
      }),
    ).toBeTruthy();
    expect(
      await adapter.columnExists("has_timestamps", "updated_at", null, {
        precision: 6,
        null: false,
      }),
    ).toBeTruthy();
  });
});
