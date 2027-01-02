import { indexWith } from "../core-ext/enumerable.js";

import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { excBacktrace, excSetBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { getChildProcess } from "@blazetrails/ruby-compat/child-process-adapter";
import { classpaths, isModuleObject } from "@blazetrails/ruby-compat/classpath";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { hashAref, keys } from "@blazetrails/ruby-compat/hash";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import {
  basicObjRespondTo,
  rbDeclareIvar,
  isAbsentHalf,
  isPlainHash,
  rbAnyToS,
  rbInspect,
  rbModName,
  rbModToS,
  rbObjClass,
  rbFSend,
  rbObjClassname,
  rbObjInstanceVariables,
  rbObjRemoveInstanceVariable,
  rbObjRespondTo,
  rbProcCall,
} from "@blazetrails/ruby-compat/object";
import { env, stderr, SystemExit } from "@blazetrails/ruby-compat/process-adapter";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SignalException } from "@blazetrails/ruby-compat/signal-exception";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbStrRespondTo } from "@blazetrails/ruby-compat/string/method-table";
import { Data, isStruct, rstructGet, type StructInstance } from "@blazetrails/ruby-compat/struct";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { verbose } from "@blazetrails/ruby-compat/verbose";
import { _testCaseIdentity, taggedLogger } from "./tagged-logging.js";
import * as MinitestAssertions from "./assertions.js";

/** @noRailsEquivalent PERMANENT */
export class Assertion extends Error {
  override name = "Assertion";

  /** @noRailsEquivalent PERMANENT */
  static [Symbol.hasInstance](instance: unknown): boolean {
    if (Function.prototype[Symbol.hasInstance].call(this, instance)) return true;
    return (
      this === Assertion &&
      instance !== null &&
      typeof instance === "object" &&
      (instance as { name?: unknown }).name === "AssertionError"
    );
  }
}

/** @noRailsEquivalent PERMANENT */
export class UnexpectedError extends Assertion {
  override name = "UnexpectedError";
  error: Error;

  constructor(error: Error) {
    super("Unexpected exception");
    delete (this as { message?: string }).message;
    delete (this as { stack?: string }).stack;
    this.error = error;
  }

  get resultLabel(): string {
    return "Error";
  }
}

/** @noRailsEquivalent PERMANENT */
export class Skip extends Assertion {
  override name = "Skip";
}

/** @noRailsEquivalent PERMANENT */
export const Reportable = {
  /** @noRailsEquivalent PERMANENT */
  isPassed(this: Test | Result): boolean {
    return !this.failure;
  },

  /** @noRailsEquivalent PERMANENT */
  isSkipped(this: Test | Result): boolean {
    return this.failure != null && this.failure instanceof Skip;
  },

  /** @noRailsEquivalent PERMANENT */
  isError(this: Test | Result): boolean {
    return this.failures.some((failure) => failure instanceof UnexpectedError);
  },
};

/** @noRailsEquivalent PERMANENT */
export class Test {
  /** @noRailsEquivalent PERMANENT */
  static PASSTHROUGH_EXCEPTIONS = [SignalException, SystemExit];
  /** @noRailsEquivalent PERMANENT */
  static SETUP_METHODS = ["beforeSetup", "setup", "afterSetup"];
  /** @noRailsEquivalent PERMANENT */
  static TEARDOWN_METHODS = ["beforeTeardown", "teardown", "afterTeardown"];

  /** @noRailsEquivalent PERMANENT */
  name: string;
  /** @noRailsEquivalent PERMANENT */
  failures: Assertion[];
  /** @noRailsEquivalent PERMANENT */
  declare time: number | null;
  private _assertions: number;
  declare private _metadata?: Record<string, unknown>;

  /** @noRailsEquivalent PERMANENT */
  constructor(name: string) {
    this.name = name;
    this.failures = [];
    this._assertions = 0;
  }

  /** @noRailsEquivalent PERMANENT */
  get assertions(): number {
    return this._assertions;
  }

  set assertions(assertions: number) {
    this._assertions = assertions;
  }

  /** @noRailsEquivalent PERMANENT */
  flunk(msg: string | (() => string) | null = null): true {
    msg ??= "Epic Fail!";
    return this.assert(false, msg);
  }

  /** @noRailsEquivalent PERMANENT */
  assert(test: unknown, msg: string | (() => string) | null = null): true {
    this.assertions += 1;
    if (test == null || test === false) {
      msg ||= `Expected ${muPp(test)} to be truthy.`;
      if (typeof msg === "function") msg = msg();
      throw new Assertion(msg);
    }
    return true;
  }

  /** @noRailsEquivalent PERMANENT */
  get metadata(): Record<string, unknown> {
    return (this._metadata ??= {});
  }

  set metadata(metadata: Record<string, unknown>) {
    this._metadata = metadata;
  }

  /** @noRailsEquivalent PERMANENT */
  isMetadata(): boolean {
    return this._metadata !== undefined;
  }

  /** @noRailsEquivalent PERMANENT */
  get failure(): Assertion | undefined {
    return this.failures[0];
  }

  /** @noRailsEquivalent PERMANENT */
  async run(): Promise<Result> {
    await this.timeIt(async () => {
      await this.captureExceptions(async () => {
        for (const hook of Test.SETUP_METHODS) {
          await rbFSend(this, hook);
        }

        await rbFSend(this, this.name);
      });

      for (const hook of Test.TEARDOWN_METHODS) {
        await this.captureExceptions(async () => {
          await rbFSend(this, hook);
        });
      }
    });

    return Result.from(this);
  }

