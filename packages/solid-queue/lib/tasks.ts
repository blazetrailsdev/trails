import { DSL } from "@blazetrails/rake";
import { block } from "@blazetrails/ruby-compat/hash";
import { SystemExit } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "@blazetrails/trailties";
import { Configuration } from "./configuration.js";
import { Supervisor } from "./supervisor.js";

DSL.namespace("solid-queue", () => {
  DSL.desc("Install Solid Queue");
  DSL.task(
    "install",
    block(async () => {
      await Trails.Command!.invoke("generate", ["solid-queue:install"]);
    }),
  );

  DSL.desc("Copy any new Solid Queue migrations to the application");
  DSL.task(
    "update",
    block(async () => {
      await Trails.Command!.invoke("generate", ["solid-queue:update"]);
    }),
  );

  DSL.desc("start solid_queue supervisor to dispatch and process jobs");
  DSL.task(
    { start: "environment" },
    block(async () => {
      await Supervisor.start();
    }),
  );

  DSL.desc(
    "validate the Solid Queue configuration for the current Rails env without starting any process",
  );
  DSL.task(
    { check: "environment" },
    block(async () => {
      const configuration = new Configuration();
      if (!(await configuration.check())) throw new SystemExit(1);
    }),
  );
});
