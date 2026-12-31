import { DSL, Task } from "@blazetrails/rake";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { block } from "@blazetrails/ruby-compat/hash";
import { ViteAssets } from "@blazetrails/vite-assets";

await ViteAssets.installTasks();
for (let dir = Dir.pwd(); ; dir = File.dirname(dir)) {
  const spec = File.join(dir, "node_modules", ViteAssets.FRAMEWORK_PACKAGES["trails"]);
  if (await File.isExistAsync(File.join(spec, "package.json"))) {
    (await Task.get("vite:verify-install")).enhance(["environment"]);
    break;
  }
  if (File.dirname(dir) === dir) break;
}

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
