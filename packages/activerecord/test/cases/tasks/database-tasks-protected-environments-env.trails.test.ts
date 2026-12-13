import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { EnvironmentInquirer, TopLevel } from "@blazetrails/activesupport";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { DatabaseTasks } from "../../../lib/tasks/database-tasks.js";
import { AbstractTasks } from "../../../lib/tasks/abstract-tasks.js";
import { SQLiteDatabaseTasks } from "../../../lib/tasks/sqlite-database-tasks.js";
import { DEFAULT_ENV } from "../../../lib/connection-handling.js";
import { DatabaseConfigurations } from "../../../lib/database-configurations.js";
import { Base } from "../../../lib/base.js";
import {
  EnvironmentMismatchError,
  NoEnvironmentInSchemaError,
  PendingMigrationError,
  ProtectedEnvironmentError,
} from "../../../lib/migration.js";
import type { HashConfig } from "../../../lib/database-configurations/hash-config.js";
import { adapterType } from "../../support/test-adapter.js";
import { inMemoryDb } from "../../support/adapter-helper.js";
import { resetRegisteredTasks } from "../../support/registered-tasks.js";
import { fixtures } from "../../support/use-fixtures.js";

describe("DatabaseTasksCheckProtectedEnvironmentsCurrentEnvironmentTest", () => {
  fixtures({}, { useTransactionalTests: false });
  const dirs: string[] = [];
  const env = "storyenv";
  let oldConfigurations: DatabaseConfigurations;

  beforeEach(() => {
    oldConfigurations = Base.configurations();
  });

  afterEach(async () => {
    Base.configurations(oldConfigurations);
    resetRegisteredTasks();
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
  });

  async function stampedConfig(storedEnv: string = env): Promise<void> {
    const dir = await mkdtemp(join(tmpdir(), "trails-protected-env-"));
    dirs.push(dir);
    const dbFile = join(dir, "primary.sqlite3");
    Base.configurations({
      [env]: { primary: { adapter: "sqlite3", database: dbFile, pool: 1 } },
    });
    DatabaseTasks.registerTask(
      "sqlite",
      class extends AbstractTasks {
        async create(): Promise<void> {}
      },
    );

    const { SQLite3Adapter } = await import("../../../lib/connection-adapters/sqlite3-adapter.js");
    const adapter = new SQLite3Adapter({ database: dbFile });
    try {
      await adapter.execute(
        // eslint-disable-next-line blazetrails/require-table-teardown
        "CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(255) PRIMARY KEY NOT NULL)",
      );
      await adapter.execute("INSERT INTO schema_migrations (version) VALUES ('1')");
      await adapter.execute(
        // eslint-disable-next-line blazetrails/require-table-teardown
        "CREATE TABLE IF NOT EXISTS ar_internal_metadata (key VARCHAR PRIMARY KEY NOT NULL, value VARCHAR, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL)",
      );
      await adapter.execute(
        `INSERT INTO ar_internal_metadata (key, value, created_at, updated_at) VALUES ('environment', '${storedEnv}', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      );
    } finally {
      await adapter.disconnectBang();
    }
  }

  it.skipIf(adapterType !== "sqlite" || inMemoryDb())(
    "compares the stored environment against the global default environment",
    async () => {
      await stampedConfig(DEFAULT_ENV());
      await DatabaseTasks.checkProtectedEnvironmentsBang(env);
    },
  );

  it.skipIf(adapterType !== "sqlite" || inMemoryDb())(
    "reports the global default environment as current on a mismatch",
    async () => {
      const current = DEFAULT_ENV();
      expect(current).not.toBe(env);
      await stampedConfig("otherenv");
      const error = await DatabaseTasks.checkProtectedEnvironmentsBang(env).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(EnvironmentMismatchError);
      expect((error as Error).message).toMatch(
        new RegExp(`last run in \`otherenv\`[\\s\\S]*running in \`${current}\``),
      );
      expect((error as Error).message).toBe(
        "You are attempting to modify a database that was last run in `otherenv` environment.\n" +
          `You are running in \`${current}\` environment. ` +
          "If you are sure you want to continue, first set the environment using:\n\n" +
          "        bin/trails db:environment:set\n\n",
      );
    },
  );

  it.skipIf(adapterType !== "sqlite" || inMemoryDb())(
    "raises when the stored environment is protected",
    async () => {
      const protectedEnvironments = Base.protectedEnvironments;
      await stampedConfig();
      Base.protectedEnvironments = [env];
      try {
        await expect(DatabaseTasks.checkProtectedEnvironmentsBang(env)).rejects.toThrow(
          ProtectedEnvironmentError,
        );
      } finally {
        Base.protectedEnvironments = protectedEnvironments;
      }
    },
  );
});

