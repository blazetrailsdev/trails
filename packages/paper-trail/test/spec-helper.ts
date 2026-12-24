import "@blazetrails/vitest-matchers";
import { afterAll } from "vitest";
import { Base, Migration } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { TopLevel, setTrailsRoot } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import { fixtures } from "../../activerecord/test/support/use-fixtures.js";

const configurations = Base.configurations();
Trails.env = "test";

await import("@blazetrails/actionpack/testing");
await import("./dummy-app/config/environment.js");
setTrailsRoot(TopLevel.Trails!.root()!.toString());

DatabaseTasks.root = TopLevel.Trails!.root()!.toString();
await DatabaseTasks.create(Base.configurations().configsFor({ envName: "test", name: "primary" })!);
await Base.establishConnection();
await import("@blazetrails/trailties/test-help");

Migration.verbose = false;
Base.logger = null;

const { PaperTrailSpecMigrator } = await import("./support/paper-trail-spec-migrator.js");
await new PaperTrailSpecMigrator().migrate();

await import("@blazetrails/paper-trail/vitest");

afterAll(async () => {
  await Base.establishConnection(configurations.configsFor({ envName: "arunit", name: "primary" }));
  Base.configurations(configurations);
});

export function useTransactionalFixtures(): void {
  fixtures({});
}
