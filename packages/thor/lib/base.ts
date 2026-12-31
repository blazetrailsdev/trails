import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { aryDeleteIf } from "@blazetrails/ruby-compat/array";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { Hash, hashDelete } from "@blazetrails/ruby-compat/hash";
import {
  extend,
  include,
  included,
  rbObjClone,
  rbObjDup,
  rbObjIsKindOf,
  rbClearMethodCache,
} from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import {
  kebabCase,
  rbFSend,
  rbInspect,
  rbModAttrReader,
  rbModUndefMethod,
  rbModAttrWriter,
  rbModName,
  rbModMethodDefined,
  rbObjAsString,
  rbObjIvarGet,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { env, rbArgv, rbProgname } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { TypeError } from "@blazetrails/ruby-compat/type-error";
import { rbGvGet } from "@blazetrails/ruby-compat/variable";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import type { Command } from "./command.js";
import { Invocation } from "./invocation.js";
import { Error as ThorError, InvocationError, UndefinedCommandError } from "./error.js";
import { NestedContext } from "./nested-context.js";
import type {
  HashWithIndifferentAccess,
  ThorOptions,
} from "./core-ext/hash-with-indifferent-access.js";
import { Argument, type ArgumentOptions } from "./parser/argument.js";
import { Option, type OptionOptions } from "./parser/option.js";
import { Base as ThorBase, Shell } from "./shell.js";
import type { Basic } from "./shell/basic.js";
import { namespaceFromThorClass } from "./util.js";

export const HELP_MAPPINGS = ["-h", "-?", "--help", "-D"];
export const TREE_MAPPINGS = ["-t", "--tree"];

export const THOR_RESERVED_WORDS = [
  "invoke",
  "shell",
  "options",
  "behavior",
  "root",
  "destinationRoot",
  "relativeRoot",
  "action",
  "addFile",
  "createFile",
  "inRoot",
  "inside",
  "run",
  "runRubyScript",
];

export const TEMPLATE_EXTNAME = ".tt";

export function deprecationWarning(message: string): void {
  if (env["THOR_SILENCE_DEPRECATION"] == null) {
    warn(
      `Deprecation warning: ${message}\n` +
        "You can silence deprecations warning by setting the environment variable THOR_SILENCE_DEPRECATION.",
    );
  }
}

export type Relations = { exclusiveOptionNames?: string[][]; atLeastOneOptionNames?: string[][] };

type RelationBlock = (this: BaseClass) => unknown;

export interface BaseConfig {
  commandOptions?: Record<string, Option> | null;
  currentCommand?: Command | null;
  classOptions?: HashWithIndifferentAccess | null;
  shell?: Basic | null;
  debug?: unknown;
  [key: string]: unknown;
}

type OptionGroups = Map<string | null, Option[]>;

export interface Base<Options = ThorOptions<Record<string, unknown>>> {
  options: Options;
  parentOptions: unknown;
  args: unknown[];
  /** @internal */
  _args: unknown[];
}

export interface BaseClass {
  prototype: object;
  /** @internal */
  _checkUnknownOptions?: unknown;
  /** @internal */
  _checkDefaultType?: boolean | null;
  /** @internal */
  _strictArgsPosition?: unknown;
  /** @internal */
  _arguments?: Argument[];
  /** @internal */
  _classOptions?: Record<string, Option>;
  /** @internal */
  _classExclusiveOptionNames?: string[][];
  /** @internal */
  _classAtLeastOneOptionNames?: string[][];
  /** @internal */
  _group?: string;
  /** @internal */
  _commands?: Record<string, Command>;
  /** @internal */
  _allCommands?: Record<string, Command>;
  /** @internal */
  _noCommandsContext?: NestedContext;
  /** @internal */
  _namespace?: string;
  banner(command: Command): string | Promise<string>;
  attrReader(...names: string[]): void;
  attrWriter(...names: string[]): void;
  attrAccessor(...names: string[]): void;
  checkUnknownOptionsBang(): void;
  checkUnknownOptions(): unknown;
  isCheckUnknownOptions(config: BaseConfig): boolean;
  checkDefaultTypeBang(): void;
  allowIncompatibleDefaultTypeBang(): void;
  checkDefaultType(): boolean | null;
  isStopOnUnknownOption(commandName: unknown): boolean;
  isDisableRequiredCheck(commandName: unknown): boolean;
  strictArgsPositionBang(): void;
  strictArgsPosition(): unknown;
  isStrictArgsPosition(config: BaseConfig): boolean;
  argument(name: string, options?: ArgumentOptions & { optional?: unknown }): void;
  arguments(): Argument[];
  classOptions(options?: Record<string, unknown> | null): Record<string, Option>;
  classOption(name: string, options?: OptionOptions): Option;
  classExclusive(...args: unknown[]): string[][];
  classAtLeastOne(...args: unknown[]): string[][];
  classExclusiveOptionNames(): string[][];
  classAtLeastOneOptionNames(): string[][];
  removeArgument(...names: unknown[]): void;
  removeClassOption(...names: string[]): void;
  group(name?: string | null): string;
  commands(): Record<string, Command>;
  allCommands(): Record<string, Command>;
  removeCommand(...names: unknown[]): void;
  noCommands<T>(block: () => T): T;
  noCommandsContext(): NestedContext;
  isNoCommands(): boolean;
  namespace(name?: string | null): string;
  start(givenArgs?: string[], config?: BaseConfig): Promise<unknown>;
  publicCommand(...names: string[]): void;
  handleNoCommandError(command: string, hasNamespace?: unknown): never;
  handleArgumentError(command: Command, error: unknown, args: unknown[], arity: unknown): never;
  isExitOnFailure(): boolean;
  classOptionsHelp(shell: Basic, groups?: OptionGroups): void;
  printOptions(shell: Basic, options: Option[], groupName?: string | null): void;
  isThorReservedWord(word: string, type: string): boolean;
  buildOption(name: string, options: OptionOptions, scope: Record<string, Option>): Option;
  buildOptions(options: Record<string, unknown>, scope: Record<string, Option>): void;
  findAndRefreshCommand(name: string): Command;
  methodAdded(meth: string): void;
  fromSuperclass(method: string, defaultValue?: unknown): unknown;
  basename(): string | null;
  baseclass(): unknown;
  createCommand(meth: string): unknown;
  initializeAdded(): void;
  dispatch(
    command: unknown,
    givenArgs: string[],
    givenOpts: unknown,
    config: BaseConfig,
    block?: (instance: Base) => void,
  ): unknown;
  registerOptionsRelationFor(target: string, relation: string, ...args: unknown[]): string[][];
  builtOptionNames(target: string, opt: { for?: string }, block: RelationBlock): string[];
  commandScopeMember(name: string, options?: { for?: string }): unknown;
}

rbModAttrReader({ prototype: ThorBase }, "options", "parentOptions", "args");
rbModAttrWriter({ prototype: ThorBase }, "options", "parentOptions", "args");

function subclasses(this: object): BaseClass[] {
  return ((this as { _subclasses?: BaseClass[] })._subclasses ||= []);
}

function registerKlassFile(klass: BaseClass): void {
  if (!Base.subclasses().includes(klass)) Base.subclasses().push(klass);
}

export const ClassMethods = {
  attrReader(this: BaseClass, ...names: string[]): void {
    this.noCommands(() => rbModAttrReader(this, ...names));
  },

  attrWriter(this: BaseClass, ...names: string[]): void {
    this.noCommands(() => rbModAttrWriter(this, ...names));
  },

  attrAccessor(this: BaseClass, ...names: string[]): void {
    this.noCommands(() => {
      rbModAttrReader(this, ...names);
      rbModAttrWriter(this, ...names);
    });
  },

  checkUnknownOptionsBang(this: BaseClass): void {
    this._checkUnknownOptions = true;
  },

  checkUnknownOptions(this: BaseClass): unknown {
    if (!Object.hasOwn(this, "_checkUnknownOptions") || !rtest(this._checkUnknownOptions)) {
      this._checkUnknownOptions = this.fromSuperclass("checkUnknownOptions", false);
    }
    return this._checkUnknownOptions;
  },

  isCheckUnknownOptions(this: BaseClass, config: BaseConfig): boolean {
    return rtest(this.checkUnknownOptions());
  },

  checkDefaultTypeBang(this: BaseClass): void {
    this._checkDefaultType = true;
  },

  allowIncompatibleDefaultTypeBang(this: BaseClass): void {
    this._checkDefaultType = false;
  },

  checkDefaultType(this: BaseClass): boolean | null {
    if (!Object.hasOwn(this, "_checkDefaultType")) {
      this._checkDefaultType = this.fromSuperclass("checkDefaultType", null) as boolean | null;
    }
    return this._checkDefaultType!;
  },

  isStopOnUnknownOption(this: BaseClass, commandName: unknown): boolean {
    return false;
  },

  isDisableRequiredCheck(this: BaseClass, commandName: unknown): boolean {
    return false;
  },

  strictArgsPositionBang(this: BaseClass): void {
    this._strictArgsPosition = true;
  },

  strictArgsPosition(this: BaseClass): unknown {
    if (!Object.hasOwn(this, "_strictArgsPosition") || !rtest(this._strictArgsPosition)) {
      this._strictArgsPosition = this.fromSuperclass("strictArgsPosition", false);
    }
    return this._strictArgsPosition;
  },

  isStrictArgsPosition(this: BaseClass, config: BaseConfig): boolean {
    return rtest(this.strictArgsPosition());
  },

  argument(
    this: BaseClass,
    name: string,
    options: ArgumentOptions & { optional?: unknown } = {},
  ): void {
    this.isThorReservedWord(name, "argument");
    this.noCommands(() => this.attrAccessor(name));

    let required: unknown;
    if ("optional" in options) {
      required = !rtest(options.optional);
    } else if ("required" in options) {
      required = options.required;
    } else {
      required = options.default == null;
    }

    this.removeArgument(name);

    if (rtest(required)) {
      this.arguments().forEach((argument) => {
        if (rtest(argument.isRequired())) return;
        throw new ArgumentError(
          `You cannot have ${rbInspect(rbObjAsString(name))} as required argument after ` +
            `the non-required argument ${rbInspect(argument.humanName)}.`,
        );
      });
    }

    options.required = required;

    this.arguments().push(new Argument(name, options));
  },

  arguments(this: BaseClass): Argument[] {
    return (this._arguments =
      (rbObjIvarGet(this, "@_arguments") as Argument[] | null) ||
      (this.fromSuperclass("arguments", []) as Argument[]));
  },

  classOptions(
    this: BaseClass,
    options: Record<string, unknown> | null = null,
  ): Record<string, Option> {
    this._classOptions =
      (rbObjIvarGet(this, "@_class_options") as Record<string, Option> | null) ||
      (this.fromSuperclass("classOptions", {}) as Record<string, Option>);
    if (rtest(options)) this.buildOptions(options, this._classOptions);
    return this._classOptions;
  },

  classOption(this: BaseClass, name: string, options: OptionOptions = {}): Option {
    if (typeof name !== "string") {
      throw new ArgumentError(`Expected a Symbol or String, got ${rbInspect(name)}`);
    }
    return this.buildOption(name, options, this.classOptions());
  },

  classExclusive(this: BaseClass, ...args: unknown[]): string[][] {
    return this.registerOptionsRelationFor("classOptions", "classExclusiveOptionNames", ...args);
  },

  classAtLeastOne(this: BaseClass, ...args: unknown[]): string[][] {
    return this.registerOptionsRelationFor("classOptions", "classAtLeastOneOptionNames", ...args);
  },

  classExclusiveOptionNames(this: BaseClass): string[][] {
    return (this._classExclusiveOptionNames =
      (rbObjIvarGet(this, "@_class_exclusive_option_names") as string[][] | null) ||
      (this.fromSuperclass("classExclusiveOptionNames", []) as string[][]));
  },

  classAtLeastOneOptionNames(this: BaseClass): string[][] {
    return (this._classAtLeastOneOptionNames =
      (rbObjIvarGet(this, "@_class_at_least_one_option_names") as string[][] | null) ||
      (this.fromSuperclass("classAtLeastOneOptionNames", []) as string[][]));
  },

  removeArgument(this: BaseClass, ...names: unknown[]): void {
    const options = (rbObjIsKindOf(names.at(-1) ?? null, Hash) ? names.pop() : {}) as {
      undefine?: unknown;
    };

    names.forEach((name) => {
      aryDeleteIf(this.arguments(), (a) => a.name === rbObjAsString(name));
      if (rtest(options.undefine)) {
        rbModUndefMethod(this, rbObjAsString(name), `${rbObjAsString(name)}=`);
      }
    });
  },

  removeClassOption(this: BaseClass, ...names: string[]): void {
    names.forEach((name) => {
      delete this.classOptions()[name];
    });
  },

  group(this: BaseClass, name: string | null = null): string {
    if (rtest(name)) {
      return (this._group = rbObjAsString(name));
    } else {
      if (!Object.hasOwn(this, "_group") || !rtest(this._group)) {
        this._group = this.fromSuperclass("group", "standard") as string;
      }
      return this._group;
    }
  },

  commands(this: BaseClass): Record<string, Command> {
    if (!Object.hasOwn(this, "_commands")) this._commands = Object.create(null);
    return this._commands!;
  },
  tasks: undefined as unknown as BaseClass["commands"],

  allCommands(this: BaseClass): Record<string, Command> {
    if (!Object.hasOwn(this, "_allCommands")) {
      this._allCommands = this.fromSuperclass("allCommands", Object.create(null)) as Record<
        string,
        Command
      >;
    }
    return Object.assign(this._allCommands!, this.commands());
  },
  allTasks: undefined as unknown as BaseClass["allCommands"],

  /** @inventedArm kebabCase — PERMANENT */
  removeCommand(this: BaseClass, ...names: unknown[]): void {
    const options = (rbObjIsKindOf(names.at(-1) ?? null, Hash) ? names.pop() : {}) as {
      undefine?: unknown;
    };

    names.forEach((name) => {
      delete this.commands()[kebabCase(rbObjAsString(name))];
      delete this.allCommands()[kebabCase(rbObjAsString(name))];
      if (rtest(options.undefine)) {
        rbModUndefMethod(this, rbObjAsString(name));
      }
    });
  },
  removeTask: undefined as unknown as BaseClass["removeCommand"],

  noCommands<T>(this: BaseClass, block: () => T): T {
    return this.noCommandsContext().enter(block);
  },
  noTasks: undefined as unknown as BaseClass["noCommands"],

  noCommandsContext(this: BaseClass): NestedContext {
    return (this._noCommandsContext =
      (rbObjIvarGet(this, "@_no_commands_context") as NestedContext | null) || new NestedContext());
  },

  isNoCommands(this: BaseClass): boolean {
    return this.noCommandsContext().isEntered();
  },

  /** @inventedArm registerKlassFile — PERMANENT */
  namespace(this: BaseClass, name: string | null = null): string {
    if (rtest(name)) {
      Base.registerKlassFile(this);
      return (this._namespace = rbObjAsString(name));
    } else {
      if (!Object.hasOwn(this, "_namespace") || !rtest(this._namespace)) {
        this._namespace = namespaceFromThorClass(this);
      }
      return this._namespace;
    }
  },

  async start(
    this: BaseClass,
    givenArgs: string[] = rbArgv(),
    config: BaseConfig = {},
  ): Promise<unknown> {
    try {
      config.shell ||= new ThorBase.shell();
      return await this.dispatch(null, rbObjDup(givenArgs), null, config);
    } catch (e) {
      if (e instanceof ThorError) {
        if (rtest(config.debug) || env["THOR_DEBUG"] === "1") {
          throw e;
        } else {
          config.shell!.error(e.message);
        }
        if (this.isExitOnFailure()) exit(false);
        return null;
      } else if (e instanceof Errno.EPIPE) {
        return exit(true);
      }
      throw e;
    }
  },

  publicCommand(this: BaseClass, ...names: string[]): void {
    names.forEach((name) => {
      const prototype = this.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
      if (descriptor === undefined || ("value" in descriptor && descriptor.value === undefined))
        Object.defineProperty(this.prototype, name, {
          value: function (this: object, ...args: unknown[]) {
            return (
              Object.getPrototypeOf(prototype) as Record<string, (...args: unknown[]) => unknown>
            )[name].apply(this, args);
          },
          writable: true,
          configurable: true,
        });
      rbClearMethodCache();
      this.methodAdded(name);
    });
  },
  publicTask: undefined as unknown as BaseClass["publicCommand"],

  handleNoCommandError(
    this: BaseClass,
    command: string,
    hasNamespace: unknown = rbGvGet("$thor_runner"),
  ): never {
    throw new UndefinedCommandError(
      command,
      Object.keys(this.allCommands()),
      rtest(hasNamespace) ? this.namespace() : null,
    );
  },
  handleNoTaskError: undefined as unknown as BaseClass["handleNoCommandError"],

  handleArgumentError(
    this: BaseClass,
    command: Command,
    error: unknown,
    args: unknown[],
    arity: unknown,
  ): never {
    const name = [command.ancestorName, command.name].filter((x) => x != null).join(" ");
    let msg = `ERROR: "${this.basename() ?? ""} ${name}" was called with `;
    if (args.length === 0) msg += "no arguments";
    if (!(args.length === 0)) msg += "arguments " + rbInspect(args);
    msg += `\nUsage: "${stringSplit(this.banner(command) as string, "\n").join('"\n       "')}"`;
    throw new InvocationError(msg);
  },

  isExitOnFailure(this: BaseClass): boolean {
    deprecationWarning(
      `Thor exit with status 0 on errors. To keep this behavior, you must define \`exit_on_failure?\` in \`${rbModName(this) ?? ""}\``,
    );
    return false;
  },

  /** @internal */
  classOptionsHelp(this: BaseClass, shell: Basic, groups: OptionGroups = new Map()): void {
    for (const [, value] of Object.entries(this.classOptions())) {
      if (!groups.has(value.group)) groups.set(value.group, []);
      groups.get(value.group)!.push(value);
    }

    const globalOptions = hashDelete(groups, null) || [];
    this.printOptions(shell, globalOptions);

    groups.forEach((options, groupName) => {
      this.printOptions(shell, options, groupName);
    });
  },

  /** @internal */
  printOptions(
    this: BaseClass,
    shell: Basic,
    options: Option[],
    groupName: string | null = null,
  ): void {
    if (options.length === 0) return;

    const list: string[][] = [];
    const padding = Math.max(0, ...options.map((o) => o.aliasesForUsage().length));
    options.forEach((option) => {
      if (rtest(option.hide)) return;
      const item = [option.usage(padding)];
      item.push(option.description != null ? `# ${option.description}` : "");

      list.push(item);
      if (rtest(option.isShowDefault())) list.push(["", `# Default: ${option.printDefault()}`]);
      if (rtest(option.enum)) list.push(["", `# Possible values: ${option.enumToS()}`]);
    });

    shell.say(groupName != null ? `${groupName} options:` : "Options:");
    shell.printTable(list, { indent: 2 });
    shell.say("");
  },

  /** @internal */
  isThorReservedWord(this: BaseClass, word: string, type: string): boolean {
    if (!THOR_RESERVED_WORDS.includes(rbObjAsString(word))) return false;
    throw new RuntimeError(
      `${rbInspect(word)} is a Thor reserved word and cannot be defined as ${type}`,
    );
  },

  /** @internal */
  buildOption(
    this: BaseClass,
    name: string,
    options: OptionOptions,
    scope: Record<string, Option>,
  ): Option {
    return (scope[name] = new Option(
      name,
      Object.assign({ checkDefaultType: this.checkDefaultType() } as OptionOptions, options),
    ));
  },

  /** @internal */
  buildOptions(
    this: BaseClass,
    options: Record<string, unknown>,
    scope: Record<string, Option>,
  ): void {
    for (const [key, value] of Object.entries(options)) {
      scope[key] = Option.parse(key, value);
    }
  },

  /**
   * @internal
   * @inventedArm kebabCase — PERMANENT
   */
  findAndRefreshCommand(this: BaseClass, name: string): Command {
    let command: Command | undefined;
    const key = kebabCase(rbObjAsString(name));
    if (this.commands()[key] != null) {
      return this.commands()[key];
    } else if ((command = this.allCommands()[key]) != null) {
      return (this.commands()[key] = rbObjClone(command));
    } else {
      throw new ArgumentError(
        `You supplied :for => ${rbInspect(name)}, but the command ${rbInspect(name)} could not be found.`,
      );
    }
  },
  /** @internal */
  findAndRefreshTask: undefined as unknown as BaseClass["findAndRefreshCommand"],

  /** @internal */
  methodAdded(this: BaseClass, meth: string): void {
    meth = rbObjAsString(meth);

    if (meth === "initialize") {
      this.initializeAdded();
      return;
    }

    if (!rbModMethodDefined(this, meth)) return;

    if (this.isNoCommands() || !rtest(this.createCommand(meth))) return;

    this.isThorReservedWord(meth, "command");
    Base.registerKlassFile(this);
  },

  fromSuperclass,

  /** @internal */
  basename(this: BaseClass): string | null {
    return stringSplit(File.basename(rbProgname()), " ")[0] ?? null;
  },

  /** @internal */
  baseclass(this: BaseClass): unknown {
    return null;
  },

  /** @internal */
  createCommand(this: BaseClass, meth: string): unknown {
    return null;
  },
  /** @internal */
  createTask: undefined as unknown as BaseClass["createCommand"],

  /** @internal */
  initializeAdded(this: BaseClass): void {},

  /** @internal */
  dispatch(
    this: BaseClass,
    command: unknown,
    givenArgs: string[],
    givenOpts: unknown,
    config: BaseConfig,
  ): unknown {
    throw new NotImplementedError();
  },

  /** @internal */
  registerOptionsRelationFor(
    this: BaseClass,
    target: string,
    relation: string,
    ...args: unknown[]
  ): string[][] {
    const block = (typeof args[args.length - 1] === "function" ? args.pop() : undefined) as
      RelationBlock | undefined;
    let opt = (rbObjIsKindOf(args.at(-1) ?? null, Hash) ? args.pop() : undefined) as
      { for?: string } | undefined;
    opt ||= {};
    let names = args.map((arg) => rbObjAsString(arg));
    if (block !== undefined) names = names.concat(this.builtOptionNames(target, opt, block));
    const member = this.commandScopeMember(relation, opt) as string[][];
    member.push(names);
    return member;
  },

  /** @internal */
  builtOptionNames(
    this: BaseClass,
    target: string,
    opt: { for?: string },
    block: RelationBlock,
  ): string[] {
    const before = Object.values(
      this.commandScopeMember(target, opt) as Record<string, Option>,
    ).map((v) => v.name);
    block.call(this);
    const after = Object.values(this.commandScopeMember(target, opt) as Record<string, Option>).map(
      (v) => v.name,
    );
    return after.filter((name) => !before.includes(name));
  },

  /** @internal */
  commandScopeMember(this: BaseClass, name: string, options: { for?: string } = {}): unknown {
    if (rtest(options.for)) {
      return rbFSend(this.findAndRefreshCommand(options.for), name);
    } else {
      return rbFSend(this, name);
    }
  },
};

ClassMethods.tasks = ClassMethods.commands;
ClassMethods.allTasks = ClassMethods.allCommands;
ClassMethods.removeTask = ClassMethods.removeCommand;
ClassMethods.noTasks = ClassMethods.noCommands;
ClassMethods.publicTask = ClassMethods.publicCommand;
ClassMethods.handleNoTaskError = ClassMethods.handleNoCommandError;
/** @internal */
ClassMethods.findAndRefreshTask = ClassMethods.findAndRefreshCommand;
/** @internal */
ClassMethods.createTask = ClassMethods.createCommand;

/** @internal */
export function fromSuperclass(
  this: { baseclass(): unknown },
  method: string,
  defaultValue: unknown = null,
): unknown {
  const superclass = Object.getPrototypeOf(this) as Record<string, () => unknown>;
  if (this === this.baseclass() || !rbObjRespondTo(superclass, method)) {
    return defaultValue;
  } else {
    const value = superclass[method]();

    try {
      return rbObjDup(value);
    } catch (e) {
      if (e instanceof TypeError) return value;
      throw e;
    }
  }
}

(ThorBase as unknown as Record<symbol, unknown>)[included] = function (base: object): void {
  extend(base, ClassMethods);
  include(base, Invocation);
  include(base, Shell);
};

export const Base = Object.defineProperties(Object.assign(ThorBase, { ClassMethods }), {
  subclasses: { value: subclasses },
  registerKlassFile: { value: registerKlassFile },
}) as typeof ThorBase & {
  ClassMethods: typeof ClassMethods;
  subclasses: typeof subclasses;
  registerKlassFile: typeof registerKlassFile;
};
