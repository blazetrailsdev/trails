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

  async createPolicySpec(): Promise<void> {
    await this.template(
      "policy_spec.ts.tt",
      File.join(
        "spec/policies",
        ...this.classPath().map((dir) => dasherize(dir)),
        `${dasherize(underscore(this.fileName))}-policy.spec${this.ext()}`,
      ),
    );
    this.say(
      'Vitest runs this file once test.include in vite.config.ts lists "spec/**/*.spec.ts".',
    );
  }
}
