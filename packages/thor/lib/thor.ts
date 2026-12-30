import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { aryDelete, arySlice, each, rbFArray, sort } from "@blazetrails/ruby-compat/array";
import { rbFCaller } from "@blazetrails/ruby-compat/backtrace-location";
import { cmp, rbCmpint } from "@blazetrails/ruby-compat/comparable";
import { eachPair, mergeBang, Hash, hashDelete } from "@blazetrails/ruby-compat/hash";
import {
  include,
  constSet,
  isModuleIncluded,
  rbClearMethodCache,
} from "@blazetrails/ruby-compat/include";
import { puts, STDOUT } from "@blazetrails/ruby-compat/io";
import {
  kebabCase,
  rbFSend,
  rbInspect,
  rbObjAsString,
  rbObjRespondTo,
  rbSetClassPathString,
  rtest,
  toS,
  TopLevel,
} from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { rbGvGet, rbGvSet } from "@blazetrails/ruby-compat/variable";
import {
  Base,
  type BaseClass,
  type BaseConfig,
  HELP_MAPPINGS,
  type Relations,
  TREE_MAPPINGS,
} from "./base.js";
import type { Invocation } from "./invocation.js";
import type { Shell } from "./shell.js";
import { Actions, type ActionsHost } from "./actions.js";
import { Command, DynamicCommand, HiddenCommand } from "./command.js";
import { CoreExt, HashWithIndifferentAccess } from "./core-ext/hash-with-indifferent-access.js";
import { AmbiguousTaskError } from "./error.js";
import { Group, type GroupClass } from "./group.js";
import { Argument } from "./parser/argument.js";
import { Arguments } from "./parser/arguments.js";
import { Option, type OptionOptions } from "./parser/option.js";
import { Options } from "./parser/options.js";
import type { Basic } from "./shell/basic.js";
import { thorClassesIn } from "./util.js";
import * as LineEditor from "./line-editor.js";
import * as Util from "./util.js";

type Mappings = Record<string, string> | Map<unknown, string>;

type DescOptions = { for?: string; hide?: unknown };

type LongDescOptions = { for?: string; wrap?: unknown };

type CheckUnknownOptions = { only?: unknown; except?: unknown; [key: string]: unknown };

type Config = { currentCommand?: Command | null };

type Instance = Base & {
  shell: Basic;
  invoke(...args: unknown[]): unknown;
  invokeCommand(command: Command, ...args: unknown[]): Promise<unknown>;
};

export type ThorClass = typeof Thor & Omit<BaseClass, keyof typeof Thor>;

