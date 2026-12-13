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
      const { dependencies, devDependencies } = JSON.parse(
        await File.readAsync(File.join(root, "package.json")),
      );
      const declared = Object.keys({ ...dependencies, ...devDependencies });
      const Install = class extends CLI.Install {
        protected override jsDependencies(): string[] {
          return super
            .jsDependencies()
            .filter((dep) => !declared.includes(dep.slice(0, dep.lastIndexOf("@"))));
        }

        protected override async installJsPackages(deps: string): Promise<void> {
          if (deps !== "") await super.installJsPackages(deps);
        }
      };
      await new Install().call();

      const application = File.join(root, "config/application.ts");
      if (await File.isExistAsync(application)) {
        const body = await File.readAsync(application);
        if (!body.includes(`"@blazetrails/vite-trails"`))
          await File.writeAsync(
            application,
            body.replace(
              /^import [^\n]*;\n(?![^]*^import )/m,
              `$&import type {} from "@blazetrails/vite-trails";\n`,
            ),
          );
      }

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
