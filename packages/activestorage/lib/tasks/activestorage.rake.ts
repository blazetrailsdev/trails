import { DSL, Task } from "@blazetrails/rake";
import { File } from "@blazetrails/ruby-compat/file";
import { block } from "@blazetrails/ruby-compat/hash";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Engine } from "../engine.js";

await DSL.namespace("active-storage", async () => {
  (await Task.get("install:migrations")).clearComments();

  DSL.desc("Copy over the migration needed to the application");
  DSL.task(
    { install: "environment" },
    block(async () => {
      if (Task.isTaskDefined("active-storage:install:migrations")) {
        await (await Task.get("active-storage:install:migrations")).invoke();
      } else {
        await (await Task.get("app:active-storage:install:migrations")).invoke();
      }
    }),
  );

  DSL.task(
    { update: "environment" },
    block(async () => {
      setEnv(
        "MIGRATIONS_PATH",
        new Pathname(File.join(Engine.instance().root()!, "lib", "db", "update-migrate"))
          .relativePathFrom(Engine.instance().root()!)
          .toString(),
      );

      if (Task.isTaskDefined("active-storage:install")) {
        await (await Task.get("active-storage:install")).invoke();
      } else {
        await (await Task.get("app:active-storage:install")).invoke();
      }
    }),
  );
});
