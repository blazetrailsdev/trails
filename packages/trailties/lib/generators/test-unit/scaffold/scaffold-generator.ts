import "../../../constants.test-unit-scaffold-scaffold-generator.generated.js";
/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging -- Ruby `include Rails::Generators::ResourceHelpers` (`test_unit/scaffold/scaffold_generator.rb:9`); the class/interface merge is how a mixin surfaces on the type side. */
import {
  include,
  type Included,
  pluralize,
  singularize,
  underscore,
} from "@blazetrails/activesupport";
import { Error } from "../../base.js";
import { ModelHelpers, type ModelHelpersOptions } from "../../model-helpers.js";
import { File } from "@blazetrails/ruby-compat/file";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { dasherize, type GeneratorConfig, type GeneratorOptions } from "../../base.js";
import { Base } from "../../test-unit.js";
import { ResourceHelpers } from "../../resource-helpers.js";

export interface ScaffoldGenerator
  extends Included<typeof ResourceHelpers>, Included<typeof ModelHelpers> {}

export class ScaffoldGenerator extends Base {
  /** @internal */
  declare controllerName: string;
  /** @internal */
  declare controllerFileName: string;
  /** @internal */
  declare _controllerClassPath: string[];
  declare options: GeneratorOptions &
    ModelHelpersOptions & { api?: boolean; modelName?: string; systemTests?: string | null };
  /** @internal */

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

  /** @internal */
  _fixtureName?: string;

  static {
    this.checkClassCollision({ suffix: "ControllerTest" });
    this.classOption("api", { type: "boolean", desc: "Generate API functional tests" });
    this.classOption("systemTests", {
      type: "string",
      desc: "Generate system test files (set to 'true' to enable)",
    });

    this.argument("attributes", { type: "array", default: [], banner: "field:type field:type" });

    this.methodAdded("createTestFiles");
    this.noCommands(() => this.methodAdded("fixtureName"));
    this.noCommands(() => this.methodAdded("attributesString"));
    this.noCommands(() => this.methodAdded("attributesHash"));
    this.noCommands(() => this.methodAdded("isVirtual"));
  }

  async createTestFiles(): Promise<void> {
    const templateFile = this.options.api ? "api_functional_test.ts" : "functional_test.ts";
    await this.template(
      templateFile,
      File.join(
        "test/controllers",
        ...this.controllerClassPath(),
        `${dasherize(this.controllerFileName)}-controller.test${this.ext()}`,
      ),
    );

    if (!this.options.api && this.options.systemTests === "true") {
      if (
        !File.isExist(
          File.join(this.destinationRoot, `test/application-system-test-case${this.ext()}`),
        )
      ) {
        await this.template(
          "application_system_test_case.ts",
          File.join("test", `application-system-test-case${this.ext()}`),
        );
      }

      await this.template(
        "system_test.ts",
        File.join(
          "test/system",
          ...this.classPath(),
          `${dasherize(pluralize(this.fileName))}.test${this.ext()}`,
        ),
      );
    }
  }

  fixtureName(): string {
    return (this._fixtureName ??= this.isMountableEngine()
      ? [...this.namespaceDirs(), this.tableName()].join("_")
      : this.tableName());
  }

  /** @internal */
  attributesString(): string {
    const attributesHash = this.attributesHash();
    if (Object.keys(attributesHash).length === 0) {
      return "{}";
    } else {
      return `{ ${Object.entries(attributesHash)
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ")} }`;
    }
  }

  /** @internal */
  attributesHash(): Record<string, string> {
    if (this.attributesNames().length === 0) return {};

    const pairs: [string, string][] = [];
    for (const name of this.attributesNames()) {
      if (
        ["password", "password_confirmation"].includes(name) &&
        this.attributes.some((a) => a.passwordDigest())
      ) {
        pairs.push([name, '"secret"']);
      } else if (!this.isVirtual(name)) {
        pairs.push([name, `t["@${this.singularTableName()}"].${name}`]);
      }
    }
    return Object.fromEntries(pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  }

  /** @internal */
  isBoolean(name: string): boolean {
    const attribute = this.attributes.find((attr) => attr.name === name);
    return attribute?.type === "boolean";
  }

  /** @internal */
  isVirtual(name: string): boolean {
    const attribute = this.attributes.find((attr) => attr.name === name);
    return attribute?.virtual() ?? false;
  }

  /** @internal */
  isDatetime(name: string): boolean {
    const attribute = this.attributes.find((attr) => attr.name === name);
    return attribute?.type === "datetime";
  }

  /** @internal */
  isTime(name: string): boolean {
    const attribute = this.attributes.find((attr) => attr.name === name);
    return attribute?.type === "time";
  }
}

Object.defineProperty(ScaffoldGenerator, "name", {
  value: "TestUnit::Generators::ScaffoldGenerator",
});
include(ScaffoldGenerator, ResourceHelpers);
