import "../constants.controller-template-base.generated.js";
import { dasherize, include, underscore, type Included } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { NamedBase, type GeneratorOptions } from "@blazetrails/trailties/generators";
import { Helper } from "./helper.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ControllerTemplateBase extends Included<typeof Helper> {}

export class ControllerTemplateBase extends NamedBase {
  static {
    Object.defineProperty(this, "name", {
      value: "InertiaRails::Generators::ControllerTemplateBase",
    });
    include(this, Helper);

    this.classOption("frontendFramework", {
      desc: "Frontend framework to generate the views for (defaults to the one detected in package.json).",
    });

    this.classOption("typescript", {
      type: "boolean",
      desc: "Whether to use TypeScript",
      default: Helper.usesTypescript(),
    });

    this.argument("actions", { type: "array", default: [], banner: "action action" });

    this.methodAdded("emptyViewsDir");
    this.methodAdded("copyViewFiles");
  }

  /** @noRailsEquivalent PERMANENT */
  declare options: GeneratorOptions & { frontendFramework?: string; typescript?: boolean };
  /** @noRailsEquivalent PERMANENT */
  declare actions: string[];
  /** @internal */
  _action?: string;
  /** @internal */
  _path?: string;

  async emptyViewsDir(): Promise<void> {
    await this.emptyDirectory(this.basePath());
  }

  /** @inventedArm dasherize — PERMANENT */
  async copyViewFiles(): Promise<void> {
    for (const action of this.actions) {
      this._action = action;
      this._path = File.join(
        this.basePath(),
        `${dasherize(underscore(action))}.${this.extension()}`,
      );
      await this.template(
        `${this.frontendFramework()}/${this.templateFilename()}.${this.extension()}`,
        this._path,
      );
    }
  }

  /** @internal */
  protected frontendFramework(): string {
    return this.options.frontendFramework ?? Helper.guessTheDefaultFramework();
  }

  /** @internal */
  protected basePath(): string {
    return File.join(this.pagesPath(), this.inertiaBasePath());
  }

  /** @internal */
  protected templateFilename(): string {
    return "view";
  }

  /** @internal */
  protected pagesPath(): string {
    return `${this.rootPath()}/pages`;
  }

  /** @internal */
  protected rootPath(): string {
    return constDefined(TopLevel, "ViteAssets")
      ? (constGet(TopLevel, "ViteAssets") as { config(): { sourceCodeDir: string } }).config()
          .sourceCodeDir
      : "app/frontend";
  }

  /** @internal */
  protected extension(): string {
    switch (this.frontendFramework()) {
      case "react":
        return this.isTypescript() ? "tsx" : "jsx";
      case "vue":
        return "vue";
      case "svelte":
        return "svelte";
      default:
        throw new ArgumentError(`Unknown frontend framework: ${this.frontendFramework()}`);
    }
  }

  /** @internal */
  protected isTypescript(): boolean | undefined {
    return this.options.typescript;
  }
}
