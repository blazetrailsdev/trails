import { classModule } from "@blazetrails/ruby-compat/class-module";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { linkFrameworkPackages } from "../generators/generators-test-helper.js";
import { TRAILS_FRAMEWORK_ROOT } from "./isolation/paths.js";

export class PluginHelpers {
  static readonly [classModule] = true;

  async generatePlugin(pluginPath: string, ...args: string[]): Promise<void> {
    await rbFSystem(
      "node",
      File.join(TRAILS_FRAMEWORK_ROOT, "packages/trailties/bin/trails.js"),
      "plugin",
      "new",
      pluginPath,
      ...args,
      { out: "/dev/null", exception: true },
    );
    await this.preparePlugin(pluginPath);
  }

  /** @missingRailsCall inPluginContext — PERMANENT */
  async preparePlugin(pluginPath: string): Promise<void> {
    const gemspecPath = `${pluginPath}/package.json`;
    const gemspec = (await File.readAsync(gemspecPath)).replace(
      /"TODO.*"/g,
      JSON.stringify("http://example.com"),
    );
    await File.writeAsync(gemspecPath, gemspec);

    const vitestConfigPath = `${pluginPath}/vitest.config.ts`;
    if (await File.isExistAsync(vitestConfigPath)) {
      const vitestConfig = await File.readAsync(vitestConfigPath);
      const fileParallelism = /^ +fileParallelism: false,$/m;
      if (!fileParallelism.test(vitestConfig)) {
        throw new RuntimeError(`fileParallelism not found in ${vitestConfigPath}`);
      }
      await File.writeAsync(
        vitestConfigPath,
        vitestConfig.replace(
          fileParallelism,
          "    server: { deps: { external: [/\\/packages\\/[^/]+\\/dist\\//] } },\n$&",
        ),
      );
    }

    await linkFrameworkPackages(pluginPath);
    const { devDependencies = {} } = JSON.parse(gemspec) as { devDependencies?: object };
    for (const name of Object.keys(devDependencies)) {
      if (!name.startsWith("@blazetrails/")) continue;
      await FileUtils.lnSfAsync(
        File.join(TRAILS_FRAMEWORK_ROOT, "packages", File.basename(name)),
        `${pluginPath}/node_modules/@blazetrails`,
      );
    }
    for (const name of [
      "node_modules/vitest",
      "node_modules/vite",
      "packages/vite-trails/node_modules/vite-plugin-ruby",
      "packages/trailties/node_modules/@types/node",
    ]) {
      const target = `${pluginPath}/${name.slice(name.indexOf("node_modules/"))}`;
      await FileUtils.mkdirPAsync(File.dirname(target));
      await FileUtils.lnSfAsync(File.join(TRAILS_FRAMEWORK_ROOT, name), target);
    }
    await FileUtils.mkdirPAsync(`${pluginPath}/node_modules/.bin`);
    await FileUtils.lnSfAsync(
      File.join(TRAILS_FRAMEWORK_ROOT, "node_modules/.bin/vitest"),
      `${pluginPath}/node_modules/.bin/vitest`,
    );
  }

  async inPluginContext<T>(pluginPath: string, block: () => T | Promise<T>): Promise<T> {
    const deleteCiEnv = async (): Promise<T> => {
      if (ENV["BUILDKITE"] != null) setEnv("CI", undefined);
      return block();
    };
    return Dir.chdir(pluginPath, deleteCiEnv);
  }

  async withNewPlugin<T>(
    pluginPath: string,
    ...args: [...string[], () => T | Promise<T>]
  ): Promise<T> {
    const block = args.pop() as () => T | Promise<T>;
    await this.generatePlugin(pluginPath, ...(args as string[]));
    return this.inPluginContext(pluginPath, block);
  }
}
