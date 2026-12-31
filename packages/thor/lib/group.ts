import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { flatten } from "@blazetrails/ruby-compat/array";
import { fetch, Hash, hashDelete } from "@blazetrails/ruby-compat/hash";
import {
  include,
  rbObjClone,
  rbObjIsKindOf,
  isModuleIncluded,
  rbClearMethodCache,
} from "@blazetrails/ruby-compat/include";
import {
  kebabCase,
  rbInspect,
  rbObjAsString,
  rbCProc,
  rbObjRespondTo,
  rtest,
  toS,
  rbFSend,
} from "@blazetrails/ruby-compat/object";
import { rbStrSend } from "@blazetrails/ruby-compat/string/method-table";
import { Base, type BaseClass, type BaseConfig, HELP_MAPPINGS, type Relations } from "./base.js";
import { Actions, type ActionsHost } from "./actions.js";
import { Arguments } from "./parser/arguments.js";
import { Command, DynamicCommand } from "./command.js";
import { snakeCase } from "./util.js";
import type { Invocation } from "./invocation.js";
import type { Option } from "./parser/option.js";
import { Options } from "./parser/options.js";
import type { Shell } from "./shell.js";
import type { Basic } from "./shell/basic.js";

type InvokeOptions = Record<string, unknown>;

type InvocationBlock = (...args: never[]) => unknown;

type OptionGroups = Map<string | null, Option[]>;

type Instance = Base & Invocation & Shell & Group;

export type GroupClass = Pick<typeof Group, keyof typeof Group> &
  Omit<BaseClass, keyof typeof Group> & {
    new (args?: unknown[], localOptions?: unknown, config?: BaseConfig): Group<unknown>;
    prepareForInvocation(key: unknown, name: unknown): unknown;
  };

type Host = Base & Invocation & Shell & ActionsHost;

export interface Group<GroupOptions = Base["options"]>
  extends Base<GroupOptions>, Invocation, Shell {}

/* eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging */
export class Group<GroupOptions = Base["options"]> {
  declare static attrReader: BaseClass["attrReader"];
  declare static attrWriter: BaseClass["attrWriter"];
  declare static attrAccessor: BaseClass["attrAccessor"];
  declare static checkUnknownOptionsBang: BaseClass["checkUnknownOptionsBang"];
  declare static checkUnknownOptions: BaseClass["checkUnknownOptions"];
  declare static isCheckUnknownOptions: BaseClass["isCheckUnknownOptions"];
  declare static checkDefaultTypeBang: BaseClass["checkDefaultTypeBang"];
  declare static allowIncompatibleDefaultTypeBang: BaseClass["allowIncompatibleDefaultTypeBang"];
  declare static checkDefaultType: BaseClass["checkDefaultType"];
  declare static isStopOnUnknownOption: BaseClass["isStopOnUnknownOption"];
  declare static isDisableRequiredCheck: BaseClass["isDisableRequiredCheck"];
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
  declare static isExitOnFailure: BaseClass["isExitOnFailure"];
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
  declare static initializeAdded: BaseClass["initializeAdded"];
  /** @internal */
  declare static registerOptionsRelationFor: BaseClass["registerOptionsRelationFor"];
  /** @internal */
  declare static builtOptionNames: BaseClass["builtOptionNames"];
  /** @internal */
  declare static commandScopeMember: BaseClass["commandScopeMember"];
  declare static prepareForInvocation: (typeof Invocation.ClassMethods)["prepareForInvocation"];

  /** @internal */
  static _desc?: string | null;
  /** @internal */
  static _invocations?: Map<unknown, boolean>;
  /** @internal */
  static _invocationBlocks?: Map<unknown, InvocationBlock>;

  static desc(this: GroupClass, description: string): unknown;
  static desc(
    this: GroupClass,
    description?: string | null,
  ): string | null | Promise<string | null>;
  static desc(
    this: GroupClass,
    description: string | null = null,
  ): string | null | Promise<string | null> {
    if (rtest(description)) {
      return (this._desc = description);
    } else {
      if (!Object.hasOwn(this, "_desc") || !rtest(this._desc)) {
        this._desc = this.fromSuperclass("desc", null) as string | null;
      }
      return this._desc!;
    }
  }

  static async help(this: GroupClass, shell: Basic): Promise<void> {
    shell.say("Usage:");
    shell.say(`  ${await this.banner()}\n`);
    shell.say();
    await this.classOptionsHelp(shell);
    const desc = await this.desc();
    if (rtest(desc)) shell.say(desc);
  }

  static invocations(this: GroupClass): Map<unknown, boolean> {
    if (!Object.hasOwn(this, "_invocations") || !rtest(this._invocations)) {
      this._invocations = this.fromSuperclass("invocations", new Map()) as Map<unknown, boolean>;
    }
    return this._invocations;
  }

  static invocationBlocks(this: GroupClass): Map<unknown, InvocationBlock> {
    if (!Object.hasOwn(this, "_invocationBlocks") || !rtest(this._invocationBlocks)) {
      this._invocationBlocks = this.fromSuperclass("invocationBlocks", new Map()) as Map<
        unknown,
        InvocationBlock
      >;
    }
    return this._invocationBlocks;
  }

