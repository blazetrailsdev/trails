/* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Rails::Generators::ResourceHelpers` (`devise_generator.rb:8`); the class/interface merge is how a mixin surfaces on the type side. */
import { include, pluralize, type Included } from "@blazetrails/activesupport";
import { NamedBase, ResourceHelpers } from "@blazetrails/trailties/generators";
import { File } from "@blazetrails/ruby-compat/file";

const __dir__ = import.meta.dirname;

export interface DeviseGenerator extends Included<typeof ResourceHelpers> {}

export class DeviseGenerator extends NamedBase {
  /** @internal */
  declare controllerName: string;
  /** @internal */
  declare controllerFileName: string;
  /** @internal */
  declare _controllerClassPath: string[];
  declare options: NamedBase["options"] & { routes?: boolean; modelName?: string };

  static {
    this.namespace("devise");
    this.sourceRoot(File.expandPath("../templates", __dir__));
    this.hookFor("orm", { required: true });
    this.classOption("routes", { desc: "Generate routes", type: "boolean", default: true });
    this.methodAdded("addDeviseRoutes");
  }

  /** @inlinedFrom Rails::Generators::ResourceHelpers#initialize rails/v8.1.4.1/railties/lib/rails/generators/resource_helpers.rb:17-26 */
  constructor(
    args: unknown[] = [],
    localOptions: unknown = {},
    config: ConstructorParameters<typeof NamedBase>[2] = {},
  ) {
    super(args, localOptions, config);
    const controllerName = this.name;
    if (this.options.modelName != null) {
      this.name = this.options.modelName;
      this.assignNamesBang(this.name);
    }

    this.assignControllerNamesBang(pluralize(controllerName));
  }

  async addDeviseRoutes(): Promise<void> {
    let deviseRoute = `this.deviseFor("${this.pluralName()}"`;
    const options: string[] = [];
    if (this.className().includes("::")) options.push(`className: "${this.className()}"`);
    if (!this.options.routes) options.push(`skip: "all"`);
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
