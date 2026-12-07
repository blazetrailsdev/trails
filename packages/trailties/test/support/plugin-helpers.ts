import { classModule } from "@blazetrails/ruby-compat/class-module";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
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

  /**
   * @inventedArm writeAsync — PERMANENT
   * @missingRailsCall inPluginContext — PERMANENT
   */
  async preparePlugin(pluginPath: string): Promise<void> {
    const gemspecPath = `${pluginPath}/package.json`;
    const gemspec = (await File.readAsync(gemspecPath)).replace(
      /"TODO.*"/g,
      JSON.stringify("http://example.com"),
    );
    await File.writeAsync(gemspecPath, gemspec);

    await File.writeAsync(`${pluginPath}/vitest.config.ts`, "export default {};\n");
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
