import "../../../constants.pundit-policy-policy-generator.generated.js";
import { dasherize, underscore } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { NamedBase } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class PolicyGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", { value: "Pundit::Generators::PolicyGenerator" });
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.methodAdded("createPolicy");
    this.hookFor("testFramework");
  }

  /** @missingRailsArgs template — PERMANENT */
  async createPolicy(): Promise<void> {
    await this.template(
      "policy.ts.tt",
      File.join(
        "app/policies",
        ...this.classPath(),
        `${dasherize(underscore(this.fileName))}-policy${this.ext()}`,
      ),
    );
  }
}
