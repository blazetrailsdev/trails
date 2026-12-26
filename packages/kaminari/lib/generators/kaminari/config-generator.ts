import "../../constants.kaminari-config-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class ConfigGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Kaminari::Generators::ConfigGenerator" });
    this.sourceRoot(File.expandPath(File.join(__dir__, "templates")));
    this.methodAdded("copyConfigFile");
  }

  /** @missingRailsArgs template — PERMANENT */
  async copyConfigFile(): Promise<void> {
    await this.template("kaminari-config.ts", "config/initializers/kaminari-config.ts");
  }
}

await ConfigGenerator.desc(`Description:
    Copies Kaminari configuration file to your application's initializer directory.
`);