  /** @noRailsEquivalent PERMANENT */
  async timeIt(block: () => unknown): Promise<void> {
    const t0 = performance.now() / 1000;

    try {
      await block();
    } finally {
      this.time = performance.now() / 1000 - t0;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  async captureExceptions(block: () => unknown): Promise<void> {
    try {
      await block();
    } catch (e) {
      if (Test.PASSTHROUGH_EXCEPTIONS.some((klass) => e instanceof klass)) throw e;
      if ((e as { code?: unknown } | null)?.code === "VITEST_PENDING") {
        this.failures.push(new Skip((e as Error).message));
      } else if (e instanceof Assertion) {
        this.failures.push(e);
      } else {
        this.failures.push(new UnexpectedError(this.sanitizeException(e as Error)));
      }
    }
  }

  /** @noRailsEquivalent PERMANENT */
  sanitizeException(e: Error): Error {
    try {
      Marshal.dump(e);
      return e;
    } catch (error) {
      if (!(e instanceof Exception) || error instanceof ArgumentError) return e;
      return this.neuterException(e);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  neuterException(e: Error): Error {
    const bt = excBacktrace(e);
    let msg = e.message;

    try {
      return this.newException(e.constructor as new (msg: string) => Error, msg, bt);
    } catch {
      msg = `Neutered Exception ${rbObjClassname(e)}: ${msg}`;

      return this.newException(RuntimeError, msg, bt, true);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  newException(
    klass: new (msg: string) => Error,
    msg: string,
    bt: string[] | null,
    kill = false,
  ): Error {
    const ne = new klass(msg);
    excSetBacktrace(ne, bt);

    if (kill) {
      for (const v of rbObjInstanceVariables(ne)) {
        rbObjRemoveInstanceVariable(ne, v);
      }
    }

    Marshal.dump(ne);
    return ne;
  }

  /** @noRailsEquivalent PERMANENT */
  beforeSetup(): unknown {
    return undefined;
  }

  /** @noRailsEquivalent PERMANENT */
  setup(): unknown {
    return undefined;
  }

  /** @noRailsEquivalent PERMANENT */
  afterSetup(): unknown {
    return undefined;
  }

  /** @noRailsEquivalent PERMANENT */
  beforeTeardown(): unknown {
    return undefined;
  }

  /** @noRailsEquivalent PERMANENT */
  teardown(): unknown {
    return undefined;
  }

  /** @noRailsEquivalent PERMANENT */
  afterTeardown(): unknown {
    return undefined;
  }
}

rbDeclareIvar(Test, "@NAME", "name");

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include Minitest::Reportable` (`test.rb:13`); the class/interface merge is how a mixin surfaces on the type side. */
export interface Test extends Included<typeof Reportable> {}
include(Test, Reportable);

/** @noRailsEquivalent PERMANENT */
export class Result {
  /** @noRailsEquivalent PERMANENT */
  name: string;
  /** @noRailsEquivalent PERMANENT */
  klass: string | null = null;
  /** @noRailsEquivalent PERMANENT */
  assertions = 0;
  /** @noRailsEquivalent PERMANENT */
  failures: Assertion[] = [];
  /** @noRailsEquivalent PERMANENT */
  time: number | null = null;
  /** @noRailsEquivalent PERMANENT */
  metadata?: Record<string, unknown>;
  /** @noRailsEquivalent PERMANENT */
  sourceLocation: [string, number] | null = null;

  /** @noRailsEquivalent PERMANENT */
  constructor(name: string) {
    this.name = name;
  }

  /** @noRailsEquivalent PERMANENT */
  static from(runnable: Test): Result {
    const o = runnable;

    const r = new this(o.name);
    r.klass = rbModName(o.constructor);
    r.assertions = o.assertions;
    r.failures = [...o.failures];
    r.time = o.time;
    if (o.isMetadata()) r.metadata = o.metadata;

    r.sourceLocation = ["unknown", -1];

    return r;
  }

  /** @noRailsEquivalent PERMANENT */
  className(): string | null {
    return this.klass;
  }

  /** @noRailsEquivalent PERMANENT */
  get failure(): Assertion | undefined {
    return this.failures[0];
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include Minitest::Reportable` (`minitest.rb:660`); the class/interface merge is how a mixin surfaces on the type side. */
export interface Result extends Included<typeof Reportable> {}
include(Result, Reportable);

function classNameOf(e: Error): string {
  if (e.name && e.name !== "Error") return e.name;
  const ctor = rbModName(e.constructor);
  if (ctor && ctor !== "Error") return ctor;
  return e.name || ctor || "Error";
}

/** @noRailsEquivalent PERMANENT */
export class BacktraceFilter {
  /** @noRailsEquivalent PERMANENT */
  static MT_RE = /node_modules[/\\]@?vitest|node:internal(?!\/process\/task_queues)/;

  regexp: RegExp;

  constructor(regexp: RegExp = BacktraceFilter.MT_RE) {
    this.regexp = regexp;
  }

  filter(bt: string[] | null): string[] {
    if (!bt) return ["No backtrace"];

    if (env.MT_DEBUG != null) return [...bt];

    const framework = bt.findIndex((line) => this.regexp.test(line));
    let newBt = framework === -1 ? [...bt] : bt.slice(0, framework);
    if (newBt.length === 0) newBt = bt.filter((line) => !this.regexp.test(line));
    if (newBt.length === 0) newBt = [...bt];

    return newBt;
  }
}

/** @noRailsEquivalent PERMANENT */
export interface MinitestModule {
  VERSION: string;
  Test: typeof Test;
  backtraceFilter: { filter(bt: string[] | null): string[] };
  filterBacktrace(bt: string[] | null): string[];
}

/** @noRailsEquivalent PERMANENT */
export const Minitest: MinitestModule = {
  VERSION: "5.27.0",
  Test,
  backtraceFilter: new BacktraceFilter(),

  filterBacktrace(bt: string[] | null): string[] {
    let result = Minitest.backtraceFilter.filter(bt);
    if (result.length === 0 && bt) result = [...bt];
    return result;
  },
};

function baseRe(): RegExp {
  let pwd: string;
  try {
    pwd = Dir.pwd();
  } catch {
    return /(?!)/g;
  }
  return new RegExp(`${pwd.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`, "g");
}

Object.defineProperties(UnexpectedError.prototype, {
  stack: {
    configurable: true,
    get(this: UnexpectedError): string | undefined {
      return this.error?.stack;
    },
  },
  message: {
    configurable: true,
    get(this: UnexpectedError): string {
      if (this.error === undefined) return "Unexpected exception";
      const bt = Minitest.filterBacktrace(excBacktrace(this.error))
        .join("\n    ")
        .replace(baseRe(), "");
      return `${classNameOf(this.error)}: ${this.error.message}\n    ${bt}`;
    },
  },
});

export const UNTRACKED: unique symbol = Symbol("UNTRACKED");

type Expression<T> = () => T | Promise<T>;

type AsyncEquals =
  | { equals(other: unknown): Promise<unknown> }
  | { records(): Promise<unknown>; equals(other: unknown): unknown };
type NotAny<T> = 0 extends 1 & T ? never : T;
type KnownKeys<T> = keyof {
  [K in keyof T as string extends K ? never : number extends K ? never : K]: never;
};
type HoldsAsyncEquals<T, Depth extends unknown[] = []> = 0 extends 1 & T
  ? false
  : Depth["length"] extends 5
    ? false
    : T extends AsyncEquals
      ? true
      : T extends readonly (infer E)[]
        ? HoldsAsyncEquals<E, [...Depth, E]>
        : T extends ReadonlyMap<infer K, infer V>
          ? HoldsAsyncEquals<K | V, [...Depth, V]>
          : T extends StructInstance | Data
            ? HoldsAsyncEquals<T[KnownKeys<T> & keyof T], [...Depth, T]>
            : T extends Record<string, unknown>
              ? HoldsAsyncEquals<T[keyof T], [...Depth, T]>
              : false;
type EqualityResult<T> = true extends HoldsAsyncEquals<T> ? true | Promise<true> : true;

export function assertNot(object: unknown, message?: string | (() => string) | null): true {
  message ||= () => `Expected ${muPp(object)} to be nil or false`;
  return assert(!(object != null && object !== false), message);
}

export async function assertRaises<K extends new (...args: never[]) => Error>(
  exp: K[],
  { match, message }: { match?: RegExp | string | null; message?: string | null } = {},
  block?: () => unknown,
): Promise<InstanceType<K>> {
  const msg = message != null ? `${message}.\n` : "";
  let error: InstanceType<K> | undefined;
  try {
    await block?.();
  } catch (e) {
    if (!exp.some((klass) => e instanceof klass) && e instanceof Assertion) throw e;
    error = e as InstanceType<K>;
  }
  if (!error)
    throw new Assertion(
      `${msg}${exp.map((e) => rbModName(e)).join(", ")} expected but nothing was raised`,
    );
  if (!exp.some((klass) => (error as Error) instanceof klass)) {
    assert(false, `${msg}${exp.map((e) => rbModName(e)).join(", ")} expected, not ${error.name}`);
  }
  assert(true);
  if (match) assertMatch(match, error.message);
  return error;
}

export async function assertRaise<K extends new (...args: never[]) => Error>(
  exp: K[],
  options: { match?: RegExp | string | null } = {},
  block?: () => unknown,
): Promise<InstanceType<K>> {
  return assertRaises(exp, options, block);
}

export async function assertNothingRaised<T>(block: () => T | Promise<T>): Promise<T> {
  try {
    const retval = await block();
    assert(true);
    return retval;
  } catch (error) {
    if (error instanceof Exception && !(error instanceof StandardError)) throw error;
    throw new UnexpectedError(error as Error);
  }
}

export async function assertDifference<T>(
  expression: Map<Expression<number> | string, number>,
  ...args: [message?: string | null, block?: () => T | Promise<T>]
): Promise<T | undefined>;
export async function assertDifference<T>(
  expression: Expression<number> | string | (Expression<number> | string)[],
  ...args: [difference?: number, message?: string | null, block?: () => T | Promise<T>]
): Promise<T | undefined>;
export async function assertDifference<T>(
  expression: Expression<number> | string | (Expression<number> | string)[],
  difference: number,
  block: () => T | Promise<T>,
): Promise<T | undefined>;
export async function assertDifference<T>(
  expression: Expression<number> | string | (Expression<number> | string)[],
  block: () => T | Promise<T>,
): Promise<T | undefined>;
export async function assertDifference<T>(
  expression:
    | Expression<number>
    | string
    | (Expression<number> | string)[]
    | Map<Expression<number> | string, number>,
  ...args: unknown[]
): Promise<T | undefined> {
  const block =
    typeof args[args.length - 1] === "function" ? (args.pop() as () => T | Promise<T>) : undefined;

  let message: string | null | undefined;
  let expressions: Map<Expression<number> | string, number> | Record<string, number>;
  if (expression instanceof Map) {
    message = args[0] as string | null | undefined;
    expressions = expression;
  } else {
    const difference = (args[0] as number | undefined) ?? 1;
    message = args[1] as string | null | undefined;
    expressions = indexWith(rbFArray(expression) as (Expression<number> | string)[], difference);
  }

  const exps = keys(expressions).map((e) =>
    rbObjRespondTo(e, "call") ? (e as Expression<number>) : () => (0, eval)(e as string) as number,
  );
  const before: number[] = [];
  for (const exp of exps) before.push((await rbProcCall(exp)) as number);

  const retval = await _assertNothingRaisedOrWarn("assert_difference", block);

  for (const [index, code] of keys(expressions).entries()) {
    const diff = hashAref(expressions, code) as number;
    const exp = exps[index];
    const beforeValue = before[index];
    const actual = (await rbProcCall(exp)) as number;
    const richMessage = () => {
      const codeString = rbObjRespondTo(code, "call") ? _callableToSourceString(code) : code;
      let error = `\`${codeString}\` didn't change by ${diff}, but by ${actual - beforeValue}.`;
      if (Minitest.VERSION > "6")
        error = `${error}\n${MinitestAssertions.diff(beforeValue + diff, actual)}`;
      if (message) error = `${message}.\n${error}`;
      return error;
    };
    assertEqual(beforeValue + diff, actual, richMessage);
  }

  return retval;
}

export async function assertNoDifference<T>(
  expression: Expression<number> | Expression<number>[] | Map<Expression<number>, number>,
  message: string | null | (() => T | Promise<T>) = null,
  block?: () => T | Promise<T>,
): Promise<T | undefined> {
  if (typeof message === "function") {
    block = message;
    message = null;
  }
  return assertDifference(
    expression as Expression<number>,
    0,
    message,
    block as () => T | Promise<T>,
  );
}

export async function assertChanges<T>(
  expression: Expression<unknown> | string,
  message: string | null = null,
  { from = UNTRACKED, to = UNTRACKED }: { from?: unknown; to?: unknown } = {},
  block?: () => T | Promise<T>,
): Promise<T | undefined> {
  const exp = rbObjRespondTo(expression, "call")
    ? expression
    : () => (0, eval)(String(expression)) as unknown;

  const before = await rbProcCall(exp);
  const retval = await _assertNothingRaisedOrWarn("assert_changes", block);

  if (from !== UNTRACKED) {
    const matched = await caseEqual(from, before);
    const [expected, got] = isFalsy(matched)
      ? [await muPpAsync(from), await muPpAsync(before)]
      : [];
    const richMessage = () => {
      let error = `Expected change from ${expected}, got ${got}`;
      if (message) error = `${message}.\n${error}`;
      return error;
    };
    assert(matched, richMessage);
  }

  const after = await rbProcCall(exp);

  const already =
    isFalsy(await equal(before, after)) || isFalsy(await equal(before, to))
      ? null
      : await muPpAsync(to);
  const richMessage = () => {
    const codeString = rbObjRespondTo(expression, "call")
      ? _callableToSourceString(expression)
      : expression;
    let error = `\`${codeString}\` didn't change`;
    if (already != null) error = `${error}. It was already ${already}.`;
    if (message) error = `${message}.\n${error}`;
    return error;
  };
  await refuteEqual(before, after, richMessage);

  if (to !== UNTRACKED) {
    const matched = await caseEqual(to, after);
    const [expected, got] = isFalsy(matched) ? [await muPpAsync(to), await muPpAsync(after)] : [];
    const richMessage = () => {
      let error = `Expected change to ${expected}, got ${got}\n`;
      if (message) error = `${message}.\n${error}`;
      return error;
    };
    assert(matched, richMessage);
  }

  return retval;
}

export async function assertNoChanges<T>(
  expression: Expression<unknown> | string,
  message: string | null = null,
  { from = UNTRACKED }: { from?: unknown } = {},
  block?: () => T | Promise<T>,
): Promise<T | undefined> {
  const exp = rbObjRespondTo(expression, "call")
    ? expression
    : () => (0, eval)(String(expression)) as unknown;

  const before = await rbProcCall(exp);
  const retval = await _assertNothingRaisedOrWarn("assert_no_changes", block);

  if (from !== UNTRACKED) {
    const matched = await caseEqual(from, before);
    const [expected, got] = isFalsy(matched)
      ? [await muPpAsync(from), await muPpAsync(before)]
      : [];
    const richMessage = () => {
      let error = `Expected initial value of ${expected}, got ${got}`;
      if (message) error = `${message}.\n${error}`;
      return error;
    };
    assert(matched, richMessage);
  }

  const after = await rbProcCall(exp);

  const inspects = isFalsy(await equal(before, after))
    ? await awaitInspects(before, after)
    : undefined;
  const richMessage = () => {
    const codeString = rbObjRespondTo(expression, "call")
      ? _callableToSourceString(expression)
      : expression;
    let error = `\`${codeString}\` changed.`;
    if (message) error = `${message}.\n${error}`;
    if (Minitest.VERSION > "6") {
      error = `${error}\n${withInspects([before, after], inspects, () => MinitestAssertions.diff(before, after))}`;
    }
    return error;
  };

  if (before == null) {
    assertNil(after, richMessage);
  } else {
    await assertEqual(before, after, richMessage);
  }

  return retval;
}

/** @internal */
export async function _assertNothingRaisedOrWarn<T>(
  assertion: string,
  block?: () => T | Promise<T>,
): Promise<T | undefined> {
  if (!block) return undefined;
  try {
    return await assertNothingRaised(block);
  } catch (e) {
    if (!(e instanceof UnexpectedError)) throw e;

    const logger = taggedLogger();
    if (logger && (logger as { isWarn?(): boolean }).isWarn?.()) {
      const warning =
        `${_testCaseIdentity()}: ${classNameOf(e.error)} raised.\n` +
        "If you expected this exception, use `assert_raises` as near to the code that raises as possible.\n" +
        `Other block based assertions (e.g. \`${assertion}\`) can be used, as long as \`assert_raises\` is inside their block.\n`;
      logger.warn(warning);
    }

    throw e;
  }
}

/** @internal */
function _callableToSourceString(callable: unknown): string {
  const source = String(callable);
  const match = /^(?:async\s+)?\(\s*\)\s*=>\s*([\s\S]+)$/.exec(source.trim());
  if (typeof callable !== "function" || !match) return rbAnyToS(callable as object);

  let body = match[1].trim();
  if (body.startsWith("{")) {
    body = body.replace(/\}$/, "").replace(/^\{/, "").trim();
    body = body
      .replace(/^return\s+/, "")
      .replace(/;$/, "")
      .trim();
  }
  if (!body.includes("\n")) return body;

  return rbAnyToS(callable);
}

let _assertions = 0;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _takeAssertions(): number {
  const count = _assertions;
  _assertions = 0;
  return count;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _addAssertions(n: number): void {
  _assertions += n;
}

/** @noRailsEquivalent PERMANENT */
export function assert(value: false, message?: string | (() => string) | null): never;
/** @noRailsEquivalent PERMANENT */
export function assert(value: unknown, message?: string | (() => string) | null): true;
/** @noRailsEquivalent PERMANENT */
export function assert(value: unknown, message: string | (() => string) | null = null): true {
  _assertions += 1;
  if (value == null || value === false) {
    message ||= `Expected ${muPp(value)} to be truthy.`;
    if (typeof message === "function") message = message();
    throw new Assertion(message);
  }
  return true;
}

/** @noRailsEquivalent PERMANENT */
export function flunk(msg: string | (() => string) | null = null): never {
  msg ??= "Epic Fail!";
  return assert(false, msg);
}

/** @noRailsEquivalent PERMANENT */
export function assertPredicate<T>(
  actual: T,
  predicate: (value: T) => unknown,
  msg: string | (() => string) | null = null,
): void {
  msg = message(msg, null, () => `Expected ${muPp(actual)} to satisfy the predicate`);
  const result = predicate(actual);
  assert(result != null && result !== false, msg);
}

/** @noRailsEquivalent PERMANENT */
export function assertNotPredicate<T>(
  actual: T,
  predicate: (value: T) => unknown,
  msg: string | (() => string) | null = null,
): void {
  msg = message(msg, null, () => `Expected ${muPp(actual)} to not satisfy the predicate`);
  const result = predicate(actual);
  assert(result == null || result === false, msg);
}

export function assertRespondTo(
  obj: unknown,
  meth: string,
  msg: string | (() => string) | null = null,
  { includeAll = false }: { includeAll?: boolean } = {},
): void {
  msg = message(
    msg,
    null,
    () => `Expected ${muPp(obj)} (${rbObjClassname(obj)}) to respond to #${meth}`,
  );
  assert(respondsTo(Object(obj), meth, includeAll), msg);
}

export function assertNotRespondTo(
  obj: unknown,
  meth: string,
  msg: string | (() => string) | null = null,
  { includeAll = false }: { includeAll?: boolean } = {},
): void {
  msg = message(msg, null, () => `Expected ${muPp(obj)} to not respond to ${meth}`);
  refute(respondsTo(Object(obj), meth, includeAll), msg);
}

export function assertInDelta(exp: number, act: number, delta: number = 0.001, msg?: string): void {
  const n = Math.abs(exp - act);
  assert(delta >= n, msg ?? `Expected |${exp} - ${act}| (${n}) to be <= ${delta}`);
}

function respondsTo(object: object, name: string, includeAll: boolean): boolean {
  if (Object.getPrototypeOf(object) === String.prototype) {
    return rbStrRespondTo(object.valueOf() as string, name, includeAll);
  }
  const override = findDescriptor(object, "isRespondTo");
  if (override && typeof override.value === "function") {
    const result = includeAll
      ? (override.value as (name: string, includeAll: boolean) => unknown).call(object, name, true)
      : (override.value as (name: string) => unknown).call(object, name);
    return result != null && result !== false;
  }
  if (name in object) {
    const descriptor = findDescriptor(object, name);
    if (descriptor && "value" in descriptor && descriptor.value === undefined) return false;
    if (descriptor && "get" in descriptor && isAbsentHalf(descriptor.get)) {
      return basicObjRespondTo(object, name);
    }
    return !(descriptor && descriptor.set !== undefined && descriptor.get === undefined);
  }
  const setter = name.endsWith("=") ? findDescriptor(object, name.slice(0, -1))?.set : undefined;
  if (setter !== undefined && !isAbsentHalf(setter)) return true;
  return basicObjRespondTo(object, name);
}

function findDescriptor(object: object, name: string): PropertyDescriptor | undefined {
  for (let o: object | null = object; o; o = Object.getPrototypeOf(o)) {
    const descriptor = Object.getOwnPropertyDescriptor(o, name);
    if (descriptor) return descriptor;
  }
  return undefined;
}

export function assertEmpty(
  obj: { isEmpty(): Promise<unknown> },
  msg?: string | (() => string) | null,
): Promise<void>;
export function assertEmpty(obj: unknown, msg?: string | (() => string) | null): void;
export function assertEmpty(
  obj: unknown,
  msg: string | (() => string) | null = null,
): void | Promise<void> {
  assertRespondTo(obj, "isEmpty");
  const empty = isEmptyCollection(obj);
  if (empty instanceof Promise) {
    return empty.then(async (result) => {
      const inspected = isFalsy(result) ? await muPpAsync(obj) : "";
      assert(
        result,
        message(msg, null, () => `Expected ${inspected} to be empty`),
      );
    });
  }
  msg = message(msg, null, () => `Expected ${muPp(obj)} to be empty`);
  assert(empty, msg);
}

export function assertNotEmpty(
  obj: { isEmpty(): Promise<unknown> },
  msg?: string | (() => string) | null,
): Promise<void>;
export function assertNotEmpty(obj: unknown, msg?: string | (() => string) | null): void;
export function assertNotEmpty(
  obj: unknown,
  msg: string | (() => string) | null = null,
): void | Promise<void> {
  assertRespondTo(obj, "isEmpty");
  const empty = isEmptyCollection(obj);
  if (empty instanceof Promise) {
    return empty.then(async (result) => {
      const inspected = isFalsy(result) ? "" : await muPpAsync(obj);
      refute(
        result,
        message(msg, null, () => `Expected ${inspected} to not be empty`),
      );
    });
  }
  msg = message(msg, null, () => `Expected ${muPp(obj)} to not be empty`);
  refute(empty, msg);
}

/** @noRailsEquivalent PERMANENT */
export function assertIncludes(
  collection: { isInclude(obj: unknown): Promise<unknown> },
  obj: unknown,
  msg?: string | (() => string) | null,
): Promise<true>;
export function assertIncludes<C, O>(
  collection: C,
  obj: O,
  msg?: string | (() => string) | null,
): EqualityResult<C | O>;
export function assertIncludes(
  collection: unknown,
  obj: unknown,
  msg: string | (() => string) | null = null,
): true | Promise<true> {
  assert(
    respondsToInclude(collection),
    () => `Expected ${muPp(collection)} to respond to include?`,
  );
  const included = collectionIncludes(collection, obj);
  if (included instanceof Promise) {
    return included.then(async (result) => {
      const [inspected, member] = isFalsy(result)
        ? [await muPpAsync(collection), await muPpAsync(obj)]
        : [];
      return assert(
        result,
        message(msg, null, () => `Expected ${inspected} to include ${member}`),
      );
    });
  }
  msg = message(msg, null, () => `Expected ${muPp(collection)} to include ${muPp(obj)}`);
  return assert(included, msg);
}

export function assertNotIncludes(
  collection: { isInclude(obj: unknown): Promise<unknown> },
  obj: unknown,
  msg?: string | (() => string) | null,
): Promise<true>;
export function assertNotIncludes<C, O>(
  collection: C,
  obj: O,
  msg?: string | (() => string) | null,
): EqualityResult<C | O>;
export function assertNotIncludes(
  collection: unknown,
  obj: unknown,
  msg: string | (() => string) | null = null,
): true | Promise<true> {
  assert(
    respondsToInclude(collection),
    () => `Expected ${muPp(collection)} to respond to include?`,
  );
  const included = collectionIncludes(collection, obj);
  if (included instanceof Promise) {
    return included.then(async (result) => {
      const [inspected, member] = isFalsy(result)
        ? []
        : [await muPpAsync(collection), await muPpAsync(obj)];
      return assertNot(
        result,
        message(msg, null, () => `Expected ${inspected} to not include ${member}`),
      );
    });
  }
  msg = message(msg, null, () => `Expected ${muPp(collection)} to not include ${muPp(obj)}`);
  return assertNot(included, msg);
}

function respondsToInclude(collection: unknown): boolean {
  if (typeof collection === "string" || Array.isArray(collection)) return true;
  const target = collection as { include?: unknown; isInclude?: unknown; has?: unknown };
  return (
    typeof target?.include === "function" ||
    typeof target?.isInclude === "function" ||
    typeof target?.has === "function" ||
    basicObjRespondTo(collection, "isInclude")
  );
}

function arrayIncludes(ary: unknown[], item: unknown, start = 0): boolean | Promise<boolean> {
  for (let i = start; i < ary.length; i++) {
    const result = equal(ary[i], item);
    if (result instanceof Promise) {
      return result.then((answer) => !isFalsy(answer) || arrayIncludes(ary, item, i + 1));
    }
    if (!isFalsy(result)) return true;
  }
  return false;
}

function collectionIncludes(collection: unknown, obj: unknown): boolean | Promise<boolean> {
  if (typeof collection === "string") return collection.includes(obj as string);
  if (Array.isArray(collection)) return arrayIncludes(collection, obj);
  const target = collection as {
    include?(obj: unknown): boolean;
    isInclude?(obj: unknown): boolean | Promise<boolean>;
    has?(obj: unknown): boolean;
  };
  if (typeof target.isInclude === "function") return target.isInclude(obj);
  if (typeof target.include === "function") return target.include(obj);
  if (typeof target.has === "function") return target.has(obj);
  return rbFSend(collection, "isInclude", obj) as boolean;
}

function isEmptyCollection(actual: unknown): unknown {
  const collection = actual as { isEmpty?: () => unknown };
  if (typeof collection.isEmpty === "function") return collection.isEmpty();
  return isEmpty(actual as object);
}

export function assertSame(
  exp: unknown,
  act: unknown,
  msg: string | (() => string) | null = null,
): void {
  msg = message(msg, null, () => `Expected ${muPp(act)} to be the same as ${muPp(exp)}`);

  if (exp == null)
    refuteNil(
      exp,
      message(null, null, () => "Use assert_nil if expecting nil"),
    );

  assert(Object.is(exp, act), msg);
}

export function assertNotSame(
  exp: unknown,
  act: unknown,
  msg: string | (() => string) | null = null,
): void {
  msg = message(msg, null, () => `Expected ${muPp(act)} to not be the same as ${muPp(exp)}`);
  assert(!Object.is(exp, act), msg);
}

export function assertOperator(
  o1: unknown,
  op: string,
  o2?: unknown,
  msg: string | (() => string) | null = null,
): true {
  if (o2 === undefined) {
    msg = message(msg, null, () => `Expected ${muPp(o1)} to be ${op}`);
    return assert(rbFSend(o1, op), msg);
  }
  msg = message(msg, null, () => `Expected ${muPp(o1)} to be ${op} ${muPp(o2)}`);
  return assert(rbFSend(o1, op, o2), msg);
}

export function diff(exp: unknown, act: unknown): string {
  let result = "";

  const [expect, butwas] = thingsToDiff(exp, act);

  if (expect == null) return `Expected: ${muPp(exp)}\n  Actual: ${muPp(act)}`;

  Tempfile.create("expect", undefined, (a) => {
    a.puts(expect);

    Tempfile.create("butwas", undefined, (b) => {
      b.puts(butwas);

      const [cmd, ...args] = assertionsDiff()!.split(" ");
      result = getChildProcess().spawnSync(cmd, [...args, a.path()!, b.path()!]).stdout;
      result = result.replace(/^--- .+/m, "--- expected");
      result = result.replace(/^\+\+\+ .+/m, "+++ actual");

      if (result === "") {
        const klass = rbObjClassname(exp);
        result = [
          `No visible difference in the ${klass}#inspect output.\n`,
          "You should look at the implementation of #== on ",
          `${klass} or its members.\n`,
          expect,
        ].join("");
      }
    });
  });

  return result;
}

function thingsToDiff(exp: unknown, act: unknown): [string, string] | [null, null] {
  const expect = muPpForDiff(exp);
  const butwas = muPpForDiff(act);

  const [e1, e2] = [expect.includes("\n"), expect.includes("\\n")];
  const [b1, b2] = [butwas.includes("\n"), butwas.includes("\\n")];

  const needToDiff =
    (e1 !== e2 || b1 !== b2 || expect.length > 30 || butwas.length > 30 || expect === butwas) &&
    assertionsDiff();

  return needToDiff ? [expect, butwas] : [null, null];
}

let _diff: string | null | undefined;

function assertionsDiff(): string | null {
  if (_diff !== undefined) return _diff;

  const system = (cmd: string) =>
    getChildProcess().spawnSync(cmd, [Dir.pwd(), Dir.pwd()]).status === 0;
  _diff =
    /mswin|mingw/.test(RbConfig.CONFIG.host_os) && system("diff.exe")
      ? "diff.exe -u"
      : system("gdiff")
        ? "gdiff -u"
        : system("diff")
          ? "diff -u"
          : null;
  return _diff;
}

function isFalsy(value: unknown): boolean {
  return value == null || value === false;
}

function isInspectAsync(obj: unknown): obj is { inspect(): Promise<string> } {
  return (obj as { _isRecordsSynchronous?: boolean } | null)?._isRecordsSynchronous === false;
}

function isObjInspected(obj: unknown): obj is Record<string, unknown> {
  return (
    typeof obj === "object" &&
    obj !== null &&
    !isPlainHash(obj) &&
    !(obj instanceof Uint8Array) &&
    !(obj instanceof Error) &&
    !classpaths.has(obj) &&
    typeof (obj as { inspect?: unknown }).inspect !== "function"
  );
}

function elements(obj: unknown): unknown[] | null {
  if (Array.isArray(obj)) return obj;
  if (obj instanceof Map) return [...obj].flat();
  if (isPlainHash(obj) && !isModuleObject(obj)) return Object.entries(obj).flat();
  if (isStruct(obj)) return obj.members().map((_, i) => rstructGet(obj, i));
  if (obj instanceof Data) return obj.members().map((k) => obj[k]);
  return null;
}

/** @noRailsEquivalent PERMANENT */
export function asyncInspects(
  obj: unknown,
  found = new Set<{ inspect(): Promise<string> }>(),
  seen = new Set<unknown>(),
): Set<{ inspect(): Promise<string> }> {
  if (isInspectAsync(obj)) {
    found.add(obj);
  } else if (!seen.has(obj)) {
    seen.add(obj);
    const shown =
      obj instanceof Set ? obj : (elements(obj) ?? (isObjInspected(obj) ? Object.values(obj) : []));
    for (const element of shown) asyncInspects(element, found, seen);
  }
  return found;
}

async function awaitInspects(...objs: unknown[]): Promise<Map<unknown, string>> {
  const inspects = new Map<unknown, string>();
  for (const obj of asyncInspects(objs)) inspects.set(obj, await obj.inspect());
  return inspects;
}

const _inspects = new Map<unknown, string>();

function withMethod<T>(
  objs: object[],
  name: string,
  method: (self: unknown, original: (...args: unknown[]) => unknown, args: unknown[]) => unknown,
  block: () => T,
): T {
  const protos = [...new Set(objs.map((obj) => Object.getPrototypeOf(obj) as object))];
  const originals = protos.map((proto) => Object.getOwnPropertyDescriptor(proto, name));
  const methods = protos.map(
    (proto) => (proto as Record<string, (...args: unknown[]) => unknown>)[name],
  );
  try {
    for (const [i, proto] of protos.entries()) {
      Object.defineProperty(proto, name, {
        value(this: unknown, ...args: unknown[]) {
          return method(this, methods[i], args);
        },
        configurable: true,
      });
    }
    return block();
  } finally {
    protos.forEach((proto, i) => {
      const original = originals[i];
      if (original) Object.defineProperty(proto, name, original);
      else Reflect.deleteProperty(proto, name);
    });
  }
}

function withInspects<T>(
  objs: unknown[],
  inspects: Map<unknown, string> | undefined,
  block: () => T,
): T {
  const shown = [...asyncInspects(objs)].filter((obj) => !_inspects.has(obj));
  try {
    for (const obj of shown) _inspects.set(obj, inspects?.get(obj) ?? rbAnyToS(obj));
    return withMethod(
      shown,
      "inspect",
      (self, inspect) => _inspects.get(self) ?? inspect.call(self),
      block,
    );
  } finally {
    for (const obj of shown) _inspects.delete(obj);
  }
}

/** @noRailsEquivalent PERMANENT */
export function muPp(obj: unknown, inspects?: Map<unknown, string>): string {
  return withInspects([obj], inspects, () => rbInspect(obj));
}

async function muPpAsync(obj: unknown): Promise<string> {
  return muPp(obj, await awaitInspects(obj));
}

function muPpForDiff(obj: unknown): string {
  const str = muPp(obj);

  const single = /(?<!\\|^)\\n/m.test(str);
  const double = /(?<=\\|^)\\n/m.test(str);

  const process =
    single !== double
      ? single
        ? (s: string) => (s === "\\n" ? "\n" : s)
        : (s: string) => (s === "\\\\n" ? "\\n\n" : s)
      : (s: string) => s;

  return str.replace(/\\?\\n/g, process).replace(/:0x[a-fA-F0-9]{4,}/gm, ":0xXXXXXX");
}

export function message(
  msg: string | (() => string) | null,
  ending: string | null,
  defaultMessage: () => string,
): () => string {
  return () => {
    if (typeof msg === "function") msg = msg().replace(/\.$/, "");
    const customMessage = msg == null || msg === "" ? "" : `${msg}.\n`;
    return `${customMessage}${defaultMessage()}${ending ?? "."}`;
  };
}

function refute(test: unknown, msg: string | (() => string) | null = null): true {
  msg ||= message(null, null, () => `Expected ${muPp(test)} to not be truthy`);
  return assert(test == null || test === false, msg);
}

const E = "";

interface DeferredPluck {
  relation: AsyncRelation;
  columnNames: (string | string[])[];
  ids(): Promise<unknown[]>;
}

interface DeferredIds {
  left?: { name: string } | { expr: { name: string }[] };
  innerRelations?: (AsyncRelation | DeferredPluck | { ids(): Promise<unknown[]> })[];
}

interface RecordLike {
  _attributes: { writeFromUser(name: string, value: unknown): unknown };
  attributes: Record<string, unknown>;
  changedAttributeNamesToSave: string[];
  association(name: string): {
    klass: AsyncRelation["model"] | null;
    target: unknown;
    isLoaded(): boolean;
    reset(): void;
  };
  inspect(): string;
  isPersisted(): boolean;
}

interface ReflectionLike {
  name: string;
  klass: AsyncRelation["model"];
  scope?: ((...args: unknown[]) => unknown) | null;
  throughReflection: ReflectionLike | null;
  sourceReflection: ReflectionLike | null;
  isPolymorphic(): boolean;
  scopeFor(relation: AsyncRelation, owner?: RecordLike): AsyncRelation;
}

interface ResultLike {
  columns: string[];
  rows: unknown[][];
}

interface AssociationLike {
  target: RecordLike[];
  isLoaded(): boolean;
  isViolatesStrictLoading(): boolean;
  loadTarget(): unknown;
  mergeTargetLists(persisted: unknown[], memory: RecordLike[]): RecordLike[];
  reset(): void;
}

/** @noRailsEquivalent PERMANENT */
export interface AsyncRelation {
  model: {
    connectionPool(): {
      isActiveConnection(): unknown;
      withConnectionSync<T>(
        block: (c: { lock: { synchronize(block: () => unknown): unknown } }) => T,
      ): T;
    };
    _reflectOnAssociation(name: string): ReflectionLike | null;
    primaryKey: string | string[] | null;
    columnsHash(): Record<string, { collation: string | null; isCaseSensitive?(): boolean }>;
    ensureSchemaLoaded(): Promise<void>;
    scopeForAssociation(): AsyncRelation;
    typeForAttribute(name: string): {
      cast(value: unknown): unknown;
      deserialize(value: unknown): unknown;
      type(): string | undefined;
    };
    unscoped(): AsyncRelation;
  };
  loaded: boolean;
  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE relation-load-result-and-deferred-distinct-pk-names-converge
   */
  _loadResult: Promise<unknown[]> | null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _isRecordsSynchronous: boolean;
  includesValues: unknown[];
  preloadValues: unknown[];
  selectValues: unknown[];
  groupValues: unknown[];
  limitValue: number | string | null;
  offsetValue: number | string | null;
  isEagerLoading: boolean;
  whereClause: { predicates: DeferredIds[] };
  target?: RecordLike[];
  proxyAssociation?: AssociationLike;
  scope?(): AsyncRelation;
  clone(): AsyncRelation;
  ids(): unknown[] | Promise<unknown[]>;
  skipPreloadingBang(): AsyncRelation;
  toAry(): unknown[] | null;
  load(): Promise<object>;
  records(): Promise<unknown[]>;
  execMainQuery(): ResultLike | Promise<ResultLike>;
  execQueries(): Promise<unknown[]>;
  withConnection<T>(block: () => Promise<T>): Promise<T>;
  preloadAssociations(records: unknown[]): Promise<void>;
  inspect(): string | Promise<string>;
}

type Records = AsyncEquals & AsyncRelation;

function isRecords(obj: unknown): obj is Records {
  return (
    typeof (obj as { _isRecordsSynchronous?: boolean } | null)?._isRecordsSynchronous === "boolean"
  );
}

function nestedRecords(
  obj: unknown,
  found = new Set<Records>(),
  seen = new Set<unknown>(),
): Set<Records> {
  if (isRecords(obj)) {
    found.add(obj);
  } else if (!seen.has(obj)) {
    seen.add(obj);
    for (const element of elements(obj) ?? []) nestedRecords(element, found, seen);
  }
  return found;
}

function isQueried(relation: Records, other: unknown): boolean {
  return (
    Array.isArray(other) ||
    "proxyAssociation" in relation ||
    (isRecords(other) && "proxyAssociation" in other)
  );
}

/** @noRailsEquivalent PERMANENT */
export function equal(
  exp: unknown,
  act: unknown,
  { load }: { load?: (relation: AsyncRelation) => Promise<unknown[]> } = {},
): boolean | undefined | Promise<boolean | undefined> {
  const comparisons: (() => unknown)[] = [];
  let result = false;
  try {
    result = withMethod(
      [...nestedRecords([exp, act])],
      "equals",
      (self, equals, [other]) => {
        const operand = Array.isArray(other) ? [...(other as unknown[])] : other;
        if (!isQueried(self as Records, operand)) return equals.call(self, operand);
        if (load) {
          const loads = Promise.allSettled([
            load(self as Records),
            isRecords(operand) ? load(operand) : operand,
          ]);
          comparisons.push(async () => {
            const [records, others] = (await loads).map((loaded) => {
              if (loaded.status === "rejected") throw loaded.reason;
              return loaded.value;
            });
            return Array.isArray(others) ? rbEqual(records, others) : rbEqual(others, records);
          });
        } else {
          comparisons.push(() => equals.call(self, operand));
        }
        return true;
      },
      () => rbEqual(exp, act),
    );
  } catch (error) {
    if (comparisons.length === 0) throw error;
    comparisons.push(() => {
      throw error;
    });
  }
  comparisons.push(() => result);

  let answer: unknown = true;
  for (const compare of comparisons) {
    if (answer instanceof Promise) {
      answer = answer.then((equals) => (isFalsy(equals) ? equals : compare()));
    } else {
      answer = compare();
      if (isFalsy(answer)) break;
    }
  }
  return answer as boolean | undefined | Promise<boolean | undefined>;
}

function equalAsync(exp: unknown, act: unknown): unknown {
  const result = equal(exp, act);
  return isRecords(exp) || isRecords(act) ? Promise.resolve(result) : result;
}

export function assertEqual<T extends AsyncEquals>(
  exp: NotAny<T>,
  act: unknown,
  msg?: string | (() => string) | null,
): Promise<true>;
export function assertEqual<T extends AsyncEquals>(
  exp: unknown,
  act: NotAny<T>,
  msg?: string | (() => string) | null,
): Promise<true>;
export function assertEqual<E, A>(
  exp: E,
  act: A,
  msg?: string | (() => string) | null,
): EqualityResult<E | A>;
export function assertEqual(
  exp: unknown,
  act: unknown,
  msg: string | (() => string) | null = null,
): true | Promise<true> {
  const equals = equalAsync(exp, act);
  if (equals instanceof Promise) {
    return equals.then(async (result) => {
      const inspects = isFalsy(result) ? await awaitInspects(exp, act) : undefined;
      return assert(
        result,
        message(msg, E, () => withInspects([exp, act], inspects, () => diff(exp, act))),
      );
    });
  }
  msg = message(msg, E, () => diff(exp, act));
  const result = assert(equals, msg);

  if (exp == null) {
    if (Minitest.VERSION >= "6") {
      refuteNil(exp, "Use assert_nil if expecting nil.");
    } else if (verbose() != null) {
      stderr.write("DEPRECATED: Use assert_nil if expecting nil. This will fail in Minitest 6.\n");
    }
  }

  return result;
}

function refuteEqual(
  exp: unknown,
  act: unknown,
  msg: string | (() => string) | null = null,
): true | Promise<true> {
  const equals = equalAsync(exp, act);
  if (equals instanceof Promise) {
    return equals.then(async (result) => {
      const [expected, actual] = isFalsy(result)
        ? []
        : [await muPpAsync(exp), await muPpAsync(act)];
      return refute(
        result,
        message(msg, null, () => `Expected ${actual} to not be equal to ${expected}`),
      );
    });
  }
  msg = message(msg, null, () => `Expected ${muPp(act)} to not be equal to ${muPp(exp)}`);
  return refute(equals, msg);
}

export function assertNotEqual<T extends AsyncEquals>(
  exp: NotAny<T>,
  act: unknown,
  msg?: string | (() => string) | null,
): Promise<true>;
export function assertNotEqual<T extends AsyncEquals>(
  exp: unknown,
  act: NotAny<T>,
  msg?: string | (() => string) | null,
): Promise<true>;
export function assertNotEqual<E, A>(
  exp: E,
  act: A,
  msg?: string | (() => string) | null,
): EqualityResult<E | A>;
export function assertNotEqual(
  exp: unknown,
  act: unknown,
  msg: string | (() => string) | null = null,
): true | Promise<true> {
  return refuteEqual(exp, act, msg);
}

/** @noRailsEquivalent PERMANENT */
export function assertNil(obj: unknown, msg: string | (() => string) | null = null): true {
  msg = message(msg, null, () => `Expected ${muPp(obj)} to be nil`);
  return assert(obj == null || (obj as { isNil?: () => boolean }).isNil?.(), msg);
}

function refuteNil(obj: unknown, msg: string | (() => string) | null = null): true {
  msg = message(msg, null, () => `Expected ${muPp(obj)} to not be nil`);
  return refute(obj == null || (obj as { isNil?: () => boolean }).isNil?.(), msg);
}

export function assertNotNil(obj: unknown, msg: string | (() => string) | null = null): true {
  return refuteNil(obj, msg);
}

export function assertInstanceOf(
  cls: abstract new (...args: never) => unknown,
  obj: unknown,
  msg: string | (() => string) | null = null,
): true {
  msg = message(
    msg,
    null,
    () => `Expected ${muPp(obj)} to be an instance of ${rbModToS(cls)}, not ${rbObjClassname(obj)}`,
  );

  return assert(rbObjClass(obj) === cls, msg);
}

export function assertKindOf(
  cls: abstract new (...args: never) => unknown,
  obj: unknown,
  msg: string | (() => string) | null = null,
): true {
  msg = message(
    msg,
    null,
    () => `Expected ${muPp(obj)} to be a kind of ${rbModToS(cls)}, not ${rbObjClassname(obj)}`,
  );

  return assert(Object(obj) instanceof cls, msg);
}

export function assertNotKindOf(
  cls: abstract new (...args: never) => unknown,
  obj: unknown,
  msg: string | (() => string) | null = null,
): true {
  msg = message(msg, null, () => `Expected ${muPp(obj)} to not be a kind of ${rbModToS(cls)}`);

  return assertNot(Object(obj) instanceof cls, msg);
}

export function assertMatch(
  matcher: RegExp | string,
  obj: string,
  msg: string | (() => string) | null = null,
): RegExpExecArray | null {
  msg = message(msg, null, () => `Expected ${muPp(matcher)} to match ${muPp(obj)}`);
  assert(
    typeof matcher === "string" || matcher instanceof RegExp,
    () => `Expected ${muPp(matcher)} (${rbObjClassname(matcher)}) to respond to #=~`,
  );
  if (typeof matcher === "string") matcher = new RegExp(regexpEscape(matcher));
  const lastMatch = matcher.exec(obj);
  assert(lastMatch != null, msg);

  return lastMatch;
}

function refuteMatch(
  matcher: RegExp | string,
  obj: string,
  msg: string | (() => string) | null = null,
): true {
  msg = message(msg, null, () => `Expected ${muPp(matcher)} to not match ${muPp(obj)}`);
  if (typeof matcher === "string") matcher = new RegExp(regexpEscape(matcher));
  return refute(matcher.exec(obj), msg);
}

export function assertNoMatch(
  matcher: RegExp | string,
  obj: string,
  msg: string | (() => string) | null = null,
): true {
  return refuteMatch(matcher, obj, msg);
}

function refuteInDelta(
  exp: number,
  act: number,
  delta: number = 0.001,
  msg: string | (() => string) | null = null,
): true {
  const n = Math.abs(exp - act);
  msg = message(msg, null, () => `Expected |${exp} - ${act}| (${n}) to not be <= ${delta}`);
  return refute(delta >= n, msg);
}

export const assertNotInDelta = refuteInDelta;

function refuteInEpsilon(
  exp: number,
  act: number,
  epsilon: number = 0.001,
  msg: string | (() => string) | null = null,
): true {
  return refuteInDelta(exp, act, Math.min(Math.abs(exp), Math.abs(act)) * epsilon, msg);
}

export const assertNotInEpsilon = refuteInEpsilon;

function refuteInstanceOf(
  cls: abstract new (...args: never) => unknown,
  obj: unknown,
  msg: string | (() => string) | null = null,
): true {
  msg = message(msg, null, () => `Expected ${muPp(obj)} to not be an instance of ${rbModToS(cls)}`);
  return refute(rbObjClass(obj) === cls, msg);
}

export const assertNotInstanceOf = refuteInstanceOf;

function refuteOperator(
  o1: unknown,
  op: string,
  o2?: unknown,
  msg: string | (() => string) | null = null,
): true {
  if (o2 === undefined) {
    msg = message(msg, null, () => `Expected ${muPp(o1)} to not be ${op}`);
    return refute(rbFSend(o1, op), msg);
  }
  msg = message(msg, null, () => `Expected ${muPp(o1)} to not be ${op} ${muPp(o2)}`);
  return refute(rbFSend(o1, op, o2), msg);
}

export const assertNotOperator = refuteOperator;

function caseEqual(expected: unknown, actual: unknown): unknown {
  if (expected instanceof RegExp) return typeof actual === "string" && expected.test(actual);
  if (typeof expected === "function") return actual instanceof (expected as new () => unknown);
  return equal(expected, actual);
}

export const Assertions = {
  assertNot,
  assertRaises,
  assertRaise,
  assertNothingRaised,
  assertDifference,
  assertNoDifference,
  assertChanges,
  assertNoChanges,
};
