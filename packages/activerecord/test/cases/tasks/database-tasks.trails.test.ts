import { describe, it, expect, afterEach, vi } from "vitest";
import { DatabaseTasks } from "../../../lib/tasks/database-tasks.js";
import { HashConfig } from "../../../lib/database-configurations/hash-config.js";
import { Base } from "../../../lib/base.js";
import type { ConnectionPool } from "../../../lib/connection-adapters/abstract/connection-pool.js";
import { DEFAULT_ENV } from "../../../lib/connection-handling.js";
import { resetRegisteredTasks } from "../../support/registered-tasks.js";
import { adapterType } from "../../support/test-adapter.js";
import { fixtures } from "../../support/use-fixtures.js";

describe("DatabaseTasksWithTemporaryPoolTest", () => {
  fixtures({}, { useTransactionalTests: false });
  afterEach(async () => {
    await Base.establishConnection(":arunit");
  });

  it.skipIf(adapterType !== "sqlite")(
    "reuses the ambient pool for a relative sqlite path",
    async () => {
      const config = new HashConfig(DEFAULT_ENV(), "primary", {
        adapter: "sqlite3",
        database: "db/relative.sqlite3",
        pool: 1,
      });
      await Base.establishConnection(config);
      const ambientPool = Base.connectionPool();
      let temporaryPool: ConnectionPool | null = null;
      await DatabaseTasks.withTemporaryPool(config, async (pool) => {
        temporaryPool = pool;
      });
      expect(temporaryPool).toBe(ambientPool);
      expect(Base.connectionPool()).toBe(ambientPool);
      expect(config.database).toBe("db/relative.sqlite3");
    },
  );

  it.skipIf(adapterType !== "sqlite")("replaces the ambient pool when clobber", async () => {
    const config = new HashConfig(DEFAULT_ENV(), "primary", {
      adapter: "sqlite3",
      database: "db/clobber.sqlite3",
      pool: 1,
    });
    await Base.establishConnection(config);
    const ambientPool = Base.connectionPool();
    let temporaryPool: ConnectionPool | null = null;
    await DatabaseTasks.withTemporaryPool(
      config,
      async (pool) => {
        temporaryPool = pool;
      },
      { clobber: true },
    );
    expect(temporaryPool).not.toBe(ambientPool);
  });

  it.skipIf(adapterType !== "sqlite")("createAll restores the original pool", async () => {
    const config = new HashConfig(DEFAULT_ENV(), "primary", {
      adapter: "sqlite3",
      database: "db/ambient.sqlite3",
      pool: 1,
    });
    await Base.establishConnection(config);
    const ambientPool = Base.connectionPool();
    const createSpy = vi.spyOn(DatabaseTasks, "create").mockResolvedValue(undefined);
    const previousConfiguration = Base.configurations();
    Base.configurations({
      [DEFAULT_ENV()]: { adapter: "sqlite3", database: "db/other.sqlite3" },
    });
    try {
      await DatabaseTasks.createAll();
      expect(createSpy).toHaveBeenCalled();
      expect(Base.connectionPool()).toBe(ambientPool);
    } finally {
      createSpy.mockRestore();
      Base.configurations(previousConfiguration);
    }
  });
});

describe("DatabaseTasks.registerTask", () => {
  afterEach(resetRegisteredTasks);

  it("replaces the task of an equal pattern, in its place", () => {
    const registry = DatabaseTasks as unknown as {
      tasks: Map<RegExp | string, unknown>;
      classForAdapter(adapter: string): unknown;
    };
    const patterns = [...registry.tasks.keys()].map(String);
    const [First, Second] = [class {}, class {}];
    DatabaseTasks.registerTask(/sqlite/, First as never);
    DatabaseTasks.registerTask(/sqlite/, Second as never);
    expect([...registry.tasks.keys()].map(String)).toEqual(patterns);
    expect(registry.classForAdapter("sqlite3")).toBe(Second);

    DatabaseTasks.registerTask(/sqlite/i, First as never);
    DatabaseTasks.registerTask("custom", First as never);
    DatabaseTasks.registerTask("custom", Second as never);
    expect(registry.tasks.size).toBe(patterns.length + 2);
    expect(registry.classForAdapter("custom")).toBe(Second);
  });
});
