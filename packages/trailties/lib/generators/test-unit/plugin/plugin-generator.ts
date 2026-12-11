import "../../../constants.test-unit-plugin-plugin-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "../../test-unit.js";

const __dir__ = import.meta.dirname;

/** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips-remainder */
export class PluginGenerator extends Base {
  static {
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.checkClassCollision({ suffix: "Test" });
    this.methodAdded("createTestFiles");
  }

  async createTestFiles(): Promise<void> {
    await this.directory(".", "test");
  }
}

Object.defineProperty(PluginGenerator, "name", { value: "TestUnit::Generators::PluginGenerator" });
