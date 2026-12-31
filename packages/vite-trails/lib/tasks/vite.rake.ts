import { DSL, Task } from "@blazetrails/rake";
import { block } from "@blazetrails/ruby-compat/hash";
import { ViteAssets } from "@blazetrails/vite-assets";

await ViteAssets.installTasks();
if ((await ViteAssets.loadedSpec(ViteAssets.FRAMEWORK_PACKAGES["trails"])) !== null)
  (await Task.get("vite:verify-install")).enhance(["environment"]);

DSL.namespace("vite", () => {
  DSL.desc("Install Vite, its binstub and a sample entrypoint");
  DSL.task(
    "install",
    block(async () => {
      const { CLI } = await import("@blazetrails/vite-assets/cli.js");
      await import("../cli.js");
      await new CLI.Install().call();
    }),
  );
});
