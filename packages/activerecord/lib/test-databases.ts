import "./constants.test-databases.generated.js";
import { ActiveSupport, getEnv } from "@blazetrails/activesupport";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Base } from "./base.js";
import { DEFAULT_ENV } from "./connection-handling.js";
import { AdapterNotSpecified } from "./errors.js";
import { DatabaseTasks } from "./tasks/database-tasks.js";

export class TestDatabases {
  /** @noRailsEquivalent PERMANENT */
  static async beforeFork(workerCount: number): Promise<void> {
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
  }

  /** @noRailsEquivalent PERMANENT */
  static async afterFork(i: number): Promise<void> {
    if (ActiveSupport.parallelizeTestDatabases) {
      for (const dbConfig of Base.configurations().configsFor({
        envName: DEFAULT_ENV(),
        includeHidden: true,
      })) {
        dbConfig._database = `${dbConfig.database}_${i}`;
      }
      await Base.establishConnection();
    }
  }

  /** @inventedArm if — PERMANENT */
  static async createAndLoadSchema(
    i: number,
    { envName, name }: { envName: string; name?: string },
  ): Promise<void> {
    const old = getEnv("VERBOSE");
    setEnv("VERBOSE", "false");

    try {
      const configurations = Base.configurations();
      const dbConfigs =
        name == null
          ? configurations.configsFor({ envName, includeHidden: true })
          : [configurations.configsFor({ envName, name, includeHidden: true })];
      for (const dbConfig of dbConfigs) {
        if (dbConfig == null) {
          throw new AdapterNotSpecified(
            `The \`${name}\` database is not configured for the \`${envName}\` environment.`,
          );
        }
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
