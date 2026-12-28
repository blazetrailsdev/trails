import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File as RubyFile } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import {
  DuplicateMigrationVersionError,
  MigrationContext,
  Migrator,
  InvalidMigrationTimestampError,
  UnknownMigrationVersionError,
} from "../../lib/migration.js";
import type { MigrationProxy } from "../../lib/migration.js";
import { Base } from "../../lib/base.js";
import { SchemaMigration, NullSchemaMigration } from "../../lib/schema-migration.js";
import { InternalMetadata, NullInternalMetadata } from "../../lib/internal-metadata.js";
import { fixtures } from "../support/use-fixtures.js";
import { DEFAULT_ENV } from "../../lib/connection-handling.js";
import {
  setTimestampedMigrations,
  setValidateMigrationTimestamps,
  timestampedMigrations,
} from "../../lib/active-record.js";
import { MIGRATIONS_ROOT } from "../config.js";

describe("MigrationContext", () => {
  afterEach(() => {
    setValidateMigrationTimestamps(false);
  });

  it("migrations reads this context's migrationsPaths", () => {
    const context = new MigrationContext(
      [`${MIGRATIONS_ROOT}/valid`],
      new NullSchemaMigration(),
      new NullInternalMetadata(),
    );

    expect(context.migrations.map((m) => [m.version, m.name])).toEqual([
      [1, "ValidPeopleHaveLastNames"],
      [2, "WeNeedReminders"],
      [3, "InnocentJointable"],
    ]);
  });

  it("migrations leaves out the declaration file tsc emits beside a compiled migration", async () => {
    const dir = Dir.mktmpdir();
    try {
      RubyFile.write(`${dir}/1_a.js`, "");
      RubyFile.write(`${dir}/1_a.d.ts`, "");
      const context = new MigrationContext(
        [dir],
        new NullSchemaMigration(),
        new NullInternalMetadata(),
      );
      expect(context.migrations.map((m) => [m.version, m.name])).toEqual([[1, "A"]]);
      expect(
        () => new Migrator("up", context.migrations, null as never, null as never),
      ).not.toThrow(DuplicateMigrationVersionError);
    } finally {
      FileUtils.rmRf(dir);
    }
  });

  it("migrations merges every path it was given, sorted by version", () => {
    const context = new MigrationContext(
      [`${MIGRATIONS_ROOT}/valid_with_timestamps`, `${MIGRATIONS_ROOT}/to_copy_with_timestamps`],
      new NullSchemaMigration(),
      new NullInternalMetadata(),
    );

    expect(context.migrations.map((m) => m.version)).toEqual([
      20090101010101, 20090101010202, 20100101010101, 20100201010101, 20100301010101,
    ]);
  });

  it("two contexts over two directories do not collide", () => {
    const valid = new MigrationContext(
      [`${MIGRATIONS_ROOT}/valid`],
      new NullSchemaMigration(),
      new NullInternalMetadata(),
    );
    const timestamped = new MigrationContext(
      [`${MIGRATIONS_ROOT}/valid_with_timestamps`],
      new NullSchemaMigration(),
      new NullInternalMetadata(),
    );

    expect(valid.migrations.map((m) => m.version)).toEqual([1, 2, 3]);
    expect(timestamped.migrations.map((m) => m.version)).toEqual([
      20100101010101, 20100201010101, 20100301010101,
    ]);
  });

  it("migrations raises for a migration timestamp in the future", () => {
    setValidateMigrationTimestamps(true);
    const context = new MigrationContext(
      [`${MIGRATIONS_ROOT}/future_timestamp`],
      new NullSchemaMigration(),
      new NullInternalMetadata(),
    );

    expect(() => context.migrations).toThrow(InvalidMigrationTimestampError);
  });

  it("a null-object context cannot reach the connected surface", () => {
    const context = new MigrationContext(
      [`${MIGRATIONS_ROOT}/valid`],
      new NullSchemaMigration(),
      new NullInternalMetadata(),
    );

    // @ts-expect-error discovery-only context has no SchemaMigration
    void (() => context.currentVersion());
    // @ts-expect-error discovery-only context has no SchemaMigration
    void (() => context.up());
    // @ts-expect-error discovery-only context has no InternalMetadata
    void (() => context.lastStoredEnvironment());

    // @ts-expect-error a narrowed context must seat both collaborators
    void (() => new MigrationContext<NullSchemaMigration, NullInternalMetadata>([""]));

    expect(context.schemaMigration).toBeInstanceOf(NullSchemaMigration);
    expect(context.internalMetadata).toBeInstanceOf(NullInternalMetadata);
  });

  it("migrations ignores the timestamp check when timestampedMigrations is off", () => {
    setValidateMigrationTimestamps(true);
    const previous = timestampedMigrations();
    setTimestampedMigrations(false);
    try {
      const context = new MigrationContext(
        [`${MIGRATIONS_ROOT}/future_timestamp`],
        new NullSchemaMigration(),
        new NullInternalMetadata(),
      );
      expect(context.migrations).toHaveLength(1);
    } finally {
      setTimestampedMigrations(previous);
    }
  });
});

