import { DSL, Task } from "@blazetrails/rake";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { block } from "@blazetrails/ruby-compat/hash";
import { ViteAssets } from "@blazetrails/vite-assets";

await ViteAssets.installTasks();
if (
  await File.isExistAsync(
    File.join(Dir.pwd(), "node_modules", ViteAssets.FRAMEWORK_PACKAGES["trails"], "package.json"),
  )
)
  (await Task.get("vite:verify_install")).enhance(["environment"]);

DSL.namespace("vite", () => {
  DSL.desc("Install Vite, its binstub and a sample entrypoint");
  DSL.task(
    "install",
    block(async () => {
      const { CLI } = await import("@blazetrails/vite-assets/cli.js");
      await import("../cli.js");
      const root = Dir.pwd();
      await FileUtils.mkdirPAsync(File.join(root, "app/javascript"));
      await new CLI.Install().call();

      const config = File.join(root, "vite.config.ts");
      const source = await File.readAsync(config);
      if (source.includes("vite-plugin-ruby")) return;
      await File.writeAsync(
        config,
        source
          .replace(/^(?=import )/m, `import RubyPlugin from "vite-plugin-ruby";\n`)
          .replace("plugins: [", "plugins: [RubyPlugin(), "),
      );
    }),
  );
});
