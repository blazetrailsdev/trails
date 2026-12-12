import "vitest";
import { afterEach, beforeEach, expect } from "vitest";
import type { TestContext } from "vitest";
import { getFn, getHooks, setFn } from "vitest/suite";
import { Time } from "@blazetrails/date";
import { publicInstanceMethods, isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { iseqLocationSetup } from "@blazetrails/ruby-compat/method";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { rbModMethodDefined, rbModToS, rbFSend, TopLevel } from "@blazetrails/ruby-compat/object";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ForkTracker } from "../fork-tracker.js";
import { safeConstantize } from "../inflector.js";
import { TestCase } from "../test-case.js";
import { Isolation, isForkingEnv } from "./isolation.js";
import { TestHelper as ExecutorTestHelper } from "../executor/test-helper.js";
import type { CompletableExecution } from "../execution-wrapper.js";
import { Assertion, Skip, Test, UnexpectedError, _takeAssertions } from "./assertions.js";

declare module "vitest" {
  interface TestContext {
    testCase: TestCase;
  }
}

type Matcher = RegExp | ((desc: string, ...additional: string[]) => boolean);
type DescribedSuite = { name: string; file?: unknown; suite?: DescribedSuite };
type SpecClass = typeof TestCase & { name: string; desc?: string; children?: SpecClass[] };

/** @noRailsEquivalent PERMANENT */
export const TYPES: [Matcher, typeof TestCase][] = [[/(?:)/, TestCase]];

/** @noRailsEquivalent PERMANENT */
export function registerSpecType(
  matcherOrKlass: Matcher | typeof TestCase,
  klass: typeof TestCase | undefined = undefined,
  block: Matcher | undefined = undefined,
): void {
  let matcher: Matcher;
  if (block) {
    [matcher, klass] = [block, matcherOrKlass as typeof TestCase];
  } else {
    matcher = matcherOrKlass as Matcher;
  }
  TYPES.unshift([matcher, klass!]);
}

/** @noRailsEquivalent PERMANENT */
export function specType(desc: string, ...additional: string[]): typeof TestCase {
  return TYPES.find(([matcher]) => {
    if (typeof matcher === "function") {
      return matcher(desc, ...additional);
    } else {
      return matcher.test(String(desc));
    }
  })![1];
}

function children(klass: SpecClass): SpecClass[] {
  if (!Object.hasOwn(klass, "children")) klass.children = [];
  return klass.children!;
}

function nukeTestMethodsBang(klass: SpecClass): void {
  for (const name of publicInstanceMethods(klass).filter((n) => /^test_/.test(n))) {
    Object.defineProperty(klass.prototype, name, { value: undefined, configurable: true });
    rbClearMethodCache();
  }
}

function create(sclas: SpecClass, name: string, desc: string): SpecClass {
  const cls: SpecClass = class extends sclas {};
  Object.defineProperty(cls, "name", { value: name });
  cls.desc = desc;
  nukeTestMethodsBang(cls);

  children(sclas).push(cls);

  return cls;
}

const shared = ((globalThis as Record<string, unknown>).__asAutorunState ??= {
  described: new WeakMap<object, SpecClass>(),
  executions: new WeakMap<TestCase, CompletableExecution>(),
  capturing: new WeakSet<object>(),
  captured: new WeakMap<TestCase, { from: number; at: number; count: number }>(),
}) as {
  described: WeakMap<object, SpecClass>;
  executions: WeakMap<TestCase, CompletableExecution>;
  capturing: WeakSet<object>;
  captured: WeakMap<TestCase, { from: number; at: number; count: number }>;
  fileClass?: SpecClass;
};
shared.fileClass = undefined;
const described = shared.described;

/** @noRailsEquivalent PERMANENT */
export function describe(suite: DescribedSuite | undefined): SpecClass {
  if (suite === undefined || suite.file === suite) {
    return (shared.fileClass ??= create(specType(""), "", ""));
  }
  let cls = described.get(suite);
  if (cls === undefined) {
    const constant = safeConstantize(suite.name);
    if (typeof constant === "function" && constant.prototype instanceof TestCase) {
      cls = constant as SpecClass;
    } else {
      const parent =
        suite.suite === undefined || suite.suite.file === suite.suite ? undefined : suite.suite;
      const stackLast = parent === undefined ? shared.fileClass : describe(parent);
      const name = [stackLast?.name, suite.name].filter((n) => n != null && n !== "").join("::");
      const sclas = stackLast || specType(suite.name);
      cls = create(sclas, name, suite.name);
    }
    described.set(suite, cls);
  }
  return cls;
}

