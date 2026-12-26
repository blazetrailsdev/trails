import "../constants.scaffold-template-base.generated.js";
import {
  dasherize,
  include,
  pluralize,
  singularize,
  underscore,
  type Included,
} from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import {
  Error,
  ModelHelpers,
  ResourceHelpers,
  type GeneratorConfig,
  type GeneratorOptions,
  type ModelHelpersOptions,
} from "@blazetrails/trailties/generators";
import { ControllerTemplateBase } from "./controller-template-base.js";

export interface ScaffoldTemplateBase
  extends Included<typeof ResourceHelpers>, Included<typeof ModelHelpers> {}

export class ScaffoldTemplateBase extends ControllerTemplateBase {
  static {
    Object.defineProperty(this, "name", {
      value: "InertiaRails::Generators::ScaffoldTemplateBase",
    });
    include(this, ResourceHelpers);

    this.removeArgument("actions");

    this.argument("attributes", { type: "array", default: [], banner: "field:type field:type" });
  }

  /** @internal */
  declare controllerName: string;
  /** @internal */
  declare controllerFileName: string;
  /** @internal */
  declare _controllerClassPath: string[];
  /** @noRailsEquivalent PERMANENT */
  declare options: GeneratorOptions &
    ModelHelpersOptions & { modelName?: string; frontendFramework?: string; typescript?: boolean };

  /**
   * @inlinedFrom Rails::Generators::ModelHelpers#initialize rails/v8.1.4.1/railties/lib/rails/generators/model_helpers.rb:26-45
   * @inlinedFrom Rails::Generators::ResourceHelpers#initialize rails/v8.1.4.1/railties/lib/rails/generators/resource_helpers.rb:17-26
   */
  constructor(args: unknown[] = [], localOptions: unknown = {}, config: GeneratorConfig = {}) {
    super(args, localOptions, config);
    const controllerName = this.name;
    if (this.options.modelName != null) {
      this.name = this.options.modelName;
      this.assignNamesBang(this.name);
    }

    this.assignControllerNamesBang(pluralize(controllerName));

    if (this.isPluralModelName(this.name) && !this.options.forcePlural) {
      const singular = singularize(this.name);
      if (!ModelHelpers.skipWarn) {
        this.say(format(ModelHelpers.PLURAL_MODEL_NAME_WARN_MESSAGE, this.name, singular));
      }
      this.name = args[0] = singular;
      this.assignNamesBang(this.name);
    }
    if (this.isInflectionImpossible(this.name)) {
      const option1 = underscore(singularize(this.name));
      const option2 = singularize(underscore(pluralize(this.name)));
      throw new Error(
        format(ModelHelpers.INFLECTION_IMPOSSIBLE_ERROR_MESSAGE, this.name, option1, option2),
      );
    }
    if (this.isIrregularModelName(this.name) && !ModelHelpers.skipWarn) {
      this.say(format(ModelHelpers.IRREGULAR_MODEL_NAME_WARN_MESSAGE, pluralize(this.name)));
    }
    ModelHelpers.skipWarn = true;
  }

  /** @inventedArm dasherize — PERMANENT */
  override async copyViewFiles(): Promise<void> {
    for (const view of this.availableViews()) {
      await this.template(
        `${this.frontendFramework()}/${view}.${this.templateExtension()}`,
        File.join(this.basePath(), `${view}.${this.extension()}`),
      );
    }

    await this.template(
      `${this.frontendFramework()}/${this.partialName()}.${this.templateExtension()}`,
      File.join(this.basePath(), `${dasherize(this.singularName())}.${this.extension()}`),
    );

    if (this.isTypescript())
      await this.template(
        `${this.frontendFramework()}/types.ts`,
        File.join(this.basePath(), "types.ts"),
      );
  }

  /** @internal */
  inertiaBasePath = (): string =>
    [...this.controllerClassPath(), this.controllerFileName].join("/");

  /** @internal */
  protected templateExtension(): string {
    if (!this.isTypescript()) return this.extension();
    if (this.frontendFramework() === "react") return "tsx";

    return `ts.${this.extension()}`;
  }

  /** @internal */
  protected availableViews(): string[] {
    return ["index", "edit", "show", "new", "form"];
  }

  /** @internal */
  protected partialName(): string {
    return "one";
  }
}
