import "../constants.plugin.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { Base } from "../command/base.js";
import { PluginGenerator } from "../generators/trails/plugin/plugin-generator.js";

export class PluginCommand extends Base {
  static {
    this.hideCommandBang();

    this.bin = "trails";

    this.methodAdded("help");

    this.classOption("rc", {
      type: "string",
      default: File.join("~", ".trailsrc"),
      desc: "Initialize the plugin command with previous defaults. Uses .trailsrc in your home directory by default.",
    });

    this.classOption("noRc", { desc: "Skip evaluating .trailsrc." });

    this.methodAdded("perform");
  }

  async help(): Promise<void> {
    await this.runPluginGenerator(["--help"]);
  }

  static banner(..._rest: unknown[]): string {
    return `${this.executable()} new [options]`;
  }

  async perform(type: string | null = null, ...pluginArgs: string[]): Promise<void> {
    if (type != null) {
      if (type !== "new") {
        this.error(`'${type}' is not a valid plugin subcommand. Valid subcommand: new.`);
        this.error(`Run '${(this.constructor as typeof PluginCommand).executable()} -h' for help.`);
        exit(1);
      }
    } else {
      pluginArgs.push("--help");
    }

    if (!this.options.hasKey("noRc")) {
      const railsrc = File.expandPath(this.options.rc as string);

      if (await File.isExistAsync(railsrc)) {
        const extraArgs = (await File.readAsync(railsrc))
          .split(/\n+/)
          .flatMap((line) => line.split(/\s+/).filter((arg) => arg !== ""));
        this.say(`Using ${extraArgs.join(" ")} from ${railsrc}`);
        pluginArgs.splice(1, 0, ...extraArgs);
      }
    }

    await this.runPluginGenerator(pluginArgs);
  }

  /** @internal */
  private async runPluginGenerator(pluginArgs: string[]): Promise<void> {
    await PluginGenerator.start(pluginArgs);
  }
}
