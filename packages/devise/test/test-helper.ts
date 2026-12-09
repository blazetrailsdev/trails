import { afterAll } from "vitest";
import { ActiveRecord, Base, Migrator } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { I18n, Logger, TopLevel, setTrailsRoot } from "@blazetrails/activesupport";
import { Dir, File } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

const configurations = Base.configurations();
Trails.env = "test";

await import("./trails-app/config/environment.js");
Trails.logger = new Logger(null);
setTrailsRoot(TopLevel.Trails!.root()!.toString());
await import("./orm/active-record.js");
await import("./trails-app/app/controllers/application-with-fake-engine.js");
await import("../lib/app/controllers/devise/sessions-controller.js");
Trails.application!.reloadRoutesUnlessLoaded();

DatabaseTasks.root = TopLevel.Trails!.root()!.toString();
await DatabaseTasks.purge(
  Base.configurations().configsFor({
    envName: String(ActiveRecord.ConnectionHandling.DEFAULT_ENV()),
    name: "primary",
  })!,
);
Migrator.migrationsPaths = [File.expandPath("trails-app/db/migrate", import.meta.dirname)];
await Base.establishConnection();
await Base.connectionPool().migrationContext.migrate();

I18n.loadPath().push(...(await Dir.globAsync(`${import.meta.dirname}/support/locale/*.yml`)));
await I18n.preloadTranslationFiles();

afterAll(async () => {
  await Base.establishConnection(configurations.configsFor({ envName: "arunit", name: "primary" }));
  Base.configurations(configurations);
});