const executions = shared.executions;

const capturing = shared.capturing;
const captured = shared.captured;
const raised = new WeakMap<TestCase, unknown[]>();

const suiteHooks = new WeakMap<object, (...args: unknown[]) => unknown>();
const isolatedTasks = new WeakSet<object>();

/** @noRailsEquivalent PERMANENT */
function withSuiteHooks(context: TestContext): () => Promise<void> {
  const { task } = context;
  const test = getFn(task);
  isolatedTasks.add(task);
  const suites: NonNullable<typeof task.suite>[] = [];
  for (let suite = task.suite; suite !== undefined && suite !== task.file; suite = suite.suite) {
    suites.unshift(suite);
  }
  for (const suite of suites) {
    const { beforeEach: setup, afterEach: teardown } = getHooks(suite);
    for (const hooks of [setup, teardown] as unknown[][]) {
      hooks.forEach((hook, i) => {
        if (suiteHooks.has(hook as object)) return;
        const run = hook as (...args: unknown[]) => unknown;
        const inParent = (...args: unknown[]): unknown =>
          isolatedTasks.has((args[0] as TestContext).task) ? undefined : run(...args);
        suiteHooks.set(inParent, run);
        hooks[i] = inParent;
      });
    }
  }
  return async () => {
    const errors: unknown[] = [];
    const cleanups: (() => unknown)[] = [];
    const attempt = async (block: () => unknown): Promise<void> => {
      try {
        await block();
      } catch (error) {
        errors.push(error);
      }
    };
    await attempt(async () => {
      for (const suite of suites) {
        for (const hook of getHooks(suite).beforeEach) {
          const cleanup = await suiteHooks.get(hook)!(context, suite);
          if (typeof cleanup === "function") cleanups.unshift(cleanup as () => unknown);
        }
      }
      await test();
    });
    for (const suite of [...suites].reverse()) {
      for (const hook of [...getHooks(suite).afterEach].reverse()) {
        await attempt(() => suiteHooks.get(hook)!(context, suite));
      }
    }
    for (const cleanup of cleanups) await attempt(cleanup);
    const { onFinished = [] } = task as { onFinished?: ((context: TestContext) => unknown)[] };
    for (const finished of [...onFinished].reverse()) await attempt(() => finished(context));
    if (errors.length > 0) throw errors[0];
  };
}

beforeEach(async (context: TestContext) => {
  _takeAssertions();
  const klass = describe(context.task.suite);
  const testName = `test_${context.task.name.replace(/\s+/g, "_")}`;
  const defined = rbModMethodDefined(klass, testName);
  if (defined) throw new RuntimeError(`${testName} is already defined in ${rbModToS(klass)}`);
  const testCase = (context.testCase = new klass(testName));
  if (isModuleIncluded(klass, Isolation)) {
    const body = isForkingEnv() ? withSuiteHooks(context) : getFn(context.task);
    const isolated = async (): Promise<void> => {
      try {
        await body();
      } finally {
        testCase.assertions = (expect.getState().assertionCalls ?? 0) + _takeAssertions();
      }
    };
    iseqLocationSetup(isolated, context.task.file.filepath, context.task.location?.line ?? 0);
    Object.defineProperty(testCase, testName, { value: isolated, configurable: true });
    setFn(context.task, async () => {
      const result = await testCase.run();
      if (env["ISOLATION_TEST"] != null || !result.failure) return;
      if (result.failure instanceof Skip) context.skip(result.failure.message);
      throw result.failure instanceof UnexpectedError ? result.failure.error : result.failure;
    });
    return;
  }
  captured.set(testCase, { from: context.task.result?.errors?.length ?? 0, at: -1, count: 0 });
  const suites = [];
  for (let suite = context.task.suite; suite !== undefined; suite = suite.suite) suites.push(suite);
  if (!suites.includes(context.task.file)) suites.push(context.task.file);
  for (const suite of suites) {
    const hooks = getHooks(suite).beforeEach;
    hooks.forEach((hook, i) => {
      if (capturing.has(hook)) return;
      const captureHookExceptions = async function (this: unknown, ...args: unknown[]) {
        try {
          return await (hook as (...a: unknown[]) => unknown).apply(this, args);
        } catch (e) {
          const raisedIn = (args[0] as TestContext | undefined)?.testCase;
          if (raisedIn !== undefined)
            (raised.get(raisedIn) ?? raised.set(raisedIn, []).get(raisedIn)!).push(e);
          throw e;
        }
      } as typeof hook;
      Object.assign(captureHookExceptions, hook);
      capturing.add(captureHookExceptions);
      hooks[i] = captureHookExceptions;
    });
  }
  const run = getFn(context.task);
  if (!capturing.has(run)) {
    const captureExceptions = async (): Promise<void> => {
      try {
        await run();
      } catch (e) {
        if ((e as { code?: unknown } | null)?.code !== "VITEST_PENDING") {
          const body = captured.get(context.testCase)!;
          body.at = context.task.result?.errors?.length ?? 0;
          body.count = Array.isArray(e) ? e.length : 1;
          context.testCase.failures.push(
            e instanceof Assertion ? e : new UnexpectedError(e as Error),
          );
        }
        throw e;
      }
    };
    capturing.add(captureExceptions);
    setFn(context.task, captureExceptions);
  }
  const test = getFn(context.task);
  iseqLocationSetup(test, context.task.file.filepath, context.task.location?.line ?? 0);
  Object.defineProperty(testCase, testName, { value: test, configurable: true });
  if (isModuleIncluded(klass, ExecutorTestHelper)) {
    executions.set(testCase, await TopLevel.Trails!.application!.executor.runBang());
  }
  try {
    for (const hook of Test.SETUP_METHODS) await rbFSend(testCase, hook);
  } catch (e) {
    if ((e as { code?: unknown } | null)?.code !== "VITEST_PENDING") {
      const body = captured.get(testCase)!;
      body.at = body.from;
      body.count = 1;
      testCase.failures.push(e instanceof Assertion ? e : new UnexpectedError(e as Error));
    }
    throw e;
  }
});

