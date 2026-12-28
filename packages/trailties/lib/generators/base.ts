import "../constants.base.generated.js";
import {
  camelize,
  classify,
  underscore as _underscore,
  dasherize as _dasherize,
  extractOptionsBang,
  humanize,
  isBlank,
} from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { include, constDefined, inherited } from "@blazetrails/ruby-compat/include";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbObjRespondTo, rbModName } from "@blazetrails/ruby-compat/object";
import { TSE } from "@blazetrails/ruby-compat/tse";
import { constGet, rbFBinding } from "@blazetrails/ruby-compat/variable";
import { rubyCommand } from "@blazetrails/thor/util";
import { Generators, type GeneratorClass } from "../generators.js";
import * as Actions from "./actions.js";
import * as ThorActions from "@blazetrails/thor/actions";
import type { BaseConfig } from "@blazetrails/thor/base";
import { Error as ThorError } from "@blazetrails/thor/error";
import { Group, type GroupClass } from "@blazetrails/thor/group";
import type { Invocation } from "@blazetrails/thor/invocation";
import type { Command } from "@blazetrails/thor/command";
import type { Argument, ArgumentOptions } from "@blazetrails/thor/parser/argument";
import type { Option, OptionOptions } from "@blazetrails/thor/parser/option";
import type { Shell as ShellHost } from "@blazetrails/thor/shell";
import type { Basic } from "@blazetrails/thor/shell/basic";

export interface GeneratorOptions {
  force?: boolean;
  skip?: boolean;
  pretend?: boolean;
  quiet?: boolean;
  skipNamespace?: boolean;
  skipCollisionCheck?: boolean;
}

export interface GeneratorConfig extends BaseConfig {
  destinationRoot?: string | null;
  behavior?: "invoke" | "revoke" | "force" | "skip" | null;
  shell?: Basic | null;
}

export type ClassOptionConfig = OptionOptions & { group?: string };

export interface HookForOptions extends ClassOptionConfig {
  in?: string;
  as?: string;
  verbose?: string | boolean;
}

type HookYield = (instance: Base, klass: GeneratorClass, command?: string | null) => unknown;
type HookExec = (this: never, klass: GeneratorClass) => unknown;

export type HookBlock = HookYield | HookExec;

type GroupStatics = {
  argument(name: string, options?: ArgumentOptions & { optional?: unknown }): void;
  arguments(): Argument[];
  removeArgument(...names: unknown[]): void;
  removeClassOption(...names: string[]): void;
  commands(): Record<string, Command>;
  allCommands(): Record<string, Command>;
  removeCommand(...names: unknown[]): void;
  noCommands<T>(block: () => T): T;
  classOption(name: string, options?: OptionOptions): Option;
  classOptions(): Record<string, Option>;
  invokeFromOption(...names: unknown[]): void;
  removeInvocation(...names: string[]): void;
  addRuntimeOptionsBang(): void;
  strictArgsPositionBang(): void;
  methodAdded(meth: string): void;
  publicCommand(...names: string[]): void;
  publicTask(...names: string[]): void;
  namespace(name?: string | null): string;
  start(givenArgs?: string[], config?: GeneratorConfig): Promise<unknown>;
  sourcePaths: typeof ThorActions.ClassMethods.sourcePaths;
  sourcePathsForSearch: typeof ThorActions.ClassMethods.sourcePathsForSearch;
  prepareForInvocation(name: unknown, value: unknown): unknown;
  getOptionsFromInvocations: OmitThisParameter<GroupClass["getOptionsFromInvocations"]>;
  fromSuperclass(method: string, defaultValue?: unknown): unknown;
};

export class Error extends ThorError {}

export interface Base extends Invocation {
  shell: ShellHost["shell"];
  say: ShellHost["say"];
  sayStatus: ShellHost["sayStatus"];
  template(source: string, ...args: unknown[]): Promise<unknown>;
  removeFile(path: string, ...args: unknown[]): Promise<unknown>;
  removeDir(path: string, ...args: unknown[]): Promise<unknown>;
  capture: OmitThisParameter<typeof ThorActions.Actions.capture>;
  concat: OmitThisParameter<typeof ThorActions.Actions.concat>;
}