type Host = Base & Invocation & Shell & ActionsHost;

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export interface Thor extends Base, Invocation, Shell {}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export class Thor {
  static {
    if (!rtest(rbGvGet("$thor_runner"))) rbGvSet("$thor_runner", false);
  }

  declare static attrReader: BaseClass["attrReader"];
  declare static attrWriter: BaseClass["attrWriter"];
  declare static attrAccessor: BaseClass["attrAccessor"];
  declare static checkUnknownOptions: BaseClass["checkUnknownOptions"];
  declare static checkDefaultTypeBang: BaseClass["checkDefaultTypeBang"];
  declare static allowIncompatibleDefaultTypeBang: BaseClass["allowIncompatibleDefaultTypeBang"];
  declare static checkDefaultType: BaseClass["checkDefaultType"];
  declare static strictArgsPositionBang: BaseClass["strictArgsPositionBang"];
  declare static strictArgsPosition: BaseClass["strictArgsPosition"];
  declare static isStrictArgsPosition: BaseClass["isStrictArgsPosition"];
  declare static argument: BaseClass["argument"];
  declare static arguments: BaseClass["arguments"];
  declare static classOptions: BaseClass["classOptions"];
  declare static classOption: BaseClass["classOption"];
  declare static classExclusive: BaseClass["classExclusive"];
  declare static classAtLeastOne: BaseClass["classAtLeastOne"];
  declare static classExclusiveOptionNames: BaseClass["classExclusiveOptionNames"];
  declare static classAtLeastOneOptionNames: BaseClass["classAtLeastOneOptionNames"];
  declare static removeArgument: BaseClass["removeArgument"];
  declare static removeClassOption: BaseClass["removeClassOption"];
  declare static group: BaseClass["group"];
  declare static commands: BaseClass["commands"];
  declare static tasks: BaseClass["commands"];
  declare static allCommands: BaseClass["allCommands"];
  declare static allTasks: BaseClass["allCommands"];
  declare static removeCommand: BaseClass["removeCommand"];
  declare static removeTask: BaseClass["removeCommand"];
  declare static noCommands: BaseClass["noCommands"];
  declare static noTasks: BaseClass["noCommands"];
  declare static noCommandsContext: BaseClass["noCommandsContext"];
  declare static isNoCommands: BaseClass["isNoCommands"];
  declare static namespace: BaseClass["namespace"];
  declare static start: BaseClass["start"];
  declare static publicCommand: BaseClass["publicCommand"];
  declare static publicTask: BaseClass["publicCommand"];
  declare static handleNoCommandError: BaseClass["handleNoCommandError"];
  declare static handleNoTaskError: BaseClass["handleNoCommandError"];
  declare static handleArgumentError: BaseClass["handleArgumentError"];
  declare static isExitOnFailure: BaseClass["isExitOnFailure"];
  /** @internal */
  declare static classOptionsHelp: BaseClass["classOptionsHelp"];
  /** @internal */
  declare static printOptions: BaseClass["printOptions"];
  /** @internal */
  declare static isThorReservedWord: BaseClass["isThorReservedWord"];
  /** @internal */
  declare static buildOption: BaseClass["buildOption"];
  /** @internal */
  declare static buildOptions: BaseClass["buildOptions"];
  /** @internal */
  declare static findAndRefreshCommand: BaseClass["findAndRefreshCommand"];
  /** @internal */
  declare static findAndRefreshTask: BaseClass["findAndRefreshCommand"];
  /** @internal */
  declare static methodAdded: BaseClass["methodAdded"];
  /** @internal */
  declare static fromSuperclass: BaseClass["fromSuperclass"];
  /** @internal */
  declare static basename: BaseClass["basename"];
  /** @internal */
  declare static registerOptionsRelationFor: BaseClass["registerOptionsRelationFor"];
  /** @internal */
  declare static builtOptionNames: BaseClass["builtOptionNames"];
  /** @internal */
  declare static commandScopeMember: BaseClass["commandScopeMember"];
  declare static prepareForInvocation: (typeof Invocation.ClassMethods)["prepareForInvocation"];

  static Group = Group;

  static LineEditor = LineEditor;

  static Util = Util;

  /** @internal */
  static _packageName?: string | null;
  /** @internal */
  static _defaultCommand?: string;
  /** @internal */
  static _usage?: string | string[] | null;
  /** @internal */
  static _desc?: string | null;
  /** @internal */
  static _hide?: unknown;
  /** @internal */
  static _longDesc?: string | null;
  /** @internal */
  static _longDescWrap?: boolean | null;
  /** @internal */
  static _map?: Record<string, string>;
  /** @internal */
  static _methodOptions?: Record<string, Option> | null;
  /** @internal */
  static _subcommands?: string[];
  /** @internal */
  static _subcommandClasses?: Record<string, ThorClass>;
  /** @internal */
  static _stopOnUnknownOption?: string[];
  /** @internal */
  static _disableRequiredCheck?: string[];
  /** @internal */
  static _methodExclusiveOptionNames?: string[][] | null;
  /** @internal */
  static _methodAtLeastOneOptionNames?: string[][] | null;

  static packageName(this: ThorClass, name: string | null, _: object = {}): string | null {
    return (this._packageName = name == null || name === "" ? null : name);
  }

  static defaultCommand(this: ThorClass, meth: string | null = null): string {
    if (rtest(meth)) {
      return (this._defaultCommand =
        meth === ":none" ? "help" : isSymbol(meth) ? symbolToS(meth) : toS(meth));
    } else {
      if (!Object.hasOwn(this, "_defaultCommand") || !rtest(this._defaultCommand)) {
        this._defaultCommand = this.fromSuperclass("defaultCommand", "help") as string;
      }
      return this._defaultCommand;
    }
  }
  declare static defaultTask: typeof Thor.defaultCommand;

  static register(
    this: ThorClass,
    klass: ThorClass | GroupClass,
    subcommandName: string,
    usage: string,
    description: string,
    options: DescOptions = {},
  ): void {
    if (klass === Thor.Group || klass.prototype instanceof Thor.Group) {
      this.desc(usage, description, options);
      Object.defineProperty(this.prototype, subcommandName, {
        value: function (this: Instance, ...args: unknown[]) {
          return this.invoke(klass, args);
        },
        writable: true,
        configurable: true,
      });
      rbClearMethodCache();
      this.methodAdded(subcommandName);
    } else {
      this.desc(usage, description, options);
      this.subcommand(subcommandName, klass as ThorClass);
    }
  }

  static desc(
    this: ThorClass,
    usage: string | string[] | null,
    description: string | null,
    options: DescOptions = {},
  ): void {
    if (rtest(options.for)) {
      const command = this.findAndRefreshCommand(options.for);
      if (rtest(usage)) command.usage = usage;
      if (rtest(description)) command.description = description;
    } else {
      this._usage = usage;
      this._desc = description;
      this._hide = rtest(options.hide) ? options.hide : false;
    }
  }

  static longDesc(
    this: ThorClass,
    longDescription: string | null,
    options: LongDescOptions = {},
  ): void {
    if (rtest(options.for)) {
      const command = this.findAndRefreshCommand(options.for);
      if (rtest(longDescription)) command.longDescription = longDescription;
    } else {
      this._longDesc = longDescription;
      this._longDescWrap = options.wrap !== false;
    }
  }

  static map(
    this: ThorClass,
    mappings: Mappings | null = null,
    kw: Record<string, string> = {},
  ): Record<string, string> {
    if (!Object.hasOwn(this, "_map") || !rtest(this._map)) {
      this._map = this.fromSuperclass("map", Object.create(null)) as Record<string, string>;
    }

    if (rtest(mappings) && Object.keys(kw).length !== 0) {
      mappings = mergeBang(new Map(Object.entries(kw)), mappings as Map<string, string>);
    } else {
      mappings ||= kw;
    }
    if (rtest(mappings)) {
      eachPair(mappings as Map<string, string>, (key: unknown, value) => {
        if (rbObjRespondTo(key, "each")) {
          each(key as Iterable<string>, (subkey) => (this._map![subkey] = value));
        } else {
          this._map![key as string] = value;
        }
      });
    }

    return this._map;
  }

  static methodOptions(
    this: ThorClass,
    options: Record<string, unknown> | null = null,
  ): Record<string, Option> {
    if (!Object.hasOwn(this, "_methodOptions") || !rtest(this._methodOptions)) {
      this._methodOptions = {};
    }
    if (rtest(options)) this.buildOptions(options, this._methodOptions);
    return this._methodOptions;
  }
  declare static options: typeof Thor.methodOptions;

  static methodOption(
    this: ThorClass,
    name: string,
    options: OptionOptions & { for?: string } = {},
  ): Option {
    if (typeof name !== "string") {
      throw new ArgumentError(`Expected a Symbol or String, got ${rbInspect(name)}`);
    }
    const scope = rtest(options.for)
      ? this.findAndRefreshCommand(options.for).options
      : this.methodOptions();

    return this.buildOption(name, options, scope);
  }
  declare static option: typeof Thor.methodOption;

  static methodExclusive(this: ThorClass, ...args: unknown[]): string[][] {
    return this.registerOptionsRelationFor("methodOptions", "methodExclusiveOptionNames", ...args);
  }
  declare static exclusive: typeof Thor.methodExclusive;

  static methodAtLeastOne(this: ThorClass, ...args: unknown[]): string[][] {
    return this.registerOptionsRelationFor("methodOptions", "methodAtLeastOneOptionNames", ...args);
  }
  declare static atLeastOne: typeof Thor.methodAtLeastOne;

  static commandHelp(this: ThorClass, shell: Basic, commandName: string): void {
    const meth = this.normalizeCommandName(commandName);
    const command = this.allCommands()[meth];
    if (!rtest(command)) this.handleNoCommandError(meth);

    shell.say("Usage:");
    shell.say(`  ${stringSplit(this.banner(command), "\n").join("\n  ")}`);
    shell.say();
    this.classOptionsHelp(shell, new Map([[null, Object.values(command.options)]]));
    this.printExclusiveOptions(shell, command);
    this.printAtLeastOneRequiredOptions(shell, command);

    if (rtest(command.longDescription)) {
      shell.say("Description:");
      if (rtest(command.wrapLongDescription)) {
        shell.printWrapped(command.longDescription, { indent: 2 });
      } else {
        shell.say(command.longDescription);
      }
    } else {
      shell.say(command.description);
    }
  }
  declare static taskHelp: typeof Thor.commandHelp;

  static async help(this: ThorClass, shell: Basic, subcommand: unknown = false): Promise<void> {
    let list = this.printableCommands(true, subcommand);
    for (const klass of thorClassesIn(this) as ThorClass[]) {
      list = list.concat(await klass.printableCommands(false));
    }
    this.sortCommandsBang(list);

    if (Object.hasOwn(this, "_packageName") && rtest(this._packageName)) {
      shell.say(`${this._packageName} commands:`);
    } else {
      shell.say("Commands:");
    }

    shell.printTable(list, { indent: 2, truncate: true });
    shell.say();
    this.classOptionsHelp(shell);
    this.printExclusiveOptions(shell);
    this.printAtLeastOneRequiredOptions(shell);
  }

  static printableCommands(
    this: ThorClass,
    all: unknown = true,
    subcommand: unknown = false,
  ): string[][] {
    return Object.entries(rtest(all) ? this.allCommands() : this.commands())
      .map(([_, command]) => {
        if (command.isHidden()) return null;
        const item: string[] = [];
        item.push(this.banner(command, false, subcommand));
        item.push(
          rtest(command.description)
            ? `# ${command.description.replace(/[ \t\r\n\f\v]+/g, " ")}`
            : "",
        );
        return item;
      })
      .filter((x) => x != null);
  }
  declare static printableTasks: typeof Thor.printableCommands;

  static subcommands(this: ThorClass): string[] {
    if (!Object.hasOwn(this, "_subcommands") || !rtest(this._subcommands)) {
      this._subcommands = this.fromSuperclass("subcommands", []) as string[];
    }
    return this._subcommands;
  }
  declare static subtasks: typeof Thor.subcommands;

  static subcommandClasses(this: ThorClass): Record<string, ThorClass> {
    if (!Object.hasOwn(this, "_subcommandClasses") || !rtest(this._subcommandClasses)) {
      this._subcommandClasses = {};
    }
    return this._subcommandClasses;
  }

  static subcommand(this: ThorClass, subcommand: string, subcommandClass: ThorClass): void {
    this.subcommands().push(rbObjAsString(subcommand));
    subcommandClass.subcommandHelp(subcommand);
    this.subcommandClasses()[rbObjAsString(subcommand)] = subcommandClass;

    Object.defineProperty(this.prototype, subcommand, {
      value: function (this: Instance, ...args: unknown[]) {
        let opts: unknown[];
        [args, opts] = Arguments.split(args);
        const invokeArgs: unknown[] = [
          args,
          opts,
          { invokedViaSubcommand: true, classOptions: this.options },
        ];
        if (rtest(aryDelete(opts, "--help")) || rtest(aryDelete(opts, "-h"))) {
          invokeArgs.unshift("help");
        }
        return this.invoke(subcommandClass, ...invokeArgs);
      },
      writable: true,
      configurable: true,
    });
    rbClearMethodCache();
    this.methodAdded(subcommand);
    for (const [, command] of Object.entries(subcommandClass.commands())) {
      command.ancestorName = subcommand;
    }
  }
  declare static subtask: typeof Thor.subcommand;

  static checkUnknownOptionsBang(this: ThorClass, options: CheckUnknownOptions = {}): unknown {
    if (!Object.hasOwn(this, "_checkUnknownOptions") || !rtest(this._checkUnknownOptions)) {
      this._checkUnknownOptions = {};
    }
    for (const [key, value] of Object.entries(options)) {
      if (rtest(value)) {
        (this._checkUnknownOptions as CheckUnknownOptions)[key] = rbFArray(value);
      } else {
        delete (this._checkUnknownOptions as CheckUnknownOptions)[key];
      }
    }
    return this._checkUnknownOptions;
  }

  static isCheckUnknownOptions(this: ThorClass, config: Config): boolean {
    const options = this.checkUnknownOptions() as { only?: string[]; except?: string[] } | false;
    if (!rtest(options)) return false;

    const command = config.currentCommand;
    if (!rtest(command)) return true;

    const name = command.name;

    if (this.subcommands().includes(name)) {
      return false;
    } else if (rtest((options as CheckUnknownOptions).except)) {
      return !(options as { except: string[] }).except.includes(name);
    } else if (rtest((options as CheckUnknownOptions).only)) {
      return (options as { only: string[] }).only.includes(name);
    } else {
      return true;
    }
  }

  static stopOnUnknownOptionBang(this: ThorClass, ...commandNames: string[]): string[] {
    return (this._stopOnUnknownOption = [
      ...new Set([...this.stopOnUnknownOption(), ...commandNames]),
    ]);
  }

  static isStopOnUnknownOption(this: ThorClass, command: Command | null): boolean {
    return rtest(command) && this.stopOnUnknownOption().includes(command.name);
  }

  static disableRequiredCheckBang(this: ThorClass, ...commandNames: string[]): string[] {
    return (this._disableRequiredCheck = [
      ...new Set([...this.disableRequiredCheck(), ...commandNames]),
    ]);
  }

  static isDisableRequiredCheck(this: ThorClass, command: Command | null): boolean {
    return rtest(command) && this.disableRequiredCheck().includes(command.name);
  }

  static isCommandExists(this: ThorClass, commandName: string): boolean {
    return Object.keys(this.commands()).includes(this.normalizeCommandName(commandName));
  }

  /** @internal */
  static methodExclusiveOptionNames(this: ThorClass): string[][] {
    if (
      !Object.hasOwn(this, "_methodExclusiveOptionNames") ||
      !rtest(this._methodExclusiveOptionNames)
    ) {
      this._methodExclusiveOptionNames = [];
    }
    return this._methodExclusiveOptionNames;
  }

  /** @internal */
  static methodAtLeastOneOptionNames(this: ThorClass): string[][] {
    if (
      !Object.hasOwn(this, "_methodAtLeastOneOptionNames") ||
      !rtest(this._methodAtLeastOneOptionNames)
    ) {
      this._methodAtLeastOneOptionNames = [];
    }
    return this._methodAtLeastOneOptionNames;
  }

  /** @internal */
  protected static stopOnUnknownOption(this: ThorClass): string[] {
    if (!Object.hasOwn(this, "_stopOnUnknownOption") || !rtest(this._stopOnUnknownOption)) {
      this._stopOnUnknownOption = [];
    }
    return this._stopOnUnknownOption;
  }

  /** @internal */
  protected static disableRequiredCheck(this: ThorClass): string[] {
    if (!Object.hasOwn(this, "_disableRequiredCheck") || !rtest(this._disableRequiredCheck)) {
      this._disableRequiredCheck = ["help"];
    }
    return this._disableRequiredCheck;
  }

  /** @internal */
  static printExclusiveOptions(
    this: ThorClass,
    shell: Basic,
    command: Command | null = null,
  ): void {
    let opts: string[][] = [];
    if (!(command == null)) opts = command.methodExclusiveOptionNames();
    opts = opts.concat(this.classExclusiveOptionNames());
    if (opts.length !== 0) {
      shell.say("Exclusive Options:");
      shell.printTable(
        opts.map((ex) => ex.map((e) => `--${e}`)),
        { indent: 2 },
      );
      shell.say();
    }
  }

  /** @internal */
  static printAtLeastOneRequiredOptions(
    this: ThorClass,
    shell: Basic,
    command: Command | null = null,
  ): void {
    let opts: string[][] = [];
    if (!(command == null)) opts = command.methodAtLeastOneOptionNames();
    opts = opts.concat(this.classAtLeastOneOptionNames());
    if (opts.length !== 0) {
      shell.say("Required At Least One:");
      shell.printTable(
        opts.map((ex) => ex.map((e) => `--${e}`)),
        { indent: 2 },
      );
      shell.say();
    }
  }

  /** @internal */
  static async dispatch(
    this: ThorClass,
    meth: string | null | undefined,
    givenArgs: unknown[],
    givenOpts: unknown[] | Record<string, unknown> | null,
    config: BaseConfig,
    block?: (instance: Instance) => void,
  ): Promise<unknown> {
    if (!rtest(meth)) meth = this.retrieveCommandName(givenArgs);
    let command: Command | undefined = this.allCommands()[this.normalizeCommandName(meth)];

    if (!rtest(command) && rtest(config.invokedViaSubcommand)) {
      givenArgs.unshift(meth);
      command = this.allCommands()[this.normalizeCommandName(this.defaultCommand())];
    }

    let args: unknown[];
    let opts: unknown[] | Record<string, unknown> | null;
    if (rtest(command)) {
      [args, opts] = Options.split(givenArgs);
      if (rtest(this.isStopOnUnknownOption(command)) && args.length !== 0) {
        opts.forEach((opt) => args.push(opt));
        opts.length = 0;
      }
    } else {
      args = givenArgs;
      opts = null;
      command = new (this.dynamicCommandClass())(meth!);
    }

    opts = givenOpts || opts || [];
    config.currentCommand = command;
    config.commandOptions = command.options;

    const instance = new this(args, opts, config) as unknown as Instance;
    if (block !== undefined) block(instance);
    args = instance.args;
    const trailing = arySlice(args, new Range(this.arguments().length, -1));
    return await instance.invokeCommand(command, trailing || []);
  }

  /** @internal */
  static banner(
    this: ThorClass,
    command: Command,
    namespace: unknown = null,
    subcommand: unknown = false,
  ): string {
    return stringSplit(command.formattedUsage(this, rbGvGet("$thor_runner"), subcommand), "\n")
      .map((formattedUsage) => `${this.basename() ?? ""} ${formattedUsage}`)
      .join("\n");
  }

  /** @internal */
  static baseclass(this: ThorClass): typeof Thor {
    return Thor;
  }

  /** @internal */
  static dynamicCommandClass(this: ThorClass): typeof DynamicCommand {
    return DynamicCommand;
  }

  /**
   * @internal
   * @inventedArm kebabCase — PERMANENT
   */
  static createCommand(this: ThorClass, meth: string): boolean {
    if (!Object.hasOwn(this, "_usage") || !rtest(this._usage)) this._usage = null;
    if (!Object.hasOwn(this, "_desc") || !rtest(this._desc)) this._desc = null;
    if (!Object.hasOwn(this, "_longDesc") || !rtest(this._longDesc)) this._longDesc = null;
    if (!Object.hasOwn(this, "_longDescWrap") || !rtest(this._longDescWrap)) {
      this._longDescWrap = null;
    }
    if (!Object.hasOwn(this, "_hide") || !rtest(this._hide)) this._hide = null;

    if (rtest(this._usage) && rtest(this._desc)) {
      const baseClass = rtest(this._hide) ? HiddenCommand : Command;
      const relations = {
        exclusiveOptionNames: this.methodExclusiveOptionNames(),
        atLeastOneOptionNames: this.methodAtLeastOneOptionNames(),
      };
      this.commands()[kebabCase(meth)] = new baseClass(
        meth,
        this._desc,
        this._longDesc,
        this._longDescWrap!,
        this._usage,
        this.methodOptions(),
        relations,
      );
      this._usage = this._desc = this._longDesc = this._longDescWrap = null;
      this._methodOptions = this._hide = null;
      this._methodExclusiveOptionNames = this._methodAtLeastOneOptionNames = null;
      return true;
    } else if (rtest(this.allCommands()[kebabCase(meth)]) || meth === "method_missing") {
      return true;
    } else {
      puts.call(
        STDOUT,
        `[WARNING] Attempted to create command ${rbInspect(meth)} without usage or description. ` +
          "Call desc if you want this method to be available as command or declare it inside a " +
          `no_commands{} block. Invoked from ${rbInspect(rbFCaller()[1])}.`,
      );
      return false;
    }
  }
  /** @internal */
  declare static createTask: typeof Thor.createCommand;

  /** @internal */
  static initializeAdded(this: ThorClass): void {
    Object.assign(this.classOptions(), this.methodOptions());
    this._methodOptions = null;
  }

  /** @internal */
  static retrieveCommandName(this: ThorClass, args: unknown[]): string | null | undefined {
    const meth = args.length !== 0 ? rbObjAsString(args[0] ?? null) : null;
    if (rtest(meth) && (rtest(this.map()[meth]) || !/^-/m.test(meth))) {
      return args.shift() as string | null | undefined;
    }
    return null;
  }
  /** @internal */
  declare static retrieveTaskName: typeof Thor.retrieveCommandName;

  /**
   * @internal
   * @inventedArm kebabCase — PERMANENT
   */
  static normalizeCommandName(this: ThorClass, meth: string | null | undefined): string {
    if (!rtest(meth)) return kebabCase(toS(this.defaultCommand()));

    const possibilities = this.findCommandPossibilities(meth);
    if (possibilities.length > 1) {
      throw new AmbiguousTaskError(
        `Ambiguous command ${meth} matches [${possibilities.join(", ")}]`,
      );
    }

    if (possibilities.length === 0) {
      meth ??= this.defaultCommand();
    } else if (rtest(this.map()[meth])) {
      meth = this.map()[meth];
    } else {
      meth = possibilities[0] ?? null;
    }

    return kebabCase(isSymbol(meth) ? symbolToS(meth) : toS(meth));
  }
  /** @internal */
  declare static normalizeTaskName: typeof Thor.normalizeCommandName;

  /**
   * @internal
   * @inventedArm replaceAll — PERMANENT
   */
  static findCommandPossibilities(this: ThorClass, meth: string): string[] {
    const len = (isSymbol(meth) ? symbolToS(meth) : toS(meth)).length;
    const folded = (isSymbol(meth) ? symbolToS(meth) : toS(meth)).replaceAll("_", "-");
    const possibilities = sort(
      Object.keys({
        ...Object.fromEntries(
          Object.entries(this.allCommands()).filter(([, v]) => !(v instanceof HiddenCommand)),
        ),
        ...this.map(),
      }).filter((n) => meth === n.slice(0, len) || folded === n.slice(0, len)),
    );
    const uniquePossibilities = [
      ...new Set(possibilities.map((k) => (rtest(this.map()[k]) ? this.map()[k] : k))),
    ];

    if (possibilities.includes(meth)) {
      return [meth];
    } else if (possibilities.includes(folded)) {
      return [folded];
    } else if (uniquePossibilities.length === 1) {
      return uniquePossibilities;
    } else {
      return possibilities;
    }
  }
  /** @internal */
  declare static findTaskPossibilities: typeof Thor.findCommandPossibilities;

  /** @internal */
  static subcommandHelp(this: ThorClass, cmd: string): void {
    this.desc("help [COMMAND]", "Describe subcommands or one specific subcommand");
    const prototype = this.prototype;
    Object.defineProperty(prototype, "help", {
      value: function (this: object, command: string | null = null, subcommand: unknown = true) {
        return (
          Object.getPrototypeOf(prototype) as {
            help(command: unknown, subcommand: unknown): unknown;
          }
        ).help.call(this, command, subcommand);
      },
      writable: true,
      configurable: true,
    });
    rbClearMethodCache();
    this.methodAdded("help");
  }
  /** @internal */
  declare static subtaskHelp: typeof Thor.subcommandHelp;

  /** @internal */
  static sortCommandsBang(this: ThorClass, list: string[][]): string[][] {
    return list.sort((a, b) => rbCmpint(cmp(a[0], b[0]), a[0], b[0]));
  }

  /**
   * @inlinedFrom Thor::Shell#initialize thor/v1.5.0/lib/thor/shell.rb:44-48
   * @inlinedFrom Thor::Invocation#initialize thor/v1.5.0/lib/thor/invocation.rb:23-27
   * @inlinedFrom Thor::Base#initialize thor/v1.5.0/lib/thor/base.rb:54-114
   * @inventedArm if — PERMANENT
   */
  constructor(
    args: unknown[] = [],
    localOptions: unknown = {},
    config: BaseConfig & {
      behavior?: string | null;
      destinationRoot?: string | null;
      shell?: Basic | null;
    } = {},
  ) {
    if (isModuleIncluded(new.target, Actions)) {
      (this as unknown as Host).behavior = (() => {
        switch (isSymbol(config.behavior) ? symbolToS(config.behavior) : toS(config.behavior)) {
          case "force":
          case "skip":
            (this as unknown as Host)._cleanupOptionsAndSet(
              localOptions as Record<string, unknown>,
              config.behavior!,
            );
            return "invoke";
          case "revoke":
            return "revoke";
          default:
            return "invoke";
        }
      })();
    }

    (this as unknown as Host)._invocations =
      (config.invocations as Host["_invocations"] | undefined) ||
      new Hash<unknown, string[]>((h, k) => {
        const v: string[] = [];
        h.set(k, v);
        return v;
      });
    (this as unknown as Host)._initializer = [args, localOptions, config];

    const klass = this.constructor as unknown as BaseClass;
    let parseOptions = klass.classOptions();

    const commandOptions = hashDelete(config, "commandOptions") as Record<string, Option> | null;
    if (rtest(commandOptions)) parseOptions = { ...parseOptions, ...commandOptions };

    let arrayOptions: unknown[];
    let hashOptions: Record<string, unknown>;
    if (Array.isArray(localOptions)) {
      arrayOptions = localOptions;
      hashOptions = {};
    } else {
      arrayOptions = [];
      hashOptions = localOptions as Record<string, unknown>;
    }

    const currentCommand = config.currentCommand ?? null;
    const stopOnUnknown = klass.isStopOnUnknownOption(currentCommand);

    const relations: Relations =
      currentCommand == null
        ? { exclusiveOptionNames: [], atLeastOneOptionNames: [] }
        : currentCommand.optionsRelation;

    klass.classExclusiveOptionNames().map((n) => relations.exclusiveOptionNames!.push(n));
    klass.classAtLeastOneOptionNames().map((n) => relations.atLeastOneOptionNames!.push(n));

    const disableRequiredCheck = klass.isDisableRequiredCheck(currentCommand);

    const opts = new Options(
      parseOptions,
      hashOptions,
      stopOnUnknown,
      disableRequiredCheck,
      relations,
    );

    (this as unknown as Host).options = opts.parse(arrayOptions);
    if (rtest(config.classOptions)) {
      (this as unknown as Host).options = config.classOptions.merge(
        (this as unknown as Host).options,
      ) as Host["options"];
    }

    if (klass.isCheckUnknownOptions(config)) opts.checkUnknownBang();

    let toParse = args;
    if (!klass.isStrictArgsPosition(config)) toParse = toParse.concat(opts.remaining());

    const thorArgs = new Arguments(klass.arguments());
    for (const [k, v] of Object.entries(thorArgs.parse(toParse))) rbFSend(this, `${k}=`, v);
    (this as unknown as Host)._args = thorArgs.remaining();

    (this as unknown as Host).shell = config.shell as Basic;
    if (rbObjRespondTo((this as unknown as Host).shell, "base"))
      (this as unknown as Host).shell.base ||= this as never;

    if (isModuleIncluded(new.target, Actions))
      (this as unknown as Host).destinationRoot = config.destinationRoot as string;
  }

  async help(command: string | null = null, subcommand: unknown = false): Promise<void> {
    const klass = this.constructor as ThorClass;
    const shell = this.shell;
    if (rtest(command)) {
      if (klass.subcommands().includes(command)) {
        await klass.subcommandClasses()[command].help(shell, true);
      } else {
        klass.commandHelp(shell, command);
      }
    } else {
      await klass.help(shell, subcommand);
    }
  }

  /** @missingRailsName class — PERMANENT */
  tree(this: Thor & Host): void {
    this.buildCommandTree(this.constructor as ThorClass, "");
  }

  /** @internal */
  protected buildCommandTree(this: Thor & Host, klass: ThorClass, indent: string): void {
    if (klass !== Thor) {
      this.say(`${indent}${klass.namespace() ?? "default"}`, ":blue");
      indent = `${indent}  `;
    }

    const visibleCommands = Object.entries(klass.commands()).filter(
      ([, cmd]) => !(cmd.isHidden() || cmd.name === "help"),
    );
    const commandsCount = visibleCommands.length;
    sort(visibleCommands).forEach(([commandName, command], i) => {
      const description = stringSplit(command.description!, "\n")[0] ?? "";
      const icon = i === commandsCount - 1 ? "└─" : "├─";
      this.say(`${indent}${icon} `, null, false);
      this.say(commandName, ":green", false);
      if (description !== "") this.say(` (${description})`);
    });

    for (const [, subclass] of Object.entries(klass.subcommandClasses())) {
      this.buildCommandTree(subclass, indent);
    }
  }
}

