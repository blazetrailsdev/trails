import { afterAll } from "vitest";
import { ActionController } from "@blazetrails/actionpack";
import { ActiveRecord, Base, Migration, Migrator } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { Logger, setTrailsRoot, TopLevel } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { Trails } from "@blazetrails/trailties";

const configurations = Base.configurations();
Trails.env = "test";
await import("./dummy/config/environment.js");
export const app = Trails.application!;
Trails.logger = new Logger(null);
setTrailsRoot(TopLevel.Trails!.root()!.toString());

DatabaseTasks.root = TopLevel.Trails!.root()!.toString();

await DatabaseTasks.purge(
  Base.configurations().configsFor({
    envName: String(ActiveRecord.ConnectionHandling.DEFAULT_ENV()),
    name: "primary",
  })!,
);

Migration.verbose = false;
Migrator.migrationsPaths = [File.expandPath("dummy/db/migrate", import.meta.dirname)];
await Base.establishConnection();
await Base.connectionPool().migrationContext.migrate();
await Migration.maintainTestSchemaBang();

ActionController.Base.prependViewPath([File.expandPath("dummy/app/views", import.meta.dirname)]);

afterAll(async () => {
  await Base.establishConnection(configurations.configsFor({ envName: "arunit", name: "primary" }));
  Base.configurations(configurations);
});
