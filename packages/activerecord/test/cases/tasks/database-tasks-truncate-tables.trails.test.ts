import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { randomUUID } from "crypto";
import { DatabaseTasks } from "../../../lib/tasks/database-tasks.js";
import "../../../lib/tasks/sqlite-database-tasks.js";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";
import { Base } from "../../../lib/base.js";
import { resetRegisteredTasks } from "../../support/registered-tasks.js";
import { fixtures } from "../../support/use-fixtures.js";

describe("DatabaseTasksTruncateTablesTest", () => {
  fixtures({}, { useTransactionalTests: false });
  const created: string[] = [];

  let oldConfigurations: ReturnType<typeof Base.configurations>;

  beforeEach(() => {
    oldConfigurations = Base.configurations();
  });

  afterEach(async () => {
    Base.configurations(oldConfigurations);
    await Base.establishConnection(":arunit");
    for (const file of created.splice(0)) fs.rmSync(file, { force: true });
  });

  it("truncates every table on the leased connection, leaving the bookkeeping tables", async () => {
    const dbPath = path.join(os.tmpdir(), `trails-truncate-${randomUUID()}.sqlite3`);
    created.push(dbPath);
    const config = new HashConfig("development", "primary", {
      adapter: "sqlite3",
      database: dbPath,
    });

    const { SQLite3Adapter } = await import("../../../lib/connection-adapters/sqlite3-adapter.js");
    const seed = new SQLite3Adapter({ database: dbPath });
    await seed.execute("CREATE TABLE widgets (id INTEGER PRIMARY KEY, name TEXT)");
    await seed.execute("CREATE TABLE schema_migrations (version TEXT PRIMARY KEY)");
    await seed.execute("INSERT INTO widgets (name) VALUES ('gizmo')");
    await seed.execute("INSERT INTO schema_migrations (version) VALUES ('1')");
    await seed.disconnectBang();

    resetRegisteredTasks();
    DatabaseTasks.registerTask(/sqlite/, class {});
    await DatabaseTasks.truncateTables(config);

    const reader = new SQLite3Adapter({ database: dbPath });
    try {
      expect(await reader.execute("SELECT * FROM widgets")).toEqual([]);
      expect(await reader.execute("SELECT * FROM schema_migrations")).toHaveLength(1);
    } finally {
      await reader.execute("DROP TABLE IF EXISTS widgets");
      await reader.execute("DROP TABLE IF EXISTS schema_migrations");
      await reader.disconnectBang();
    }
  });
});
