import "../../../constants.inertia-scaffold-controller-scaffold-controller-generator.generated.js";
import {
  dasherize,
  include,
  pluralize,
  singularize,
  underscore,
  type Included,
} from "@blazetrails/activesupport";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { GeneratorClass } from "@blazetrails/trailties/generators";
import {
  Error,
  ModelHelpers,
  NamedBase,
  ResourceHelpers,
  type Base,
  type GeneratorConfig,
  type GeneratorOptions,
  type ModelHelpersOptions,
} from "@blazetrails/trailties/generators";
import { Helper } from "../../helper.js";

export interface ScaffoldControllerGenerator
  extends
    Included<typeof Helper>,
    Included<typeof ResourceHelpers>,
    Included<typeof ModelHelpers> {}

type Options = GeneratorOptions &
  ModelHelpersOptions & { modelName?: string; skipRoutes?: boolean; orm?: string };

export class ScaffoldControllerGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", {
      value: "Inertia::Generators::ScaffoldControllerGenerator",
    });
    include(this, Helper);
    include(this, ResourceHelpers);

    this.sourceRoot(File.expandPath("./templates", import.meta.dirname));

    this.checkClassCollision({ suffix: "Controller" });

    this.classOption("helper", { type: "boolean" });
    this.classOption("orm", {
      banner: "NAME",
      type: "string",
      required: true,
      desc: "ORM to generate the controller for",
    });

    this.classOption("skipRoutes", {
      type: "boolean",
      desc: "Don't add routes to config/routes.rb.",
    });

    this.argument("attributes", { type: "array", default: [], banner: "field:type field:type" });

    this.methodAdded("createControllerFiles");

    this.hookFor("inertiaTemplates", {
      as: "scaffold",
      required: true,
      default: Helper.guessInertiaTemplate(),
    });

    this.hookFor(
      "resourceRoute",
      { in: "trails", required: true },
      function (this: Base, route: GeneratorClass) {
        if (!(this.options as Options).skipRoutes) return this.invoke(route);
      },
    );

    this.hookFor("testFramework", { in: "trails", as: "scaffold" });

    this.hookFor(
      "helper",
      { in: "trails", as: "scaffold" },
      function (this: Base, invoked: GeneratorClass) {
        return this.invoke(invoked, [(this as ScaffoldControllerGenerator).controllerName]);
      },
    );
  }

  /** @internal */
  declare controllerName: string;
  /** @internal */
  declare controllerFileName: string;
  /** @internal */
  declare _controllerClassPath: string[];
  /** @noRailsEquivalent PERMANENT */
  declare options: Options;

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

  async createControllerFiles(): Promise<void> {
    await this.template(
      "controller.ts",
      File.join(
        "app/controllers",
        ...this.controllerClassPath().map((dir) => dasherize(dir)),
        `${dasherize(this.controllerFileName)}-controller${this.ext()}`,
      ),
    );
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  private permittedParams(): string {
    const [attachments, others] = partition(this.attributesNames(), (name) =>
      this.isAttachments(name),
    );
    const params = others.map((name) => `"${name}"`);
    if (attachments.length > 0)
      params.push(`{ ${attachments.map((name) => `${name}: []`).join(", ")} }`);
    return params.join(", ");
  }

  /** @internal */
  private isAttachments(name: string): boolean | undefined {
    const attribute = this.attributes.find((attr) => attr.name === name);
    return attribute?.attachments();
  }

  /** @internal */
  private parentController(): string {
    return constDefined(TopLevel, "InertiaController")
      ? "InertiaController"
      : "ApplicationController";
  }
}