describe("MigrationContext filename spellings", () => {
  const found = (dir: string): MigrationProxy[] =>
    new MigrationContext(
      [`${MIGRATIONS_ROOT}/${dir}`],
      new NullSchemaMigration(),
      new NullInternalMetadata(),
    ).migrations;

  const basename = (file: string): string => file.replace(/.*[/\\]/, "");

  it("loads underscore-named migrations (Rails-faithful)", () => {
    expect(found("spellings_underscore").map((m) => `${m.version}:${m.name}`)).toEqual([
      "20260101000000:CreatePosts",
      "20260102000000:AddEmailToUsers",
    ]);
  });
});

describe("MigrationContext connected surface", () => {
  fixtures({}, { useTransactionalTests: false });

  let context: MigrationContext;

  beforeEach(async () => {
    const adapter = await Base.leaseConnection();
    const schemaMigration = new SchemaMigration(adapter.pool);
    await schemaMigration.createTable();
    await schemaMigration.deleteAllVersions();
    context = new MigrationContext(
      [`${MIGRATIONS_ROOT}/valid`],
      schemaMigration,
      new InternalMetadata(adapter.pool),
    );
  });

  afterEach(async () => {
    const adapter = await Base.leaseConnection();
    for (const table of ["people_reminders", "reminders"]) {
      await adapter.dropTable(table, { ifExists: true });
    }
    if (await adapter.columnExists("people", "last_name")) {
      await adapter.removeColumn("people", "last_name");
    }
  });

  it("connection answers the migration connection", async () => {
    const { connection } = context as unknown as { connection: Promise<unknown> };
    expect(await connection).toBe(await Base.leaseConnection());
  });

  it("getAllVersions reads the versions recorded for this context", async () => {
    await context.schemaMigration.createVersion("1");
    await context.schemaMigration.createVersion("2");

    expect(await context.getAllVersions()).toEqual([1, 2]);
    expect(await context.currentVersion()).toBe(2);
  });

  it("pendingMigrationVersions subtracts the recorded versions from the discovered ones", async () => {
    await context.schemaMigration.createVersion("1");

    expect(await context.pendingMigrationVersions()).toEqual([2, 3]);
    expect(await context.needsMigration()).toBe(true);
  });

  it("open returns a Migrator over this context's migrations", () => {
    const migrator = context.open();

    expect(migrator).toBeInstanceOf(Migrator);
    expect(migrator.migrations.map((m) => m.name)).toEqual([
      "ValidPeopleHaveLastNames",
      "WeNeedReminders",
      "InnocentJointable",
    ]);
  });

  it("migrationsStatus pairs the discovered migrations with the recorded versions", async () => {
    await context.schemaMigration.createVersion("1");

    expect(await context.migrationsStatus()).toEqual([
      ["up", "001", "Valid people have last names"],
      ["down", "002", "We need reminders"],
      ["down", "003", "Innocent jointable"],
    ]);
  });

  it("currentEnvironment answers the resolved default env", () => {
    expect(context.currentEnvironment).toBe(DEFAULT_ENV());
  });

  it("lastStoredEnvironment is null until a version has been recorded", async () => {
    expect(await context.lastStoredEnvironment()).toBeNull();
  });

  it("migrate with no target runs every migration, and a lower target runs down", async () => {
    const adapter = await Base.leaseConnection();

    await context.migrate();
    expect(await context.getAllVersions()).toEqual([1, 2, 3]);
    expect(await adapter.tableExists("reminders")).toBe(true);
    expect(await adapter.tableExists("people_reminders")).toBe(true);

    await context.migrate(1);
    expect(await context.getAllVersions()).toEqual([1]);
    expect(await adapter.tableExists("reminders")).toBe(false);
    expect(await adapter.tableExists("people_reminders")).toBe(false);
    expect(await adapter.columnExists("people", "last_name")).toBe(true);

    await context.migrate(0);
    expect(await context.getAllVersions()).toEqual([]);
    expect(await adapter.columnExists("people", "last_name")).toBe(false);
  });

  it("rollback goes through move, not Migrator's applied-version walk", async () => {
    await context.schemaMigration.createVersion("9999");

    await expect(context.rollback(1)).rejects.toThrow(UnknownMigrationVersionError);
  });

  it("forward goes through move, not Migrator's pending-migration walk", async () => {
    await context.schemaMigration.createVersion("9999");

    await expect(context.forward(1)).rejects.toThrow(UnknownMigrationVersionError);
  });

  it("a context built without a schemaMigration defaults it from the connection pool", () => {
    const discoveryOnly = new MigrationContext([`${MIGRATIONS_ROOT}/valid`]);

    expect(discoveryOnly.migrations).toHaveLength(3);
    expect(discoveryOnly.schemaMigration).toBeInstanceOf(SchemaMigration);
    expect(discoveryOnly.internalMetadata).toBeInstanceOf(InternalMetadata);
  });
});
