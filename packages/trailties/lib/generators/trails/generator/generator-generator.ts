import "../../../constants.trails-generator-generator-generator.generated.js";
import { dasherize, type GeneratorOptions } from "../../base.js";
import { File } from "@blazetrails/ruby-compat/file";
import { NamedBase } from "../../named-base.js";

export interface GeneratorGeneratorOptions extends GeneratorOptions {
  namespace?: boolean;
}

export class GeneratorGenerator extends NamedBase {
  declare options: GeneratorGeneratorOptions;

  static {
    this.checkClassCollision({ suffix: "Generator" });

    this.classOption("namespace", {
      type: "boolean",
      default: true,
      desc: "Namespace generator under lib/generators/name",
    });

    this.methodAdded("createGeneratorFiles");
    this.hookFor("testFramework");
  }

  async createGeneratorFiles(): Promise<void> {
    await this.directory(".", this.generatorDir());
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  protected dasherizedFileName(): string {
    return dasherize(this.fileName);
  }

  /** @internal */
  private generatorDir(): string {
    if (this.options.namespace) {
      return File.join(
        "lib",
        "generators",
        ...this.regularClassPath().map((dir) => dasherize(dir)),
        this.dasherizedFileName(),
      );
    } else {
      return File.join(
        "lib",
        "generators",
        ...this.regularClassPath().map((dir) => dasherize(dir)),
      );
    }
  }
}

Object.defineProperty(GeneratorGenerator, "name", {
  value: "Trails::Generators::GeneratorGenerator",
});
