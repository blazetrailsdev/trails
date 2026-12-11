import "../../constants.devise-controllers-generator.generated.js";
import { camelize, isBlank, stripHeredoc } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/trailties/generators";
import { File } from "@blazetrails/ruby-compat/file";

const __dir__ = import.meta.dirname;

export class ControllersGenerator extends Base {
  static readonly CONTROLLERS = Object.freeze([
    "confirmations",
    "passwords",
    "registrations",
    "sessions",
    "unlocks",
    "omniauth-callbacks",
  ]);

  /** @internal */
  protected _scopePrefix?: string;

  static {
    Object.defineProperty(this, "name", { value: "Devise::Generators::ControllersGenerator" });
    this.sourceRoot(File.expandPath("../templates/controllers", __dir__));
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
    const scope = (this as unknown as { scope: string }).scope;
    this._scopePrefix = isBlank(scope) ? "" : camelize(scope) + "::";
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
  stripHeredoc(`        Create inherited Devise controllers in your app/controllers folder.

        Use -c to specify which controller you want to overwrite.
        If you do not specify a controller, all controllers will be created.
        For example:

          trails generate devise:controllers users -c=sessions

        This will create a controller class at app/controllers/users/sessions-controller.ts like this:

          export class SessionsController extends Devise.SessionsController {
            content...
          }
`),
);
