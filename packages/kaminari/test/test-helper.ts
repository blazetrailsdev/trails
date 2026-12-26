import type {} from "@blazetrails/vitest-matchers";
import { afterAll } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { Logger } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import "../lib/index.js";

const configurations = Base.configurations();
Trails.env = "test";

await import("@blazetrails/actionpack/testing");
await import("./fake-gem.js");
await import("./fake-app/trails-app.js");
Trails.logger = new Logger(null);

afterAll(async () => {
  await Base.establishConnection(configurations.configsFor({ envName: "arunit", name: "primary" }));
  Base.configurations(configurations);
});