rbSetClassPathString(Argument, Thor, "Argument");
rbSetClassPathString(Arguments, Thor, "Arguments");
rbSetClassPathString(Option, Thor, "Option");
rbSetClassPathString(Options, Thor, "Options");
constSet(Thor, "Command", Command);
constSet(Thor, "Task", Command);
constSet(Thor, "HiddenCommand", HiddenCommand);
constSet(Thor, "HiddenTask", HiddenCommand);
constSet(Thor, "DynamicCommand", DynamicCommand);
constSet(Thor, "DynamicTask", DynamicCommand);
constSet(Thor, "CoreExt", CoreExt);
constSet(CoreExt, "HashWithIndifferentAccess", HashWithIndifferentAccess);

Thor.defaultTask = Thor.defaultCommand;
Thor.options = Thor.methodOptions;
Thor.option = Thor.methodOption;
Thor.exclusive = Thor.methodExclusive;
Thor.atLeastOne = Thor.methodAtLeastOne;
Thor.subtasks = Thor.subcommands;
Thor.subtask = Thor.subcommand;
Thor.createTask = Thor.createCommand;
Thor.subtaskHelp = Thor.subcommandHelp;
Thor.taskHelp = Thor.commandHelp;
Thor.printableTasks = Thor.printableCommands;
Thor.retrieveTaskName = Thor.retrieveCommandName;
Thor.normalizeTaskName = Thor.normalizeCommandName;
Thor.findTaskPossibilities = Thor.findCommandPossibilities;

include(Thor, Base);

(Thor as ThorClass).map(new Map([[HELP_MAPPINGS, ":help"]]));

(Thor as ThorClass).desc("help [COMMAND]", "Describe available commands or one specific command");
(Thor as ThorClass).methodAdded("help");

(Thor as ThorClass).map(new Map([[TREE_MAPPINGS, ":tree"]]));

(Thor as ThorClass).desc("tree", "Print a tree of all available commands");
(Thor as ThorClass).methodAdded("tree");

import "./constants.generated.js";

TopLevel.Thor = Thor;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Thor?: typeof Thor;
  }
}
