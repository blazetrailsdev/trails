import "./constants.test-databases.generated.js";
import { ActiveSupport, getEnv } from "@blazetrails/activesupport";
import { Parallelization } from "@blazetrails/activesupport/testing/parallelization";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Base } from "./base.js";
import { DEFAULT_ENV } from "./connection-handling.js";
import { DatabaseTasks } from "./tasks/database-tasks.js";

export class TestDatabases {
  static async createAndLoadSchema(i: number, { envName }: { envName: string }): Promise<void> {
    const old = getEnv("VERBOSE");
    setEnv("VERBOSE", "false");

    try {
      for (const dbConfig of Base.configurations().configsFor({ envName, includeHidden: true })) {
        dbConfig._database = `${dbConfig.database}_${i}`;

        if (dbConfig.databaseTasks()) {
          await DatabaseTasks.reconstructFromSchema(dbConfig, undefined);
        }
      }
    } finally {
      await Base.establishConnection();
      setEnv("VERBOSE", old);
    }
  }
}

Parallelization.beforeForkHook(async (workerCount) => {
  if (ActiveSupport.parallelizeTestDatabases) {
    const envName = DEFAULT_ENV();
    const dbConfigs = Base.configurations().configsFor({ envName, includeHidden: true });
    const databases = dbConfigs.map((dbConfig) => dbConfig.database);
    for (let i = 0; i < workerCount; i++) {
      await TestDatabases.createAndLoadSchema(i, { envName });
      dbConfigs.forEach((dbConfig, index) => {
        dbConfig._database = databases[index]!;
      });
    }
    await Base.establishConnection();
    await Base.connectionHandler.clearAllConnectionsBang();
  }
});

Parallelization.afterForkHook(async (i) => {
  if (ActiveSupport.parallelizeTestDatabases) {
    for (const dbConfig of Base.configurations().configsFor({
      envName: DEFAULT_ENV(),
      includeHidden: true,
    })) {
      dbConfig._database = `${dbConfig.database}_${i}`;
    }
    await Base.establishConnection();
  }
});

Parallelization.runCleanupHook(async () => {
  for (const pool of Base.connectionHandler.eachConnectionPool()) await pool.discardBang();
});
