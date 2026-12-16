import "../../../constants.test-unit-authentication-authentication-generator.generated.js";
import { TopLevel } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { Base } from "../../base.js";

const __dir__ = import.meta.dirname;

export class AuthenticationGenerator extends Base {
  static {
    this.sourceRoot(File.expandPath("templates", __dir__));
    this.methodAdded("createUserTestFiles");
    this.methodAdded("createControllerTestFiles");
    this.methodAdded("createMailerPreviewFiles");
    this.methodAdded("createTestHelperFiles");
    this.methodAdded("configureTestHelper");
  }

  /** @missingRailsArgs template — PERMANENT */
  async createUserTestFiles(): Promise<void> {
    await this.template("test/fixtures/users.yml");
    await this.template("test/models/user.test.ts");
  }

  /** @missingRailsArgs template — PERMANENT */
  async createControllerTestFiles(): Promise<void> {
    await this.template("test/controllers/sessions-controller.test.ts");
    await this.template("test/controllers/passwords-controller.test.ts");
  }

  async createMailerPreviewFiles(): Promise<void> {
    if (constDefined(TopLevel, "ActionMailer::Railtie"))
      await this.template("test/mailers/previews/passwords-mailer-preview.ts");
  }

  async createTestHelperFiles(): Promise<void> {
    await this.template("test/test-helpers/session-test-helper.ts");
  }

  /** @missingRailsArgs inject_into_file — PERMANENT */
  async configureTestHelper(): Promise<void> {
    await this.injectIntoFile(
      "test/test-helper.ts",
      'await import("./test-helpers/session-test-helper.ts");\n',
      {
        after: 'await import("@blazetrails/trailties/test-help");\n',
      },
    );
  }
}

Object.defineProperty(AuthenticationGenerator, "name", {
  value: "TestUnit::Generators::AuthenticationGenerator",
});
