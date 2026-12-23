import "../../../constants.pundit-install-install-generator.generated.js";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class InstallGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Pundit::Generators::InstallGenerator" });
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.methodAdded("copyApplicationPolicy");
  }

  async copyApplicationPolicy(): Promise<void> {
    await this.template("application_policy.ts.tt", `app/policies/application-policy${this.ext()}`);
  }
}
