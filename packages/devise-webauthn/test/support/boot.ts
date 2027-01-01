import { afterAll } from "vitest";
import { ActiveRecord, Base, Migration } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { Logger, TopLevel, setTrailsRoot } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

export async function boot(environment: () => Promise<unknown>): Promise<void> {
  const configurations = Base.configurations();
  Trails.env = "test";
  await environment();
  Trails.logger = new Logger(null);
  Base.logger = new Logger(null);
  setTrailsRoot(TopLevel.Trails!.root()!.toString());

  DatabaseTasks.root = TopLevel.Trails!.root()!.toString();
  await DatabaseTasks.purge(
    Base.configurations().configsFor({
      envName: String(ActiveRecord.ConnectionHandling.DEFAULT_ENV()),
      name: "primary",
    })!,
  );
  Migration.verbose = false;
  await Base.establishConnection();
  await import("../internal/db/schema.js");

  await Trails.application!.routesReloader().executeUnlessLoaded();

  afterAll(async () => {
    await Base.establishConnection(
      configurations.configsFor({ envName: "arunit", name: "primary" }),
    );
    Base.configurations(configurations);
  });
}
