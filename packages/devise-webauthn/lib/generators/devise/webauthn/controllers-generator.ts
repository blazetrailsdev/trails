import "../../../constants.devise-webauthn-controllers-generator.generated.js";
import { camelize, isBlank } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { Base } from "@blazetrails/trailties/generators";

const __dir__ = import.meta.dirname;

export class ControllersGenerator extends Base {
  static readonly CONTROLLERS = Object.freeze([
    "passkeys",
    "second-factor-webauthn-credentials",
    "two-factor-authentications",
    "passkey-authentication-options",
    "passkey-registration-options",
    "security-key-authentication-options",
    "security-key-registration-options",
  ]);

  /** @internal */
  protected _scopePrefix?: string;

  static {
    Object.defineProperty(this, "name", { value: "Devise::Webauthn::ControllersGenerator" });
    this.sourceRoot(File.expandPath("templates/controllers", __dir__));
    this.argument("scope", {
      required: true,
      desc: "The scope to create controllers in, e.g. users, admins",
    });
    this.classOption("controllers", {
      aliases: "-c",
      type: "array",
      desc: `Select specific controllers to generate (${ControllersGenerator.CONTROLLERS.join(", ")})`,
    });
    this.methodAdded("createControllers");
    this.methodAdded("showReadme");
  }

  async createControllers(): Promise<void> {
    const scope = (this as this & { scope: string }).scope;
    this._scopePrefix = isBlank(scope) ? "" : `${camelize(scope)}::`;
    const controllers =
      (this.options as { controllers?: string[] }).controllers ?? ControllersGenerator.CONTROLLERS;
    for (const name of controllers) {
      await this.template(
        `${name}-controller.ts`,
        `app/controllers/${scope}/${name}-controller${this.ext()}`,
      );
    }
  }

  async showReadme(): Promise<void> {
    if (this.behavior === "invoke") await this.readme("README");
  }
}

await ControllersGenerator.desc(
  "Create inherited Devise::Webauthn controllers in your app/controllers folder.",
);
