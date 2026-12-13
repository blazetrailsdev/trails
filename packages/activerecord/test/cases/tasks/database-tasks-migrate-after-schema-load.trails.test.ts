import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { DatabaseTasks } from "../../../lib/tasks/database-tasks.js";
import { DEFAULT_ENV } from "../../../lib/connection-handling.js";
import { Base } from "../../../lib/base.js";
import { schemaFormat, setSchemaFormat } from "../../../lib/active-record.js";
import { MIGRATIONS_ROOT } from "../../config.js";
import { fixtures } from "../../support/use-fixtures.js";

describe("DatabaseTasksMigrateAfterSchemaLoadTest", () => {
  fixtures({}, { useTransactionalTests: false });
  const dirs: string[] = [];

  let oldConfigurations: ReturnType<typeof Base.configurations>;

  beforeEach(() => {
    oldConfigurations = Base.configurations();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    Base.configurations(oldConfigurations);
    await Base.establishConnection(":arunit");
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
  });

  async function connectTo(database: string): Promise<void> {
    vi.spyOn(DatabaseTasks, "env", "get").mockReturnValue(DEFAULT_ENV());
    vi.spyOn(DatabaseTasks, "dbDir", "get").mockReturnValue("db");
    Base.configurations({
      [DEFAULT_ENV()]: {
        primary: {
          adapter: "sqlite3",
          database,
          pool: 1,
          useMetadataTable: false,
          migrationsPaths: `${MIGRATIONS_ROOT}/10_urban`,
        },
      },
    });
    await Base.establishConnection({
      adapter: "sqlite3",
      database,
      pool: 1,
      useMetadataTable: false,
    });
  }

  it("migrate after loading a dumped schema does not re-run the dumped migrations", async () => {
    const dir = await mkdtemp(join(tmpdir(), "trails-migrate-after-load-"));
    dirs.push(dir);
    await connectTo(join(dir, "migrated.sqlite3"));
    await DatabaseTasks.migrateAll();

    const { SchemaDumper } =
      await import("../../../lib/connection-adapters/abstract/schema-dumper.js");
    const schemaFormatWas = schemaFormat();
    setSchemaFormat("js");
    let dumped: string;
    try {
      dumped = (
        await SchemaDumper.dump(DatabaseTasks.migrationConnectionPool(), new StringIO())
      ).string();
    } finally {
      setSchemaFormat(schemaFormatWas);
    }
    expect(dumped).toMatch(/await Schema\.get\([0-9.]+\)\.define\(\{ version: /);

    const schemaFile = join(dir, "schema.js");
    await writeFile(schemaFile, dumped);

    await Base.removeConnection();
    await connectTo(join(dir, "fresh.sqlite3"));
    const [fresh] = DatabaseTasks.configsFor({ envName: DEFAULT_ENV() });
    await DatabaseTasks.loadSchema(fresh, "js", schemaFile);

    const pending =
      await DatabaseTasks.migrationConnectionPool().migrationContext.pendingMigrationVersions();
    expect(pending).toEqual([]);

    await expect(DatabaseTasks.migrateAll()).resolves.toBeUndefined();
  }, 60000);
});
