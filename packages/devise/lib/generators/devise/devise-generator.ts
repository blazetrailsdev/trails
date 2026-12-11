/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Rails::Generators::ResourceHelpers` (`devise_generator.rb:8`); the class/interface merge is how a mixin surfaces on the type side. */
import "../../constants.devise-devise-generator.generated.js";
import {
  include,
  pluralize,
  singularize,
  underscore,
  type Included,
} from "@blazetrails/activesupport";
import { Error, ModelHelpers, NamedBase, ResourceHelpers } from "@blazetrails/trailties/generators";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { File } from "@blazetrails/ruby-compat/file";

type Options = { routes?: boolean; modelName?: string; forcePlural?: boolean };

const __dir__ = import.meta.dirname;

export interface DeviseGenerator
  extends Included<typeof ResourceHelpers>, Included<typeof ModelHelpers> {}

export class DeviseGenerator extends NamedBase {
  /** @internal */
  declare controllerName: string;
  /** @internal */
  declare controllerFileName: string;
  /** @internal */
  declare _controllerClassPath: string[];

  static {
    Object.defineProperty(this, "name", { value: "Devise::Generators::DeviseGenerator" });
    this.namespace("devise");
    this.sourceRoot(File.expandPath("../templates", __dir__));
    this.hookFor("orm", { required: true });
    this.classOption("routes", { desc: "Generate routes", type: "boolean", default: true });
    this.methodAdded("addDeviseRoutes");
  }

  /**
   * @inlinedFrom Rails::Generators::ModelHelpers#initialize rails/v8.1.4.1/railties/lib/rails/generators/model_helpers.rb:26-45
   * @inlinedFrom Rails::Generators::ResourceHelpers#initialize rails/v8.1.4.1/railties/lib/rails/generators/resource_helpers.rb:17-26
   */
  constructor(
    args: unknown[] = [],
    localOptions: unknown = {},
    config: ConstructorParameters<typeof NamedBase>[2] = {},
  ) {
    super(args, localOptions, config);
    const controllerName = this.name;
    if ((this.options as Options).modelName != null) {
      this.name = (this.options as Options).modelName!;
      this.assignNamesBang(this.name);
    }

    this.assignControllerNamesBang(pluralize(controllerName));

    if (this.isPluralModelName(this.name) && !(this.options as Options).forcePlural) {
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

  async addDeviseRoutes(): Promise<void> {
    let deviseRoute = `this.deviseFor("${this.pluralName()}"`;
    const options: string[] = [];
    if (this.className().includes("::")) options.push(`className: "${this.className()}"`);
    if (!(this.options as Options).routes) options.push(`skip: "all"`);
    if (options.length > 0) deviseRoute += `, { ${options.join(", ")} }`;
    deviseRoute += ");";
    await this.route(deviseRoute);
  }
}

include(DeviseGenerator, ResourceHelpers);
await DeviseGenerator.desc(
  "Generates a model with the given NAME (if one does not exist) with devise " +
    "configuration plus a migration file and devise routes.",
);
