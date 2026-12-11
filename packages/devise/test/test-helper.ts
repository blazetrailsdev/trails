import { afterAll } from "vitest";
import { ActiveRecord, Base } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { I18n, Logger, TopLevel, setTrailsRoot } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

const configurations = Base.configurations();
Trails.env = "test";

await import("@blazetrails/actionpack/testing");
await import("./trails-app/config/environment.js");
Trails.logger = new Logger(null);
setTrailsRoot(TopLevel.Trails!.root()!.toString());
await import("./trails-app/app/controllers/application-with-fake-engine.js");
await import("./trails-app/app/controllers/admins/sessions-controller.js");
await import("./trails-app/app/controllers/publisher/registrations-controller.js");
await import("./trails-app/app/controllers/publisher/sessions-controller.js");
await import("./trails-app/app/controllers/home-controller.js");
await import("./trails-app/app/controllers/streaming-controller.js");
await import("./trails-app/app/controllers/users-controller.js");

DatabaseTasks.root = TopLevel.Trails!.root()!.toString();
await DatabaseTasks.purge(
  Base.configurations().configsFor({
    envName: String(ActiveRecord.ConnectionHandling.DEFAULT_ENV()),
    name: "primary",
  })!,
);
await Base.establishConnection();
await import("./orm/active-record.js");

I18n.loadPath().push(...(await Dir.globAsync(`${import.meta.dirname}/support/locale/*.yml`)));
await I18n.preloadTranslationFiles();

afterAll(async () => {
  await Base.establishConnection(configurations.configsFor({ envName: "arunit", name: "primary" }));
  Base.configurations(configurations);
});
