import "../constants.named-base.generated.js";
import {
  underscore,
  camelize,
  pluralize,
  singularize,
  humanize,
  upcaseFirst,
} from "@blazetrails/activesupport";

import { ActiveRecord } from "@blazetrails/activerecord";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { rbObjRespondTo, rbModName, TopLevel } from "@blazetrails/ruby-compat/object";
import { Base as GeneratorBase, type GeneratorConfig } from "./base.js";
import { Generators } from "../generators.js";
import { GeneratedAttribute } from "./generated-attribute.js";

export class NamedBase extends GeneratorBase {
  static {
    this.argument("name", { type: "string" });
    this.noCommands(() => this.methodAdded("template"));
    this.noCommands(() => this.methodAdded("jsTemplate"));
    this.noCommands(() => this.methodAdded("indexHelper"));
    this.noCommands(() => this.methodAdded("showHelper"));
    this.noCommands(() => this.methodAdded("editHelper"));
    this.noCommands(() => this.methodAdded("newHelper"));
    this.noCommands(() => this.methodAdded("routeUrl"));
    this.noCommands(() => this.methodAdded("urlHelperPrefix"));
    this.noCommands(() => this.methodAdded("redirectResourceName"));
    this.noCommands(() => this.methodAdded("modelResourceName"));
    this.noCommands(() => this.methodAdded("singularRouteName"));
    this.noCommands(() => this.methodAdded("pluralRouteName"));
    this.noCommands(() => this.methodAdded("assignNamesBang"));
    this.noCommands(() => this.methodAdded("attributesNames"));
  }

  declare name: string;
  declare attributes: GeneratedAttribute[];
  classPathParts!: string[];
  /** @internal */
  protected _fileName!: string;
  /** @internal */
  protected _tableName?: string;
  /** @internal */
  private _singularTableName?: string;
  /** @internal */
  private _pluralTableName?: string;
  /** @internal */
  private _fixtureFileName?: string;
  /** @internal */
  private _insideTemplate: boolean | null = null;
  private _namespacedClassPath?: string[];
  private _filePath?: string;
  private _urlHelperPrefix?: string;

  constructor(args: unknown[] = [], localOptions: unknown = {}, config: GeneratorConfig = {}) {
    super(args, localOptions, config);
    this.assignNamesBang(this.name);
    if (rbObjRespondTo(this, "attributes")) this.parseAttributesBang();
  }

  async template(
    source: string,
    ...args: unknown[] | [...unknown[], (content: string) => unknown]
  ): Promise<string> {
    return this.insideTemplate(async () =>
      Generators.addGeneratedFile((await super.template(source, ...args)) as string),
    );
  }

  async jsTemplate(source: string, destination: string): Promise<string> {
    return this.template(source + ".js", destination + ".js");
  }

  /** @internal */
  protected async insideTemplate<T>(block: () => Promise<T>): Promise<T> {
    this._insideTemplate = true;
    try {
      return await block();
    } finally {
      this._insideTemplate = false;
    }
  }

  /** @internal */
  protected isInsideTemplate(): boolean | null {
    return this._insideTemplate;
  }

  protected singularName = (): string => this.fileName;
  protected pluralName = (): string => pluralize(this.fileName);
  protected humanName = (): string => humanize(this.singularName());
  protected uncountable = (): boolean => this.singularName() === this.pluralName();

  protected indexHelper(
    this: NamedBase & { controllerClassPath(): string[] },
    { type = null }: { type?: string | null } = {},
  ): string {
    return camelize(
      [this.pluralRouteName(), this.uncountable() ? "index" : null, type]
        .filter((x) => x != null)
        .join("_"),
      "lower",
    );
  }

  protected showHelper(
    this: NamedBase & { controllerClassPath(): string[] },
    arg: string = `this.${camelize(this.singularTableName(), "lower")}`,
    { type = "url" }: { type?: string } = {},
  ): string {
    return `${camelize(`${this.singularRouteName()}_${type}`, "lower")}(${arg})`;
  }

  protected editHelper(
    this: NamedBase & { controllerClassPath(): string[] },
    ...args: Parameters<NamedBase["showHelper"]>
  ): string {
    return `edit${upcaseFirst(this.showHelper(...args))}`;
  }

