import "./constants.test-databases.generated.js";
import { getEnv } from "@blazetrails/activesupport";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Base } from "./base.js";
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