export abstract class Base extends (Group as unknown as (abstract new (
  args?: unknown[],
  localOptions?: unknown,
  config?: GeneratorConfig,
) => Group) &
  GroupStatics) {
  /** @internal */
  declare static _sourcePaths?: string[];
  /** @internal */
  declare static _sourceRoot?: string | null;
  /** @internal */
  declare static _namespace?: string;
  /** @internal */
  declare static _hooks?: Record<string, [string | undefined, string | undefined]>;

  /** @internal */
  _indentation: number;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _gemGroups: string[];
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _githubRepos: { repo: string; options: Record<string, unknown> }[];

  /**
   * @inlinedFrom Rails::Generators::Actions#initialize rails/v8.1.4.1/railties/lib/rails/generators/actions.rb:10-13
   * @inlinedFrom Thor::Actions#initialize thor/v1.5.0/lib/thor/actions.rb:72-85
   */
  constructor(args: unknown[] = [], options: unknown = {}, config: GeneratorConfig = {}) {
    super(args, options, config);
    this._indentation = 0;
    this._gemGroups = [];
    this._githubRepos = [];
  }

  static {
    include(this, ThorActions.Actions);

    this.classOption("skipNamespace", {
      type: "boolean",
      default: false,
      desc: "Skip namespace (affects only isolated engines)",
    });
    this.classOption("skipCollisionCheck", {
      type: "boolean",
      default: false,
      desc: "Skip collision check",
    });

    this.addRuntimeOptionsBang();
    this.strictArgsPositionBang();
  }

  static addShebangOptionBang(): void {
    this.classOption("ruby", {
      type: "string",
      aliases: "-r",
      default: rubyCommand(),
      desc: "Path to the Ruby binary of your choice",
      banner: "PATH",
    });

    this.noCommands(() => {
      Object.defineProperty(this.prototype, "shebang", {
        configurable: true,
        writable: true,
        value(this: { _shebang?: string; options: { ruby?: string } }): string {
          if (this._shebang === undefined) {
            const command =
              this.options.ruby === rubyCommand()
                ? `/usr/bin/env ${File.basename(rubyCommand())}`
                : this.options.ruby;
            this._shebang = `#!${command}`;
          }
          return this._shebang;
        },
      });
      rbClearMethodCache();
    });
  }

  static isExitOnFailure(): boolean {
    return false;
  }

  static sourceRoot(path: string): string;
  static sourceRoot(
    path?: string | null,
  ): string | null | undefined | Promise<string | null | undefined>;
  static sourceRoot(
    path: string | null = null,
  ): string | null | undefined | Promise<string | null | undefined> {
    if (path != null) this._sourceRoot = path;
    if (!Object.hasOwn(this, "_sourceRoot") || this._sourceRoot == null) {
      return this.defaultSourceRoot().then((root) => (this._sourceRoot = root));
    }
    return this._sourceRoot;
  }

  static async desc(description: string | null = null): Promise<string | null> {
    const klass = this as unknown as GroupClass;
    if (description != null) return (Group as unknown as GroupClass).desc.call(klass, description);

    if (!Object.hasOwn(this, "_desc") || klass._desc == null) {
      const usagePath = await this.usagePath();
      if (usagePath != null) {
        const erb = new TSE(await File.readAsync(usagePath));
        erb.filename = usagePath;
        klass._desc = await erb.result(rbFBinding(this));
      } else {
        klass._desc = `Description:\n    Create ${humanize(this.baseName()!).toLowerCase()} files for ${this.generatorName()} generator.`;
      }
    }
    return klass._desc;
  }

  static [inherited](base: GeneratorClass): void {
    if (base.name && !base.name.endsWith("Base")) {
      Generators.subclasses().push(base);
    }
  }

  static hideBang(): void {
    Generators.hideNamespace(this.namespace());
  }

  static override namespace(name: string | null = null): string {
    if (name != null) return super.namespace(name);
    if (Object.hasOwn(this, "_namespace") && this._namespace != null) return this._namespace;
    return (this._namespace = _dasherize(
      super
        .namespace()
        .replace(/_generator$/, "")
        .replace(/:generators:/, ":"),
    ));
  }

  static async defaultSourceRoot(): Promise<string | undefined> {
    if (!(this.baseName() != null && this.generatorName() != null)) return;
    if ((await this.defaultGeneratorRoot()) == null) return;
    const path = File.join((await this.defaultGeneratorRoot())!, "templates");
    if (await File.isExistAsync(path)) return path;
  }

  static override sourcePaths(): string[] {
    if (!Object.hasOwn(this, "_sourcePaths")) {
      const sourcePaths: string[] = (this._sourcePaths = []);
      const name = rbModName(this);
      if (name && !name.endsWith("Base")) {
        for (const path of Generators.templatesPath()) {
          if (name.includes("::")) {
            sourcePaths.push(File.join(path, this.baseName()!, this.generatorName()!));
          } else {
            sourcePaths.push(File.join(path, this.generatorName()!));
          }
        }
      }
    }
    return ThorActions.ClassMethods.sourcePaths.call(this);
  }

  static baseRoot(): string {
    return import.meta.dirname;
  }

  /** @internal */
  declare _destinationStack: string[];
  declare destinationRoot: string;
  declare options: GeneratorOptions;
  declare args: unknown[];
  declare behavior: "invoke" | "revoke";

  /** @internal */
  _sourcePaths?: string[];
  private _namespaceDirs?: string[];
  private _namespacedPath?: string;

  declare relativeToOriginalDestinationRoot: typeof ThorActions.relativeToOriginalDestinationRoot;
  declare sourcePaths: typeof ThorActions.sourcePaths;
  declare findInSourcePaths: typeof ThorActions.findInSourcePaths;
  declare apply: OmitThisParameter<typeof ThorActions.apply>;
  declare inRoot: <T>(block: () => T | Promise<T>) => Promise<T>;
  declare injectIntoFile: (destination: string, ...args: unknown[]) => unknown;
  declare prependFile: (path: string, ...args: unknown[]) => unknown;
  declare directory: OmitThisParameter<typeof ThorActions.Actions.directory>;
  declare emptyDirectory: OmitThisParameter<typeof ThorActions.Actions.emptyDirectory>;
  declare gsubFile: OmitThisParameter<typeof ThorActions.Actions.gsubFile>;
  declare createFile: OmitThisParameter<typeof ThorActions.Actions.createFile>;
  declare appendToFile: OmitThisParameter<typeof ThorActions.Actions.appendToFile>;
  declare injectIntoClass: OmitThisParameter<typeof ThorActions.Actions.injectIntoClass>;
  declare copyFile: OmitThisParameter<typeof ThorActions.Actions.copyFile>;
  declare run: OmitThisParameter<typeof ThorActions.run>;
  /** @internal */
  declare protected _cleanupOptionsAndSet: ThorActions.ActionsHost["_cleanupOptionsAndSet"];

  environment = Actions.environment;
  application = Actions.application;
  gem = Actions.gem;
  gemGroup = Actions.gemGroup;
  github = Actions.github;
  addSource = Actions.addSource;
  git = Actions.git;
  vendor = Actions.vendor;
  lib = Actions.lib;
  rakefile = Actions.rakefile;
  initializer = Actions.initializer;
  generate = Actions.generate;
  rake = Actions.rake;
  trailsCommand = Actions.trailsCommand;
  route = Actions.route;
  readme = Actions.readme;
  protected log = Actions.log;
  protected executeCommand = Actions.executeCommand;

  static hookFor(...names: Array<string | HookForOptions | HookBlock>): void {
    const block = typeof names.at(-1) === "function" ? (names.pop() as HookBlock) : undefined;
    const options = extractOptionsBang(names) as HookForOptions;
    const inBase = hashDelete(options as Record<string, unknown>, "in") ?? this.baseName();
    const asHook = hashDelete(options as Record<string, unknown>, "as") ?? this.generatorName();

    for (const name of names as string[]) {
      if (!Object.hasOwn(this.classOptions(), name)) {
        let defaults: ClassOptionConfig;
        if (options.type === "boolean") {
          defaults = {};
        } else if ([true, false].includes(this.defaultValueForOption(name, options) as boolean)) {
          defaults = { banner: "" };
        } else {
          defaults = {
            desc: `${humanize(_underscore(name))} to be invoked`,
            banner: "NAME",
          };
        }

        this.classOption(name, Object.assign(defaults, options));
      }

      // eslint-disable-next-line @typescript-eslint/no-this-alias -- `klass = self` (`generators/base.rb:192`).
      const klass = this;

      Object.defineProperty(this, `${name}Generator`, {
        value: function (this: GroupStatics) {
          const value = this.classOptions()[name].default;
          return Generators.findByNamespace(klass.generatorName()!, value as string);
        },
        configurable: true,
        writable: true,
      });

      this.hooks()[name] = [inBase as string | undefined, asHook as string | undefined];
      if (block !== undefined) this.invokeFromOption(name, options, block);
      else this.invokeFromOption(name, options);
    }
  }

  static removeHookFor(...names: string[]): void {
    (this as unknown as GroupStatics).removeInvocation(...names);

    for (const name of names) {
      if (!rbObjRespondTo(this, `${name}Generator`)) {
        throw new NameError(
          `undefined method \`${name}Generator' for class \`#<Class:${this.name}>'`,
          `${name}Generator`,
        );
      }
      Object.defineProperty(this, `${name}Generator`, {
        value: undefined,
        configurable: true,
        writable: true,
      });
      delete this.hooks()[name];
    }
  }

  static classOption(name: string, options: ClassOptionConfig = {}): Option {
    if (!("desc" in options))
      options.desc = `Indicates when to generate ${humanize(_underscore(name)).toLowerCase()}`;
    options.aliases = this.defaultAliasesForOption(name, options);
    options.default = this.defaultValueForOption(name, options);
    return super.classOption(name, options);
  }

  protected classCollisions(...classNames: Array<string | string[]>): void {
    if (this.behavior !== "invoke") return;
    const options = this.options as GeneratorOptions & { skipCollisionCheck?: boolean };
    if (options.skipCollisionCheck) return;
    if (options.force) return;

    for (let className of classNames.flat()) {
      className = String(className);
      if (className.trim() === "") continue;

      const nesting = className.split("::");
      const lastName = nesting.pop()!;
      const last = this.extractLastModule(nesting);

      if (last && constDefined(last, camelize(lastName), false)) {
        throw new Error(
          `The name '${className}' is either already used in your application ` +
            "or reserved by Trails. Please choose an alternative or use --skip-collision-check " +
            "or --force to skip this check and run this generator again.",
        );
      }
    }
  }

  protected extractLastModule(nesting: string[]): object | undefined {
    let lastModule: object = Object;
    for (const nest of nesting) {
      if (!constDefined(lastModule, nest, false)) return undefined;
      lastModule = constGet(lastModule, nest) as object;
    }
    return lastModule;
  }

  /** @internal */
  protected static banner(): string | Promise<string> {
    const namespace = this.namespace().replace(/^trails:/, "");
    const usage = this.arguments()
      .map((argument) => argument.usage())
      .join(" ");
    return `bin/trails generate ${namespace} ${usage} [options]`.replace(/\s+/g, " ");
  }

  /** @internal */
  protected static baseName(): string | undefined {
    const segments = (rbModName(this) ?? "").split("::");
    while (segments.at(-1) === "") segments.pop();
    const base = segments[0];
    return base != null ? dasherize(base) : undefined;
  }

  /** @internal */
  protected static generatorName(): string | undefined {
    const segments = (rbModName(this) ?? "").split("::");
    while (segments.at(-1) === "") segments.pop();
    const generator = segments.at(-1);
    return generator != null ? dasherize(generator.replace(/Generator$/, "")) : undefined;
  }

  /** @internal */
  protected static defaultValueForOption(name: string, options: ClassOptionConfig): unknown {
    return this.defaultForOption(Generators.options(), name, options, options.default);
  }

  /** @internal */
  protected static defaultAliasesForOption(
    name: string,
    options: ClassOptionConfig,
  ): string | string[] | undefined {
    return this.defaultForOption(Generators.aliases(), name, options, options.aliases) as
      string | string[] | undefined;
  }

  /** @internal */
  protected static defaultForOption(
    config: Record<string, Record<string, unknown>>,
    name: string,
    _options: ClassOptionConfig,
    defaultValue: unknown,
  ): unknown {
    let c: Record<string, unknown> | undefined;
    const generatorName = this.generatorName();
    const baseName = this.baseName();
    if (generatorName && (c = config[generatorName]) && Object.hasOwn(c, name)) {
      return c[name];
    } else if (baseName && (c = config[baseName]) && Object.hasOwn(c, name)) {
      return c[name];
    } else if (Object.hasOwn(config["trails"], name)) {
      return config["trails"][name];
    } else {
      return defaultValue;
    }
  }

  /** @internal */
  protected static async usagePath(): Promise<string | undefined> {
    const sourceRoot = await this.sourceRoot();
    const defaultGeneratorRoot = await this.defaultGeneratorRoot();
    const paths = [
      sourceRoot ? File.expandPath("../USAGE", sourceRoot) : null,
      defaultGeneratorRoot ? File.join(defaultGeneratorRoot, "USAGE") : null,
    ];
    for (const path of paths) {
      if (path != null && (await File.isExistAsync(path))) return path;
    }
  }

  static baseclass(): typeof Base {
    return Base;
  }

  /** @internal */
  protected static async defaultGeneratorRoot(): Promise<string | undefined> {
    const baseName = this.baseName()!;
    const generatorName = this.generatorName()!;
    const path = File.expandPath(File.join(baseName, generatorName), this.baseRoot());
    if (await File.isExistAsync(path)) return path;
  }

  static hooks(): Record<string, [string | undefined, string | undefined]> {
    if (!Object.hasOwn(this, "_hooks") || this._hooks == null) {
      this._hooks = this.fromSuperclass("hooks", {}) as Record<
        string,
        [string | undefined, string | undefined]
      >;
    }
    return this._hooks;
  }

  /** @noRailsEquivalent PERMANENT */
  static async getOptionsFromInvocations(
    ...[groupOptions, ...rest]: Parameters<GroupClass["getOptionsFromInvocations"]>
  ): Promise<void> {
    await super.getOptionsFromInvocations(groupOptions, ...rest);
    for (const [name, options] of Array.from(groupOptions)) {
      const humanName = name?.includes("-") ? classify(_underscore(name)) : name;
      groupOptions.delete(name);
      groupOptions.set(humanName, [...(groupOptions.get(humanName) ?? []), ...options]);
    }
  }

  static async prepareForInvocation(name: string | null, value: unknown): Promise<unknown> {
    const thorPrepareForInvocation = super.prepareForInvocation.bind(this);
    if (typeof value !== "string") return thorPrepareForInvocation(name, value);

    let constants: [string | undefined, string | undefined] | undefined;
    let klass: GeneratorClass | null;
    if (value != null && (constants = this.hooks()[name as string])) {
      if ((value as unknown) === true) value = name;
      return Generators.findByNamespace(
        value as string,
        constants[0] ?? null,
        constants[1] ?? null,
      );
    } else if ((klass = await Generators.findByNamespace(value))) {
      return klass;
    } else {
      return thorPrepareForInvocation(name, value);
    }
  }

  /** @internal */
  protected moduleNamespacing(block: () => unknown): void {
    let content = this.capture(block);
    if (this.isNamespaced()) content = this.wrapWithNamespace(content);
    this.concat(content);
  }

  /**
   * @internal
   * @missingRailsArgs join — PERMANENT
   */
  protected indent(content: string, multiplier = 2): string {
    const spaces = " ".repeat(multiplier);
    return content
      .split(/(?<=\n)/)
      .map((line) => (isBlank(line) ? line : `${spaces}${line}`))
      .join("");
  }

  /**
   * @internal
   * @missingRailsCall indent — PERMANENT
   * @missingRailsCall namespace — PERMANENT
   */
  protected wrapWithNamespace(content: string): string {
    content = content.replace(/(\r\n|\n|\r)$/, "");
    return `${content}\n`;
  }

  /** @internal */
  protected namespace(): { readonly name: string } | null {
    return Generators.namespace;
  }

  /** @internal */
  protected isNamespaced(): { readonly name: string } | null | boolean {
    return !this.options.skipNamespace && this.namespace();
  }

  /** @internal */
  protected namespaceDirs(): string[] {
    return (this._namespaceDirs ??= this.namespace()!
      .name.split("::")
      .map((n) => _underscore(n)));
  }

  /** @internal */
  protected namespacedPath(): string {
    return (this._namespacedPath ??= dasherize(this.namespaceDirs().join("/")));
  }

  protected isTypeScript(): boolean {
    return File.isExist(File.join(this.destinationRoot, "tsconfig.json"));
  }

  protected ext(): string {
    return this.isTypeScript() ? ".ts" : ".js";
  }
}

export function dasherize(name: string): string {
  return _dasherize(_underscore(name));
}

export type ColumnType =
  | "string"
  | "text"
  | "integer"
  | "float"
  | "decimal"
  | "boolean"
  | "date"
  | "datetime"
  | "timestamp"
  | "references"
  | "belongs_to"
  | "digest"
  | "token"
  | "rich_text"
  | "attachment"
  | "attachments";

export function parseColumns(args: string[]): Array<{ name: string; type: ColumnType }> {
  const columns: Array<{ name: string; type: ColumnType }> = [];
  for (const arg of args) {
    if (arg.startsWith("-")) continue;
    const [name, rawType] = arg.split(":");
    if (!name || !rawType) continue;
    const type = rawType.replace(/\{[^}]*\}/, "") as ColumnType;
    columns.push({ name, type });
  }
  return columns;
}

export function tsType(colType: ColumnType): string {
  switch (colType) {
    case "string":
    case "text":
      return "string";
    case "integer":
    case "float":
    case "decimal":
      return "number";
    case "boolean":
      return "boolean";
    case "date":
    case "datetime":
    case "timestamp":
      return "Date";
    case "references":
    case "belongs_to":
      return "number";
    default:
      return "string";
  }
}
