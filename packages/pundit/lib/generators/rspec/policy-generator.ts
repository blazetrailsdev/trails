import "../../constants.rspec-policy-generator.generated.js";
import { dasherize, underscore } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { NamedBase } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class PolicyGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", { value: "Rspec::Generators::PolicyGenerator" });
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.methodAdded("createPolicySpec");
  }

  /** @missingRailsArgs template — PERMANENT */
  async createPolicySpec(): Promise<void> {
    await this.template(
      "policy_spec.ts.tt",
      File.join(
        "spec/policies",
        ...this.classPath(),
        `${dasherize(underscore(this.fileName))}-policy.spec${this.ext()}`,
      ),
    );
    this.say(
      'Vitest runs this file once test.include in vite.config.ts lists "spec/**/*.spec.ts".',
    );
  }

  /** @noRailsEquivalent PERMANENT */
  protected helperPath(): string {
    const up = "../".repeat(this.classPath().length + 1);
    for (const helper of ["trails-helper", "spec-helper"]) {
      if (File.isExist(File.join(this.destinationRoot, "spec", `${helper}${this.ext()}`))) {
        return `${up}${helper}${this.ext()}`;
      }
    }
    return `${up}../test/test-helper${this.ext()}`;
  }
}
