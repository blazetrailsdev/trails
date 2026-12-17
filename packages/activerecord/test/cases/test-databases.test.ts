import { describe, it, expect } from "vitest";
import { getEnv } from "@blazetrails/activesupport";
import { stub } from "@blazetrails/activesupport/testing/method-call-assertions";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { TestDatabases } from "../../lib/test-databases.js";
import { Base } from "../../lib/index.js";
import type { HashConfig } from "../../lib/database-configurations/hash-config.js";
import { DatabaseTasks } from "../../lib/tasks/database-tasks.js";
import { inMemoryDb } from "../support/adapter-helper.js";
import { fixtures } from "../support/use-fixtures.js";

describe("TestDatabasesTest", () => {
  fixtures({});

  it.skipIf(inMemoryDb())("databases are created", async () => {
    const previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "arunit");
    const prevConfigs = Base.configurations();
    Base.configurations({
      arunit: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
      },
    });
    try {
      const baseDbConfig = Base.configurations().configsFor({
        envName: "arunit",
        name: "primary",
      })!;
      const expectedDatabase = `${baseDbConfig.database}_2`;

      await stub(
        DatabaseTasks,
        "reconstructFromSchema",
        (dbConfig: HashConfig) => {
          expect(dbConfig.database).toEqual(expectedDatabase);
        },
        undefined,
        async () => {
          await TestDatabases.createAndLoadSchema(2, { envName: "arunit" });
        },
      );
    } finally {
      Base.configurations(prevConfigs);
      await Base.establishConnection(":arunit");
      setEnv("TRAILS_ENV", previousEnv);
    }
  });

  it.skipIf(inMemoryDb())("create databases after fork", async () => {
    const previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "arunit");
    const prevConfigs = Base.configurations();
    Base.configurations({
      arunit: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
      },
    });
    try {
      const idx = 42;
      const baseDbConfig = Base.configurations().configsFor({
        envName: "arunit",
        name: "primary",
      })!;
      const expectedDatabase = `${baseDbConfig.database}_${idx}`;

      await stub(
        DatabaseTasks,
        "reconstructFromSchema",
        (dbConfig: HashConfig) => {
          expect(dbConfig.database).toEqual(expectedDatabase);
        },
        undefined,
        async () => {
          await TestDatabases.createAndLoadSchema(idx, { envName: "arunit" });
        },
      );

      expect(
        Base.configurations().configsFor({ envName: "arunit", name: "primary" })!.database,
      ).toEqual(expectedDatabase);
    } finally {
      Base.configurations(prevConfigs);
      await Base.establishConnection(":arunit");
      setEnv("TRAILS_ENV", previousEnv);
    }
  });

  it.skipIf(inMemoryDb())("order of configurations isnt changed by test databases", async () => {
    const previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "arunit");
    const prevConfigs = Base.configurations();
    Base.configurations({
      arunit: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
        replica: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
      },
    });
    try {
      const idx = 42;
      const baseConfigsOrder = Base.configurations()
        .configsFor({ envName: "arunit" })
        .map((dbConfig) => dbConfig.name);

      await stub(
        DatabaseTasks,
        "reconstructFromSchema",
        () => {
          expect(
            Base.configurations()
              .configsFor({ envName: "arunit" })
              .map((dbConfig) => dbConfig.name),
          ).toEqual(baseConfigsOrder);
        },
        undefined,
        async () => {
          await TestDatabases.createAndLoadSchema(idx, { envName: "arunit" });
        },
      );
    } finally {
      Base.configurations(prevConfigs);
      await Base.establishConnection(":arunit");
      setEnv("TRAILS_ENV", previousEnv);
    }
  });

  // PERMANENT-SKIP: docs/porting/runtime-facts.md, "Runtime facts Node does not expose" (`fork`)
  it.skip("create databases skipped if parallelize test databases is false", () => {});

  it.skipIf(inMemoryDb())("create databases after fork with replica", async () => {
    const previousEnv = getEnv("TRAILS_ENV");
    setEnv("TRAILS_ENV", "arunit");
    const prevConfigs = Base.configurations();
    Base.configurations({
      arunit: {
        primary: { adapter: "sqlite3", database: "test/db/primary.sqlite3" },
        replica: { adapter: "sqlite3", database: "test/db/primary.sqlite3", replica: true },
      },
    });
    try {
      const idx = 42;
      const primaryDbConfig = Base.configurations().configsFor({
        envName: "arunit",
        name: "primary",
      })!;
      const expectedPrimaryDatabase = `${primaryDbConfig.database}_${idx}`;
      const replicaDbConfig = Base.configurations().configsFor({
        envName: "arunit",
        name: "replica",
        includeHidden: true,
      })!;
      const expectedReplicaDatabase = `${replicaDbConfig.database}_${idx}`;

      await stub(
        DatabaseTasks,
        "reconstructFromSchema",
        (dbConfig: HashConfig) => {
          expect(dbConfig.database).toEqual(expectedPrimaryDatabase);
        },
        undefined,
        async () => {
          await TestDatabases.createAndLoadSchema(idx, { envName: "arunit" });
        },
      );

      expect(
        Base.configurations().configsFor({ envName: "arunit", name: "primary" })!.database,
      ).toEqual(expectedPrimaryDatabase);
      expect(
        Base.configurations().configsFor({
          envName: "arunit",
          name: "replica",
          includeHidden: true,
        })!.database,
      ).toEqual(expectedReplicaDatabase);
    } finally {
      Base.configurations(prevConfigs);
      await Base.establishConnection(":arunit");
      setEnv("TRAILS_ENV", previousEnv);
    }
  });
});