  protected newHelper(
    this: NamedBase & { controllerClassPath(): string[] },
    { type = "url" }: { type?: string } = {},
  ): string {
    return camelize(`new_${this.singularRouteName()}_${type}`, "lower");
  }
  protected filePath = (): string =>
    (this._filePath ??= [...this.classPath(), this.fileName].join("/"));
  /** @internal */
  protected classPath = (): string[] =>
    this.isInsideTemplate() || !this.isNamespaced()
      ? this.regularClassPath()
      : this.namespacedClassPath();
  protected regularClassPath = (): string[] => this.classPathParts;
  /** @internal */
  protected namespacedClassPath = (): string[] =>
    (this._namespacedClassPath ??= [...this.namespaceDirs(), ...this.classPathParts]);
  protected className = (): string =>
    [...this.classPath(), this.fileName].map((s) => camelize(s)).join("::");
  protected i18nScope = (): string => this.filePath().replace(/\//g, ".");
  protected tableName = (): string =>
    (this._tableName ??= (() => {
      const base = this.isPluralizeTableNames() ? this.pluralName() : this.singularName();
      return [...this.classPath(), base].join("_");
    })());
  protected singularTableName = (): string =>
    (this._singularTableName ??= this.isPluralizeTableNames()
      ? singularize(this.tableName())
      : this.tableName());
  protected pluralTableName = (): string =>
    (this._pluralTableName ??= this.isPluralizeTableNames()
      ? this.tableName()
      : pluralize(this.tableName()));
  protected pluralFileName = (): string => pluralize(this.fileName);
  protected fixtureFileName = (): string =>
    (this._fixtureFileName ??= this.isPluralizeTableNames()
      ? this.pluralFileName()
      : this.fileName);

  /** @missingRailsArgs join — PERMANENT */
  protected routeUrl(this: NamedBase & { controllerClassPath(): string[] }): string {
    return (
      this.controllerClassPath()
        .map((dname) => "/" + dname)
        .join("") +
      "/" +
      this.pluralFileName()
    );
  }

  protected urlHelperPrefix(): string {
    return (this._urlHelperPrefix ??= [...this.classPath(), this.fileName].join("_"));
  }

  /** @internal */
  protected applicationName(): string {
    if (TopLevel.Trails !== undefined && TopLevel.Trails.application) {
      return underscore(rbModName(TopLevel.Trails.application.constructor)!.split("::")[0]);
    } else {
      return "application";
    }
  }

  /** @missingRailsArgs model_resource_name — PERMANENT */
  protected redirectResourceName(this: NamedBase & { controllerClassPath(): string[] }): string {
    return this.modelResourceName(camelize(this.singularTableName(), "lower"), { prefix: "this." });
  }

  protected modelResourceName(
    this: NamedBase & { controllerClassPath(): string[] },
    baseName: string = this.singularTableName(),
    { prefix = "" }: { prefix?: string } = {},
  ): string {
    const resourceName = `${prefix}${baseName}`;
    if ((this.options as { modelName?: string }).modelName != null) {
      return `[${this.controllerClassPath()
        .map((name) => `"${name}"`)
        .join(", ")}, ${resourceName}]`;
    } else {
      return resourceName;
    }
  }

  protected singularRouteName(this: NamedBase & { controllerClassPath(): string[] }): string {
    if ((this.options as { modelName?: string }).modelName != null) {
      return `${this.controllerClassPath().join("_")}_${this.singularTableName()}`;
    } else {
      return this.singularTableName();
    }
  }

  protected pluralRouteName(this: NamedBase & { controllerClassPath(): string[] }): string {
    if ((this.options as { modelName?: string }).modelName != null) {
      return `${this.controllerClassPath().join("_")}_${this.pluralTableName()}`;
    } else {
      return this.pluralTableName();
    }
  }

  /** @internal */
  assignNamesBang(name: string): void {
    this.classPathParts = name.includes("/") ? name.split("/") : name.split("::");
    this.classPathParts = this.classPathParts.map((p) => underscore(p));
    this._fileName = this.classPathParts.pop()!;
  }

  /** @internal */
  protected get fileName(): string {
    return this._fileName;
  }

  protected attributesNames(): string[] {
    const names: string[] = [];
    for (const a of this.attributes) {
      names.push(a.columnName());
      if (a.passwordDigest()) names.push("passwordConfirmation");
      if (a.polymorphic()) names.push(`${a.name}_type`);
    }
    return names;
  }

  /** @internal */
  private parseAttributesBang(): void {
    this.attributes = ((this.attributes as unknown as string[] | null) ?? []).map((attr) =>
      GeneratedAttribute.parse(attr),
    );
  }

  /** @internal */
  protected isPluralizeTableNames(): boolean {
    return ActiveRecord.Base == null || ActiveRecord.Base.pluralizeTableNames;
  }

  /** @internal */
  protected isMountableEngine(): ReturnType<GeneratorBase["isNamespaced"]> {
    return TopLevel.ENGINE_ROOT !== undefined && this.isNamespaced();
  }

  protected static checkClassCollision(options: { prefix?: string; suffix?: string } = {}): void {
    Object.defineProperty(this.prototype, "checkClassCollision", {
      value: function (this: NamedBase & { controllerClassName(): string }): void {
        const name =
          typeof this.controllerClassName === "function"
            ? this.controllerClassName()
            : this.className();

        this.classCollisions(`${options.prefix ?? ""}${name}${options.suffix ?? ""}`);
      },
      configurable: true,
      writable: true,
    });
    rbClearMethodCache();
    this.methodAdded("checkClassCollision");
  }
}