describe("DatabaseTasksCheckCurrentProtectedEnvironmentTest", () => {
  fixtures({}, { useTransactionalTests: false });
  const dirs: string[] = [];
  const env = "storyenv";
  let oldConfigurations: DatabaseConfigurations;

  beforeEach(() => {
    oldConfigurations = Base.configurations();
  });

  afterEach(async () => {
    Base.configurations(oldConfigurations);
    resetRegisteredTasks();
    for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
  });

  async function seededConfig({
    versions = ["1"],
    storedEnv,
  }: {
    versions?: string[];
    storedEnv?: string;
  }): Promise<HashConfig> {
    const dir = await mkdtemp(join(tmpdir(), "trails-current-protected-env-"));
    dirs.push(dir);
    const dbFile = join(dir, "primary.sqlite3");
    Base.configurations({
      [env]: { primary: { adapter: "sqlite3", database: dbFile, pool: 1 } },
    });
    DatabaseTasks.registerTask(
      "sqlite",
      class extends AbstractTasks {
        async create(): Promise<void> {}
      },
    );

    const { SQLite3Adapter } = await import("../../../lib/connection-adapters/sqlite3-adapter.js");
    const adapter = new SQLite3Adapter({ database: dbFile });
    try {
      await adapter.execute(
        // eslint-disable-next-line blazetrails/require-table-teardown -- isolated per-test tmp DB, removed in afterEach
        "CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(255) PRIMARY KEY NOT NULL)",
      );
      for (const version of versions) {
        await adapter.execute(`INSERT INTO schema_migrations (version) VALUES ('${version}')`);
      }
      if (storedEnv !== undefined) {
        await adapter.execute(
          // eslint-disable-next-line blazetrails/require-table-teardown -- isolated per-test tmp DB, removed in afterEach
          "CREATE TABLE IF NOT EXISTS ar_internal_metadata (key VARCHAR PRIMARY KEY NOT NULL, value VARCHAR, created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL)",
        );
        await adapter.execute(
          `INSERT INTO ar_internal_metadata (key, value, created_at, updated_at) VALUES ('environment', '${storedEnv}', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        );
      }
    } finally {
      await adapter.disconnectBang();
    }
    return Base.configurations().configsFor({ envName: env })[0];
  }

  const skipUnlessFileSqlite = adapterType !== "sqlite" || inMemoryDb();

  it.skipIf(skipUnlessFileSqlite)(
    "raises NoEnvironmentInSchemaError when no environment stored",
    async () => {
      const config = await seededConfig({});
      await expect(
        new SQLiteDatabaseTasks(config, "/rails/root").checkCurrentProtectedEnvironmentBang(
          config,
          Base,
        ),
      ).rejects.toThrow(NoEnvironmentInSchemaError);
    },
  );

  it.skipIf(skipUnlessFileSqlite)("raises EnvironmentMismatchError on mismatch", async () => {
    const config = await seededConfig({ storedEnv: "otherenv" });
    await expect(
      new SQLiteDatabaseTasks(config, "/rails/root").checkCurrentProtectedEnvironmentBang(
        config,
        Base,
      ),
    ).rejects.toThrow(EnvironmentMismatchError);
  });

  it.skipIf(skipUnlessFileSqlite)("passes when environments match", async () => {
    const config = await seededConfig({ storedEnv: DEFAULT_ENV() });
    await expect(
      new SQLiteDatabaseTasks(config, "/rails/root").checkCurrentProtectedEnvironmentBang(
        config,
        Base,
      ),
    ).resolves.toBeUndefined();
  });

  it.skipIf(skipUnlessFileSqlite)("raises for a protected stored environment", async () => {
    const config = await seededConfig({ storedEnv: "production" });
    const protectedEnvironments = Base.protectedEnvironments;
    try {
      await expect(
        new SQLiteDatabaseTasks(config, "/rails/root").checkCurrentProtectedEnvironmentBang(
          config,
          Base,
        ),
      ).rejects.toThrow(ProtectedEnvironmentError);
    } finally {
      Base.protectedEnvironments = protectedEnvironments;
    }
  });

  it.skipIf(skipUnlessFileSqlite)(
    "passes at version 0 even when the environment is stamped protected",
    async () => {
      const config = await seededConfig({ versions: [], storedEnv: "production" });
      await expect(
        new SQLiteDatabaseTasks(config, "/rails/root").checkCurrentProtectedEnvironmentBang(
          config,
          Base,
        ),
      ).resolves.toBeUndefined();
    },
  );

  it.skipIf(skipUnlessFileSqlite)("passes for an unprotected stored environment", async () => {
    const current = DEFAULT_ENV();
    const config = await seededConfig({ storedEnv: current });
    const protectedEnvironments = Base.protectedEnvironments;
    Base.protectedEnvironments = ["production"];
    try {
      expect(current).not.toBe("production");
      await expect(
        new SQLiteDatabaseTasks(config, "/rails/root").checkCurrentProtectedEnvironmentBang(
          config,
          Base,
        ),
      ).resolves.toBeUndefined();
    } finally {
      Base.protectedEnvironments = protectedEnvironments;
    }
  });
});

describe("EnvironmentMismatchError message", () => {
  fixtures({}, { useTransactionalTests: false });
  const msg =
    "You are attempting to modify a database that was last run in `staging` environment.\n" +
    "You are running in `development` environment. " +
    "If you are sure you want to continue, first set the environment using:\n\n" +
    "        bin/trails db:environment:set";
  const trails = TopLevel.Trails;

  afterEach(() => {
    TopLevel.Trails = trails;
  });

  it("ends at the command when Trails.env is not defined", () => {
    TopLevel.Trails = undefined;
    const error = new EnvironmentMismatchError({ current: "development", stored: "staging" });
    expect(error.message).toBe(`${msg}\n\n`);
  });

  it("appends the TRAILS_ENV assignment when Trails.env is defined", () => {
    TopLevel.Trails = { env: "development" } as unknown as typeof TopLevel.Trails;
    const error = new EnvironmentMismatchError({ current: "development", stored: "staging" });
    expect(error.message).toBe(`${msg} TRAILS_ENV=development\n\n`);
  });
});

describe("NoEnvironmentInSchemaError message", () => {
  fixtures({}, { useTransactionalTests: false });
  const msg =
    "Environment data not found in the schema. To resolve this issue, run: \n\n" +
    "        bin/trails db:environment:set";
  const trails = TopLevel.Trails;

  afterEach(() => {
    TopLevel.Trails = trails;
  });

  it("ends at the command when Trails.env is not defined", () => {
    TopLevel.Trails = undefined;
    expect(new NoEnvironmentInSchemaError().message).toBe(msg);
  });

  it("appends the TRAILS_ENV assignment when Trails.env is defined", () => {
    TopLevel.Trails = { env: "development" } as unknown as typeof TopLevel.Trails;
    expect(new NoEnvironmentInSchemaError().message).toBe(`${msg} TRAILS_ENV=development`);
  });
});

describe("PendingMigrationError message", () => {
  fixtures({}, { useTransactionalTests: false });
  const pendingMigrations = [{ filename: "db/migrate/1_create_people.ts" }] as never;
  const command =
    "Migrations are pending. To resolve this issue, run:\n\n        bin/trails db:migrate";
  const tail = "\n\nYou have 1 pending migration:\n\ndb/migrate/1_create_people.ts\n";
  const trails = TopLevel.Trails;

  afterEach(() => {
    TopLevel.Trails = trails;
  });

  it("ends at the command when Trails.env is not defined", () => {
    TopLevel.Trails = undefined;
    expect(new PendingMigrationError({ pendingMigrations }).message).toBe(`${command}${tail}`);
  });

  it("ends at the command in a local environment", () => {
    TopLevel.Trails = {
      env: new EnvironmentInquirer("development"),
    } as unknown as typeof TopLevel.Trails;
    expect(new PendingMigrationError({ pendingMigrations }).message).toBe(`${command}${tail}`);
  });

  it("appends the TRAILS_ENV assignment outside a local environment", () => {
    TopLevel.Trails = {
      env: new EnvironmentInquirer("production"),
    } as unknown as typeof TopLevel.Trails;
    expect(new PendingMigrationError({ pendingMigrations }).message).toBe(
      `${command} TRAILS_ENV=production${tail}`,
    );
  });
});

describe("DatabaseTasks.env", () => {
  fixtures({}, { useTransactionalTests: false });
  const trails = TopLevel.Trails;

  afterEach(() => {
    TopLevel.Trails = trails;
    DatabaseTasks.env = null;
  });

  it("memoizes Trails.env itself and finds its configs through it", () => {
    const inquirer = new EnvironmentInquirer("staging");
    TopLevel.Trails = { env: inquirer } as unknown as typeof TopLevel.Trails;
    DatabaseTasks.env = null;

    expect(DatabaseTasks.env).toBe(inquirer);

    const configurations = new DatabaseConfigurations({
      staging: { adapter: "sqlite3", database: "db/staging.sqlite3" },
      test: { adapter: "sqlite3", database: "db/test.sqlite3" },
    });
    const configs = configurations.configsFor({ envName: DatabaseTasks.env });
    expect(configs.map((dbConfig) => dbConfig.envName)).toEqual(["staging"]);
  });
});