  static invoke(this: GroupClass, ...names: unknown[]): void {
    const block = (rbObjIsKindOf(names.at(-1) ?? null, rbCProc) ? names.pop() : undefined) as
      InvocationBlock | undefined;
    const options = (rbObjIsKindOf(names.at(-1) ?? null, Hash) ? names.pop() : {}) as InvokeOptions;
    const verbose = fetch(options, "verbose", true);

    names.forEach((name) => {
      this.invocations().set(name, false);
      if (block !== undefined) this.invocationBlocks().set(name, block);

      const meth = `_invoke_${rbObjAsString(name).replace(/\W/g, "_")}`;
      Object.defineProperty(this.prototype, meth, {
        value: async function (this: Instance) {
          const self = this.constructor as GroupClass;
          const prepared = await self.prepareForInvocation(null, name);
          const [klass, command = null] = Array.isArray(prepared) ? prepared : [prepared];

          if (rtest(klass)) {
            this.sayStatus("invoke", name, verbose);
            const block = self.invocationBlocks().get(name);
            return this._invokeForClassMethod(klass, command, block);
          } else {
            return this.sayStatus("error", `${rbInspect(name)} [not found]`, ":red");
          }
        },
        writable: true,
        configurable: true,
      });
      rbClearMethodCache();
      this.methodAdded(meth);
    });
  }

  static invokeFromOption(this: GroupClass, ...names: unknown[]): void {
    const block = (rbObjIsKindOf(names.at(-1) ?? null, rbCProc) ? names.pop() : undefined) as
      InvocationBlock | undefined;
    const options = (rbObjIsKindOf(names.at(-1) ?? null, Hash) ? names.pop() : {}) as InvokeOptions;
    const verbose = fetch(options, "verbose", ":white");

    (names as string[]).forEach((name) => {
      if (!Object.hasOwn(this.classOptions(), name)) {
        throw new ArgumentError(
          `You have to define the option ${rbInspect(name)} ` +
            "before setting invoke_from_option.",
        );
      }

      this.invocations().set(name, true);
      if (block !== undefined) this.invocationBlocks().set(name, block);

      const meth = `_invokeFromOption_${rbObjAsString(name).replace(/\W/g, "_")}`;
      Object.defineProperty(this.prototype, meth, {
        value: async function (this: Instance) {
          if (!rtest(this.options[name])) return;

          let value = this.options[name];
          if (value === true) value = snakeCase(name).replaceAll("_", "-");
          const self = this.constructor as GroupClass;
          const prepared = await self.prepareForInvocation(name, value);
          const [klass, command = null] = Array.isArray(prepared) ? prepared : [prepared];

          if (rtest(klass)) {
            this.sayStatus("invoke", value, verbose);
            const block = self.invocationBlocks().get(name);
            return this._invokeForClassMethod(klass, command, block);
          } else {
            return this.sayStatus("error", `${rbObjAsString(value)} [not found]`, ":red");
          }
        },
        writable: true,
        configurable: true,
      });
      rbClearMethodCache();
      this.methodAdded(meth);
    });
  }

  static removeInvocation(this: GroupClass, ...names: string[]): void {
    names.forEach((name) => {
      this.removeCommand(name);
      this.removeClassOption(name);
      this.invocations().delete(name);
      this.invocationBlocks().delete(name);
    });
  }

  static async classOptionsHelp(
    this: GroupClass,
    shell: Basic,
    groups: OptionGroups = new Map(),
  ): Promise<void> {
    await this.getOptionsFromInvocations(groups, this.classOptions(), (klass) =>
      klass.getOptionsFromInvocations(groups, this.classOptions()),
    );
    Base.ClassMethods.classOptionsHelp.call(this, shell, groups);
  }

  static async getOptionsFromInvocations(
    this: GroupClass,
    groupOptions: OptionGroups,
    baseOptions: Record<string, Option>,
    block?: (klass: GroupClass) => Promise<void>,
  ): Promise<void> {
    for (const [name, fromOption] of this.invocations()) {
      let value: unknown;
      if (rtest(fromOption)) {
        const option = this.classOptions()[name as string];
        value = option.type === "boolean" ? name : option.default;
      } else {
        value = name;
      }
      if (!rtest(value)) continue;

      const prepared = await this.prepareForInvocation(name, value);
      const [klass] = (Array.isArray(prepared) ? prepared : [prepared]) as [GroupClass];
      if (!(rtest(klass) && rbObjRespondTo(klass, "classOptions"))) continue;

      value = toS(value);
      const humanName = (
        rbObjRespondTo(value, "classify") ? rbStrSend(value as string, "classify")[0] : value
      ) as string;

      if (!rtest(groupOptions.get(humanName))) groupOptions.set(humanName, []);
      groupOptions.set(
        humanName,
        groupOptions
          .get(humanName)!
          .concat(
            Object.values(klass.classOptions()).filter(
              (classOption) =>
                baseOptions[classOption.name] == null &&
                classOption.group == null &&
                !(flatten(Array.from(groupOptions.values())) as Option[]).some(
                  (i) => i.name === classOption.name,
                ),
            ),
          ),
      );

      if (block !== undefined) await block(klass);
    }
  }