afterEach(async (context: TestContext) => {
  const testCase = context.testCase;
  if (testCase === undefined || isModuleIncluded(testCase.constructor, Isolation)) return;
  const task = context.task as {
    mode?: string;
    result?: { state?: string; errors?: unknown[] };
  };
  testCase.assertions = (expect.getState().assertionCalls ?? 0) + _takeAssertions();
  const { from, at, count } = captured.get(testCase) ?? { from: 0, at: -1, count: 0 };
  (task.result?.errors ?? []).forEach((e, i) => {
    if (i < from || (i >= at && i < at + count)) return;
    const raisedInHooks = raised.get(testCase) ?? [];
    const j = raisedInHooks.findIndex((r) =>
      r instanceof Object
        ? (r as Error).message === (e as Error | null)?.message &&
          (r as Error).name === (e as Error | null)?.name
        : String(r) === (e as Error | null)?.message,
    );
    if (j !== -1) e = raisedInHooks.splice(j, 1)[0];
    testCase.failures.push(e instanceof Assertion ? e : new UnexpectedError(e as Error));
  });
  if (task.mode === "skip" || task.mode === "todo" || task.result?.state === "skip") {
    testCase.failures.push(new Skip());
  }
  const failures = testCase.failures.length;
  try {
    for (const hook of Test.TEARDOWN_METHODS) {
      await testCase.captureExceptions(() => rbFSend(testCase, hook));
    }
  } finally {
    await executions.get(testCase)?.completeBang();
    executions.delete(testCase);
  }
  if (testCase.failures.length > failures) throw testCase.failures[failures];
});

interface ForkedWorker {
  process: NodeProcess;
  __vitest_worker__: { config: { root: string }; rpc: object };
}

ForkTracker.afterFork(() => {
  const host: object = globalThis;
  const { process, __vitest_worker__: worker } = host as ForkedWorker;
  const { Console } = process.getBuiltinModule("node:console");
  globalThis.console = new Console(process.stdout, process.stderr);
  process.exit = (code) => {
    process.emit("exit", Number(code ?? process.exitCode ?? 0));
  };
  const { root } = worker.config;
  const imported = {
    fetch(id: string) {
      const rooted = /^\/(?:packages|examples)\//.test(id) ? `${root}${id}` : id;
      return { externalize: rooted };
    },
    resolveId: () => null,
  };
  worker.rpc = new Proxy(imported, {
    get: (target, name) => Reflect.get(target, name) ?? (() => Promise.resolve()),
  });
});

interface NodeProcess {
  stdout: unknown;
  stderr: unknown;
  exitCode?: number | string | null;
  exit: (code?: number | string | null) => void;
  emit(event: "exit", code: number): boolean;
  getBuiltinModule(id: "node:console"): { Console: new (out: unknown, err: unknown) => Console };
}

expect.addEqualityTesters([
  function timeEquals(a: unknown, b: unknown): boolean | undefined {
    if (!(a instanceof Time) || !(b instanceof Time)) return undefined;
    return a.toR().cmp(b.toR()) === 0;
  },
]);
