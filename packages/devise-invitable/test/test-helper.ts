import { afterAll } from "vitest";
import { ActionMailer } from "@blazetrails/actionmailer";
import { ActiveRecord, Base } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { Logger, TopLevel, setTrailsRoot } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

const configurations = Base.configurations();
Trails.env = "test";

await import("@blazetrails/actionpack/testing");
await import("./trails-app/config/environment.js");
Trails.logger = new Logger(null);
setTrailsRoot(TopLevel.Trails!.root()!.toString());

DatabaseTasks.root = TopLevel.Trails!.root()!.toString();
await DatabaseTasks.create(
  Base.configurations().configsFor({
    envName: String(ActiveRecord.ConnectionHandling.DEFAULT_ENV()),
    name: "primary",
  })!,
);
await Base.establishConnection();
await import("@blazetrails/trailties/test-help");
await import("./orm/active-record.js");

ActionMailer.Base.deliveryMethod = "test";
ActionMailer.Base.performDeliveries = true;
ActionMailer.Base.defaultUrlOptions = { host: "example.com" };

await Trails.application!.routesReloader().executeUnlessLoaded();

afterAll(async () => {
  await Base.establishConnection(configurations.configsFor({ envName: "arunit", name: "primary" }));
  Base.configurations(configurations);
});