  static async printableCommands(this: GroupClass, ..._: unknown[]): Promise<string[][]> {
    const item: string[] = [];
    item.push(await this.banner());
    const desc = await this.desc();
    item.push(rtest(desc) ? `# ${desc.replace(/\s+/g, " ")}` : "");
    return [item];
  }
  declare static printableTasks: typeof Group.printableCommands;

  static handleArgumentError(
    this: GroupClass,
    command: Command,
    error: Error,
    _args: unknown[],
    arity: number,
  ): never {
    let msg = `${this.basename() ?? ""} ${command.name} takes ${arity} argument`;
    if (arity > 1) msg += "s";
    msg += ", but it should not.";
    const exception = rbObjClone(error);
    exception.message = msg;
    throw exception;
  }

  /** @inventedArm kebabCase — PERMANENT */
  static isCommandExists(this: GroupClass, commandName: string): boolean {
    return Object.keys(this.commands()).includes(kebabCase(commandName));
  }

  /** @internal */
  static async dispatch(
    this: GroupClass,
    command: string | null | undefined,
    givenArgs: unknown[],
    givenOpts: unknown[] | Record<string, unknown> | null,
    config: BaseConfig,
    block?: (instance: Instance) => void,
  ): Promise<unknown> {
    if (HELP_MAPPINGS.includes((givenArgs[0] ?? null) as string)) {
      await this.help(config.shell!);
      return;
    }

    const split = Options.split(givenArgs);
    const args = split[0];
    let opts: unknown[] | Record<string, unknown> = split[1];
    opts = givenOpts || opts;

    const instance = new this(args, opts, config) as unknown as Instance;
    if (block !== undefined) block(instance);

    if (rtest(command)) {
      return await instance.invokeCommand(this.allCommands()[kebabCase(command)]);
    } else {
      return await instance.invokeAll();
    }
  }

  /** @internal */
  static banner(this: GroupClass): string | Promise<string> {
    return `${this.basename() ?? ""} ${this.selfCommand().formattedUsage(this, false)}`;
  }

  /** @internal */
  static selfCommand(this: GroupClass): DynamicCommand {
    return new DynamicCommand(this.namespace(), this.classOptions());
  }
  /** @internal */
  declare static selfTask: typeof Group.selfCommand;

  /** @internal */
  static baseclass(this: GroupClass): GroupClass {
    return Group;
  }

  /**
   * @internal
   * @inventedArm kebabCase — PERMANENT
   */
  static createCommand(this: GroupClass, meth: string): boolean {
    this.commands()[kebabCase(rbObjAsString(meth))] = new Command(meth, null, null, null, null);
    return true;
  }
  /** @internal */
  declare static createTask: typeof Group.createCommand;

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

    this._invocations =
      (config.invocations as Host["_invocations"] | undefined) ||
      new Hash<unknown, string[]>((h, k) => {
        const v: string[] = [];
        h.set(k, v);
        return v;
      });
    this._initializer = [args, localOptions, config];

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

    this.options = opts.parse(arrayOptions) as GroupOptions;
    if (rtest(config.classOptions)) {
      this.options = config.classOptions.merge(this.options as Host["options"]) as GroupOptions;
    }

    if (klass.isCheckUnknownOptions(config)) opts.checkUnknownBang();

    let toParse = args;
    if (!klass.isStrictArgsPosition(config)) toParse = toParse.concat(opts.remaining());

    const thorArgs = new Arguments(klass.arguments());
    for (const [k, v] of Object.entries(thorArgs.parse(toParse))) rbFSend(this, `${k}=`, v);
    this._args = thorArgs.remaining();

    this.shell = config.shell as Basic;
    if (rbObjRespondTo(this.shell, "base")) this.shell.base ||= this as Base;

    if (isModuleIncluded(new.target, Actions))
      (this as unknown as Host).destinationRoot = config.destinationRoot as string;
  }

  /** @internal */
  protected _invokeForClassMethod(
    this: Instance,
    klass: unknown,
    command: unknown = null,
    ...args: unknown[]
  ): unknown {
    const block = (rbObjIsKindOf(args.at(-1) ?? null, rbCProc) ? args.pop() : undefined) as
      ((...yielded: unknown[]) => unknown) | undefined;
    return this.withPadding(() => {
      if (block !== undefined) {
        switch (block.length) {
          case 3:
            return block(this, klass, command);
          case 2:
            return block(this, klass);
          case 1:
            return block.call(this, klass);
        }
      } else {
        return this.invoke(klass, command, ...args);
      }
    });
  }
}

Group.printableTasks = Group.printableCommands;
Group.selfTask = Group.selfCommand;
Group.createTask = Group.createCommand;

include(Group, Base);
