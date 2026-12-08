/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Rails::Generators::ResourceHelpers` (`jbuilder_generator.rb:9`); the class/interface merge is how a mixin surfaces on the type side. */
import {
  include,
  type Included,
  pluralize,
  singularize,
  underscore,
} from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import {
  Error,
  ModelHelpers,
  NamedBase,
  ResourceHelpers,
  type GeneratedAttribute,
  type GeneratorOptions,
} from "@blazetrails/trailties/generators";

const __dir__ = File.dirname(decodeURIComponent(new URL(import.meta.url).pathname));

export interface JbuilderGeneratorOptions extends GeneratorOptions {
  timestamps?: boolean;
  modelName?: string;
  forcePlural?: boolean;
}

export interface JbuilderGenerator
  extends Included<typeof ResourceHelpers>, Included<typeof ModelHelpers> {}

export class JbuilderGenerator extends NamedBase {
  declare options: JbuilderGeneratorOptions;
  declare attributes: GeneratedAttribute[];

  /**
   * @inlinedFrom Rails::Generators::ModelHelpers#initialize rails/v8.1.4.1/railties/lib/rails/generators/model_helpers.rb:26-45
   * @inlinedFrom Rails::Generators::ResourceHelpers#initialize rails/v8.1.4.1/railties/lib/rails/generators/resource_helpers.rb:17-26
   */
  constructor(...args: ConstructorParameters<typeof NamedBase>) {
    super(...args);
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
      this.name = (args[0] as unknown[])[0] = singular;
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

  async createRootFolder(): Promise<void> {
    const path = File.join("app/views", this.controllerFilePath());
    if (!File.isDirectory(path)) await this.emptyDirectory(path);
  }

  async copyViewFiles(): Promise<void> {
    for (const view of ["index", "show"]) {
      const filename = this.filenameWithExtensions(view);
      await this.template(filename, File.join("app/views", this.controllerFilePath(), filename));
    }
    await this.template(
      this.filenameWithExtensions("partial"),
      File.join(
        "app/views",
        this.controllerFilePath(),
        this.filenameWithExtensions(`_${this.singularTableName()}`),
      ),
    );
  }

  /** @internal */
  override attributesNames(): string[] {
    return ["id", ...super.attributesNames()];
  }

  /** @internal */
  protected filenameWithExtensions(name: string): string {
    return [name, "json", "jbuilder"].join(".");
  }

  /** @internal */
  protected fullAttributesList(): string {
    if (this.options.timestamps) {
      return this.attributesList([...this.attributesNames(), "created_at", "updated_at"]);
    } else {
      return this.attributesList(this.attributesNames());
    }
  }

  /** @internal */
  protected attributesList(attributes: string[] = this.attributesNames()): string {
    if (this.attributes.some((attr) => attr.name === "password" && attr.type === "digest")) {
      attributes = attributes.filter(
        (name) => !["password", "password_confirmation"].includes(name),
      );
    }

    return attributes.map((a) => `"${a}"`).join(", ");
  }

  /** @internal */
  protected virtualAttributes(): GeneratedAttribute[] {
    return this.attributes.filter((name) => typeof name.virtual === "function" && name.virtual());
  }

  /** @internal */
  protected partialPathName(): string {
    return [this.controllerFilePath(), this.singularTableName()].join("/");
  }
}

Object.defineProperty(JbuilderGenerator, "name", {
  value: "Trails::Generators::JbuilderGenerator",
});
include(JbuilderGenerator, ResourceHelpers);
JbuilderGenerator.sourceRoot(File.expandPath("templates", __dir__));
JbuilderGenerator.argument("attributes", {
  type: "array",
  default: [],
  banner: "field:type field:type",
});
JbuilderGenerator.classOption("timestamps", { type: "boolean", default: true });
JbuilderGenerator.methodAdded("createRootFolder");
JbuilderGenerator.methodAdded("copyViewFiles");
