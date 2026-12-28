import { DSL } from "@blazetrails/rake";
import { block } from "@blazetrails/ruby-compat/hash";
import { EmberCli } from "../ember-cli.js";

DSL.namespace("ember", () => {
  DSL.desc("Runs `ember build` for each App");
  DSL.task(
    { compile: "install" },
    block(async () => {
      await EmberCli.compileBang();
    }),
  );

  DSL.desc("Runs `ember test` for each App");
  DSL.task(
    { test: "environment" },
    block(async () => {
      await EmberCli.testBang();
    }),
  );

  DSL.desc("Installs each EmberCLI app's dependencies");
  DSL.task(
    { install: "environment" },
    block(async () => {
      await EmberCli.installDependenciesBang();
    }),
  );
});

if (!EmberCli.isSkip()) {
  DSL.task({ "assets:precompile": "ember:compile" });
}
