import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";

import { include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Executor } from "../../lib/executor.js";
import { TestHelper as ExecutorTestHelper } from "../../lib/executor/test-helper.js";
import { TestCase } from "../../lib/test-case.js";
import { registerSpecType } from "../../lib/testing/autorun.js";
import { Assertion, UnexpectedError } from "../../lib/testing/assertions.js";

describe("autorun captures the body's exception (minitest/test.rb:190-198)", () => {
  const ran = new Map<string, TestCase>();
  const assertion = new Assertion("Expected false to be truthy.");
  const raised = new TypeError("boom");
  let warn: MockInstance<typeof console.warn>;

  beforeAll(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterAll(() => {
    warn.mockRestore();
  });

  afterEach((context) => {
    ran.set(context.task.name, context.testCase);
  });

  it.fails("raises an Assertion", () => {
    throw assertion;
  });

  it("keeps the Assertion as itself", () => {
    const testCase = ran.get("raises an Assertion")!;
    expect(testCase.failures).toEqual([assertion]);
    expect(testCase.failures[0]).toBe(assertion);
    expect(testCase.isError()).toBe(false);
  });

  it("counts through testCase", ({ testCase }) => {
    testCase.assertions += 1;
  });

  it("keeps the count a helper added to testCase", () => {
    expect(ran.get("counts through testCase")!.assertions).toBe(1);
  });

  it.fails("raises any other exception", () => {
    throw raised;
  });

  it("wraps any other exception in an UnexpectedError", () => {
    const testCase = ran.get("raises any other exception")!;
    expect(testCase.failures.length).toBe(1);
    expect(testCase.failures[0]).toBeInstanceOf(UnexpectedError);
    expect((testCase.failures[0] as UnexpectedError).error).toBe(raised);
    expect(testCase.isError()).toBe(true);
  });

  it("stays quiet about missing assertions for a test that raised", () => {
    const warned = warn.mock.calls.map((call) => String(call[0])).join("\n");
    expect(warned).not.toMatch(/Test is missing assertions: `raises any other exception`/);
  });

  it.fails("fails a soft expectation, then raises", () => {
    expect.soft(1).toBe(2);
    throw raised;
  });

  it("seats the errors the body did not raise beside the one it did", () => {
    const testCase = ran.get("fails a soft expectation, then raises")!;
    expect(testCase.failures.length).toBe(2);
    expect((testCase.failures[0] as UnexpectedError).error).toBe(raised);
    expect(testCase.failures[1]).toBeInstanceOf(Assertion);
    expect(testCase.failures[1]).not.toBeInstanceOf(UnexpectedError);
    expect(testCase.failures[1].message).toMatch(/expected 1 to be 2/);
  });

  it.fails("fails a vitest expect", () => {
    expect(1).toBe(2);
  });

  it("keeps the failed expect as an Assertion", () => {
    const testCase = ran.get("fails a vitest expect")!;
    expect(testCase.failures.length).toBe(1);
    expect(testCase.failures[0]).toBeInstanceOf(Assertion);
    expect(testCase.failures[0]).not.toBeInstanceOf(UnexpectedError);
    expect(testCase.isError()).toBe(false);
  });

  describe("when a beforeEach hook raises", () => {
    beforeEach((context) => {
      if (context.task.name === "never runs its body") throw raised;
    });

    it.fails("never runs its body", () => {});

    it("seats the hook's error as an UnexpectedError", () => {
      const testCase = ran.get("never runs its body")!;
      expect(testCase.failures.length).toBe(1);
      expect(testCase.isError()).toBe(true);
      expect((testCase.failures[0] as UnexpectedError).error.message).toBe("boom");
    });

    it("seats the raised object, not vitest's serialized copy", () => {
      const testCase = ran.get("never runs its body")!;
      expect((testCase.failures[0] as UnexpectedError).error).toBe(raised);
    });
  });

  it.fails("raises an array of exceptions", () => {
    throw [raised, new RangeError("nope")];
  });

  it("seats a raised array once, though vitest records one error per element", () => {
    const testCase = ran.get("raises an array of exceptions")!;
    expect(testCase.failures.length).toBe(1);
    expect((testCase.failures[0] as UnexpectedError).error).toEqual([
      raised,
      new RangeError("nope"),
    ]);
  });

  it.fails("times out", { timeout: 10 }, () => new Promise<void>(() => {}));

  it("seats a timeout once, as the error vitest rejected the body with", () => {
    const testCase = ran.get("times out")!;
    expect(testCase.failures.length).toBe(1);
    expect((testCase.failures[0] as UnexpectedError).error).toBeInstanceOf(Error);
    expect((testCase.failures[0] as UnexpectedError).error.message).toMatch(/timed out in 10ms/);
  });

  let tries = 0;
  const outcomes = [
    (): void => {
      throw raised;
    },
    (): void => {},
  ];

  it("raises on its first try only", { retry: 1 }, () => {
    outcomes[tries++]();
  });

  it("gives each try a test case holding that try's errors alone", () => {
    expect(tries).toBe(2);
    expect(ran.get("raises on its first try only")!.failures).toEqual([]);
  });

  it("seats a skip called from the body as a Skip, not an error", (context) => {
    ran.set("skipped", context.testCase);
    context.skip();
  });

  it("leaves the skip signal off failures while the body unwinds", () => {
    const testCase = ran.get("skipped")!;
    expect(testCase.isError()).toBe(false);
    expect(testCase.isSkipped()).toBe(true);
  });
});

const order: string[] = [];
class AppExecutor extends Executor {}
class ExecutorTestCase extends TestCase {
  override async beforeSetup(): Promise<void> {
    order.push(`before_setup active=${AppExecutor.active()}`);
    await super.beforeSetup();
  }
}
include(ExecutorTestCase, ExecutorTestHelper);
registerSpecType((desc: string) => desc === "an executor-wrapped spec", ExecutorTestCase);

describe("an executor-wrapped spec", () => {
  let previousTrails: typeof TopLevel.Trails;

  beforeAll(() => {
    previousTrails = TopLevel.Trails;
    TopLevel.Trails = {
      ...previousTrails,
      application: { ...previousTrails?.application, executor: AppExecutor },
    } as typeof TopLevel.Trails;
  });

  afterAll(() => {
    TopLevel.Trails = previousTrails;
  });

  beforeEach(() => {
    order.push(`beforeEach active=${AppExecutor.active()}`);
  });

  it("runs before_setup first, both inside the executor", () => {
    expect(order).toEqual(["before_setup active=true", "beforeEach active=true"]);
    expect(AppExecutor.active()).toBe(true);
  });
});

describe("autorun locates the test method (tests_without_assertions.rb:13)", () => {
  let warn: MockInstance<typeof console.warn>;

  beforeAll(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterAll(() => {
    warn.mockRestore();
  });

  it("makes no assertions", () => {});

  it("prints the test's own line in the missing-assertions warning", (context) => {
    const subject = context.task.suite!.tasks.find((t) => t.name === "makes no assertions")!;
    const err = warn.mock.calls.map((c) => String(c[0])).join("\n");
    const line = err.match(/`test_makes_no_assertions` .+autorun\.trails\.test\.ts:(\d+)/)?.[1];
    expect(Number(line)).toBe(subject.location!.line);
  });
});

const fileLevelRaised = new TypeError("file-level boom");
const fileLevelRan = new Map<string, TestCase>();

beforeEach((context) => {
  if (context.task.name === "never runs its body after a file-level hook raises") {
    throw fileLevelRaised;
  }
});

afterEach((context) => {
  fileLevelRan.set(context.task.name, context.testCase);
});

it.fails("never runs its body after a file-level hook raises", () => {});

it("seats a file-level beforeEach raise as the raised object", () => {
  const testCase = fileLevelRan.get("never runs its body after a file-level hook raises")!;
  expect(testCase.failures.length).toBe(1);
  expect((testCase.failures[0] as UnexpectedError).error).toBe(fileLevelRaised);
});

describe("when a beforeEach hook raises a primitive", () => {
  const ranPrimitive = new Map<string, TestCase>();

  beforeEach((context) => {
    if (context.task.name === "never runs its body after a primitive raise") throw "boom";
  });

  afterEach((context) => {
    ranPrimitive.set(context.task.name, context.testCase);
  });

  it.fails("never runs its body after a primitive raise", () => {});

  it("seats the thrown primitive itself", () => {
    const testCase = ranPrimitive.get("never runs its body after a primitive raise")!;
    expect((testCase.failures[0] as UnexpectedError).error).toBe("boom");
  });
});
