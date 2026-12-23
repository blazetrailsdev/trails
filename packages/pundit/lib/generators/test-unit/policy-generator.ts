import "../../constants.test-unit-policy-generator.generated.js";
import { dasherize, underscore } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { NamedBase } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class PolicyGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", { value: "TestUnit::Generators::PolicyGenerator" });
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.methodAdded("createPolicyTest");
  }

  /** @missingRailsArgs template — PERMANENT */
  async createPolicyTest(): Promise<void> {
    await this.template(
      "policy_test.ts.tt",
      File.join(
        "test/policies",
        ...this.classPath(),
        `${dasherize(underscore(this.fileName))}-policy.test${this.ext()}`,
      ),
    );
  }
}
