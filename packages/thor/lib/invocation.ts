import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { flatten } from "@blazetrails/ruby-compat/array";
import { rbFCaller } from "@blazetrails/ruby-compat/backtrace-location";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { extend, included, isModuleIncluded, rbObjDup } from "@blazetrails/ruby-compat/include";
import {
  kebabCase,
  rbModToS,
  rbObjAsString,
  rtest,
  toS,
  toSym,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Base, type BaseClass, type BaseConfig } from "./base.js";
import type { Command } from "./command.js";
import { findClassAndCommandByNamespace } from "./util.js";

type Invocations = Hash<unknown, string[]>;

export interface Invocation {
  /** @internal */
  _invocations: Invocations;
  /** @internal */
  _initializer: [unknown[], unknown, BaseConfig];
  currentCommandChain(): string[];
  /** @returnsUnknown PERMANENT */
  invoke(name?: unknown, ...args: unknown[]): Promise<unknown>;
  /** @returnsUnknown PERMANENT */
  invokeCommand(command: Command, ...args: unknown[]): Promise<unknown>;
  /** @returnsUnknown PERMANENT */
  invokeTask(command: Command, ...args: unknown[]): Promise<unknown>;
  invokeAll(): Promise<unknown[]>;
  /** @returnsUnknown PERMANENT */
  invokeWithPadding(...args: unknown[]): Promise<unknown>;
  /** @internal */
  _sharedConfiguration(): Record<string, unknown>;
  /** @internal */
  _retrieveClassAndCommand(name: unknown, sentCommand?: unknown): Promise<[unknown, unknown]>;
  /** @internal */
  _retrieveClassAndTask(name: unknown, sentCommand?: unknown): Promise<[unknown, unknown]>;
  /** @internal */
  _parseInitializationOptions(
    args: unknown,
    opts: unknown,
    config: unknown,
  ): [unknown[], unknown, BaseConfig];
}

type InvocationHost = Invocation & { options: unknown; withPadding<T>(block: () => T): T };

type InvocationClass = BaseClass & {
  prepareForInvocation(key: unknown, name: unknown): unknown;
  dispatch(
    command: unknown,
    givenArgs: unknown,
    givenOpts: unknown,
    config: BaseConfig,
    block: (instance: { parentOptions: unknown }) => void,
  ): unknown;
};

export const ClassMethods = {
  prepareForInvocation(key: unknown, name: unknown): unknown {
    if (typeof name === "string") {
      return findClassAndCommandByNamespace(toS(name), !rtest(key));
    } else {
      return name;
    }
  },
};

function currentCommandChain(this: Invocation): string[] {
  return flatten(Array.from(this._invocations.values())).map(toSym);
}

async function invoke(this: InvocationHost, name: unknown = null, ...args: unknown[]) {
  if (name == null) {
    warn(
      `[Thor] Calling invoke() without argument is deprecated. Please use invoke_all instead.\n${rbFCaller().join("\n")}`,
    );
    return this.invokeAll();
  }

  if (Array.isArray(args[0]) || args[0] == null) args.unshift(null);
  let command: unknown, opts: unknown, config: unknown;
  [command, args, opts, config] = args as [unknown, unknown[], unknown, unknown];

  const retrieved = await this._retrieveClassAndCommand(name, command);
  const klass = retrieved[0];
  command = retrieved[1];
  if (!rtest(klass)) throw new RuntimeError(`Missing Thor class for invoke ${rbObjAsString(name)}`);
  if (!isModuleIncluded(klass as BaseClass, Base)) {
    throw new RuntimeError(`Expected Thor class, got ${rbModToS(klass as object)}`);
  }

  [args, opts, config] = this._parseInitializationOptions(args, opts, config);
  return (klass as InvocationClass).dispatch(
    command,
    args,
    opts,
    config as BaseConfig,
    (instance) => {
      instance.parentOptions = this.options;
    },
  );
}

async function invokeCommand(
  this: Invocation & Parameters<Command["run"]>[0],
  command: Command,
  ...args: unknown[]
) {
  const current = this._invocations.get(this.constructor)!;

  if (!current.includes(command.name)) {
    current.push(command.name);
    return command.run(this, ...(args as [unknown[]?]));
  }
}

export const invokeTask = invokeCommand;

async function invokeAll(this: Invocation): Promise<unknown[]> {
  const result: unknown[] = [];
  for (const command of Object.values((this.constructor as unknown as BaseClass).allCommands())) {
    result.push(await this.invokeCommand(command));
  }
  return result;
}

function invokeWithPadding(this: InvocationHost, ...args: unknown[]) {
  return this.withPadding(() => this.invoke(...args));
}

/** @internal */
function _sharedConfiguration(this: Invocation): Record<string, unknown> {
  return { invocations: this._invocations };
}

/** @internal */
async function _retrieveClassAndCommand(
  this: Invocation,
  name: unknown,
  sentCommand: unknown = null,
): Promise<[unknown, unknown]> {
  const self = this.constructor as unknown as InvocationClass;
  if (name == null) {
    return [self, null];
  } else if (rtest(self.allCommands()[typeof name === "string" ? kebabCase(name) : toS(name)])) {
    return [self, isSymbol(name) ? symbolToS(name) : toS(name)];
  } else {
    const prepared = await self.prepareForInvocation(null, name);
    const [klass, command] = Array.isArray(prepared) ? prepared : [prepared];
    return [klass, rtest(command) ? command : sentCommand];
  }
}

/** @internal */
export const _retrieveClassAndTask = _retrieveClassAndCommand;

/** @internal */
function _parseInitializationOptions(
  this: Invocation,
  args: unknown,
  opts: unknown,
  config: unknown,
): [unknown[], unknown, BaseConfig] {
  const [storedArgs, storedOpts, storedConfig] = this._initializer;

  args ||= rbObjDup(storedArgs);
  opts ||= rbObjDup(storedOpts);

  config ||= {};
  config = Object.assign({ ...storedConfig, ...this._sharedConfiguration() }, config as BaseConfig);

  return [args as unknown[], opts, config as BaseConfig];
}

export const Invocation = {
  ClassMethods,
  [included](base: object): void {
    extend(base, ClassMethods);
  },
  currentCommandChain,
  invoke,
  invokeCommand,
  invokeTask,
  invokeAll,
  invokeWithPadding,
  _sharedConfiguration,
  _retrieveClassAndCommand,
  _retrieveClassAndTask,
  _parseInitializationOptions,
};
