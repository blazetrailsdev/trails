import "vitest";
import { afterEach, beforeEach, expect, TestRunner } from "vitest";
import type { TestContext } from "vitest";
import { Time } from "@blazetrails/date";
import { publicInstanceMethods, isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { iseqLocationSetup } from "@blazetrails/ruby-compat/method";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { rbModMethodDefined, rbModToS, rbFSend, TopLevel } from "@blazetrails/ruby-compat/object";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { safeConstantize } from "../inflector.js";
import { TestCase } from "../test-case.js";
import { Isolation } from "./isolation.js";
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
  testFns: new WeakMap<object, () => Promise<void>>(),
}) as {
  described: WeakMap<object, SpecClass>;
  executions: WeakMap<TestCase, CompletableExecution>;
  capturing: WeakSet<object>;
  captured: WeakMap<TestCase, { from: number; at: number; count: number }>;
  testFns: WeakMap<object, () => Promise<void>>;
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

function captureHooks(suite: Parameters<typeof TestRunner.getSuiteHooks>[0]): void {
  for (const name of ["beforeEach", "afterEach"] as const) {
    const hooks = TestRunner.getSuiteHooks(suite)[name] as ((...args: unknown[]) => unknown)[];
    hooks.forEach((hook, i) => {
      if (capturing.has(hook)) return;
      const captureHookExceptions = async function (this: unknown, ...args: unknown[]) {
        const testCase = (args[0] as TestContext | undefined)?.testCase;
        const isolated =
          testCase !== undefined && isModuleIncluded(testCase.constructor, Isolation);
        if (isolated && env["ISOLATION_TEST"] == null) return;
        try {
          return await hook.apply(this, args);
        } catch (exception) {
          const e = testCase === undefined ? exception : sanitize(testCase, exception);
          if (name === "beforeEach" && testCase !== undefined)
            (raised.get(testCase) ?? raised.set(testCase, []).get(testCase)!).push(e);
          throw e;
        }
      };
      Object.assign(captureHookExceptions, hook);
      capturing.add(captureHookExceptions);
      hooks[i] = captureHookExceptions;
    });
  }
}

function sanitize(testCase: Test, e: unknown): unknown {
  if (Test.PASSTHROUGH_EXCEPTIONS.some((klass) => e instanceof klass)) return e;
  if (e instanceof Assertion) return e;
  return testCase.sanitizeException(e as Error);
}

type TestTask = TestContext["task"];
const testFns = shared.testFns;
const getTestFn = (task: TestTask): (() => unknown) =>
  testFns.get(task) ?? TestRunner.getTestFn(task);

if ("__vitest_worker__" in globalThis) {
  Object.assign(TestRunner.prototype, { runTask: (task: TestTask) => getTestFn(task)() });

  const collector = TestRunner.getCurrentSuite();
  const { on } = collector;
  collector.on = (name, ...hooks) => {
    hooks.forEach((hook) => capturing.add(hook));
    on(name, ...hooks);
  };

  beforeEach(async (context: TestContext) => {
    _takeAssertions();
    const klass = describe(context.task.suite);
    const testName = `test_${context.task.name.replace(/\s+/g, "_")}`;
    const defined = rbModMethodDefined(klass, testName);
    if (defined) throw new RuntimeError(`${testName} is already defined in ${rbModToS(klass)}`);
    const testCase = (context.testCase = new klass(testName));
    const suites = [];
    for (let suite = context.task.suite; suite !== undefined; suite = suite.suite)
      suites.push(suite);
    if (!suites.includes(context.task.file)) suites.push(context.task.file);
    suites.forEach(captureHooks);
    if (isModuleIncluded(klass, Isolation)) {
      const body = getTestFn(context.task);
      const isolated = async (): Promise<void> => {
        try {
          await body();
        } finally {
          testCase.assertions = (expect.getState().assertionCalls ?? 0) + _takeAssertions();
        }
      };
      iseqLocationSetup(isolated, context.task.file.filepath, context.task.location?.line ?? 0);
      Object.defineProperty(testCase, testName, { value: isolated, configurable: true });
      testFns.set(context.task, async () => {
        const result = await testCase.run();
        if (env["ISOLATION_TEST"] != null || !result.failure) return;
        if (result.failure instanceof Skip) context.skip(result.failure.message);
        throw result.failure instanceof UnexpectedError ? result.failure.error : result.failure;
      });
      return;
    }
    captured.set(testCase, { from: context.task.result?.errors?.length ?? 0, at: -1, count: 0 });
    const run = getTestFn(context.task);
    if (!capturing.has(run)) {
      const captureExceptions = async (): Promise<void> => {
        try {
          await run();
        } catch (exception) {
          const e = sanitize(context.testCase, exception);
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
      testFns.set(context.task, captureExceptions);
    }
    const test = getTestFn(context.task);
    iseqLocationSetup(test, context.task.file.filepath, context.task.location?.line ?? 0);
    Object.defineProperty(testCase, testName, { value: test, configurable: true });
    if (isModuleIncluded(klass, ExecutorTestHelper)) {
      executions.set(testCase, await TopLevel.Trails!.application!.executor.runBang());
    }
    try {
      for (const hook of Test.SETUP_METHODS) await rbFSend(testCase, hook);
    } catch (exception) {
      const e = sanitize(testCase, exception);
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
    (context.task.meta as { assertions?: number }).assertions = testCase.assertions;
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
      const execution = executions.get(testCase);
      if (execution !== undefined && TopLevel.Trails!.application!.executor.active()) {
        await execution.completeBang();
      }
      executions.delete(testCase);
    }
    if (testCase.failures.length > failures) throw testCase.failures[failures];
  });

  collector.on = on;

  expect.addEqualityTesters([
    function timeEquals(a: unknown, b: unknown): boolean | undefined {
      if (!(a instanceof Time) || !(b instanceof Time)) return undefined;
      return a.toR().cmp(b.toR()) === 0;
    },
  ]);
}
