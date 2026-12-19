import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { Process } from "@blazetrails/ruby-compat/process";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { TestCase } from "../../lib/test-case.js";
import { registerSpecType } from "../../lib/testing/autorun.js";
import { Isolation, SubprocessCrashed } from "../../lib/testing/isolation.js";
import { Assertion, Skip, UnexpectedError } from "../../lib/testing/assertions.js";

class IsolatedStateTest extends TestCase {}
include(IsolatedStateTest, Isolation);
registerSpecType(/^IsolatedStateTest$/, IsolatedStateTest);

const leaked: string[] = [];
const hooked: string[] = [];

describe("IsolatedStateTest", () => {
  beforeEach(() => {
    hooked.push("before");
  });
  afterEach(() => {
    hooked.push("after");
  });

  it("runs in a child process", { timeout: 120_000 }, () => {
    expect(env["ISOLATION_TEST"]).toBe("IsolatedStateTest");
    leaked.push("child");
  });

  it("does not leak child state", { timeout: 120_000 }, () => {
    expect(leaked).toEqual([]);
  });

  it("runs the hooks in the child", { timeout: 120_000 }, () => {
    expect(hooked).toEqual(["before"]);
  });
});

class NestedIsolatedStateTest extends TestCase {}
include(NestedIsolatedStateTest, Isolation);
constSet(TopLevel, "NestedIsolatedStateTest", NestedIsolatedStateTest);

describe("Outer", () => {
  describe("NestedIsolatedStateTest", () => {
    it("runs a nested describe's test in a child process", { timeout: 120_000 }, () => {
      expect(env["ISOLATION_TEST"]).toBe("NestedIsolatedStateTest");
    });
  });
});

describe("IsolationTest", () => {
  it("leaves an isolated test's hooks to the child", () => {
    expect(hooked).toEqual([]);
  });

  it("parent state is untouched by the child", () => {
    expect(leaked).toEqual([]);
  });

  it("does not fork on node", () => {
    expect((Isolation as unknown as { isForkingEnv(): boolean }).isForkingEnv()).toBe(false);
  });

  it("records a crashed subprocess as a failure", async () => {
    class Crashed extends TestCase {
      async runInIsolation() {
        return [new Process.Status({ pid: 1, status: 1, signal: null }), "boom"];
      }
    }
    const test = new Crashed("test_crash");
    const result = await Isolation.run.call(test as never);
    expect(result.failures[0]).toBeInstanceOf(UnexpectedError);
    expect((result.failures[0] as UnexpectedError).error).toBeInstanceOf(SubprocessCrashed);
  });

  it("reads each failure kind back from the child", async () => {
    class Finished extends TestCase {
      async runInIsolation() {
        const failures = [
          ["assertion", "failed", []],
          ["skip", "skipped", []],
          ["error", "raised", []],
        ];
        return [
          new Process.Status({ pid: 1, status: 0, signal: null }),
          Marshal.dump([3, failures]),
        ];
      }
    }
    const result = await Isolation.run.call(new Finished("test_done") as never);
    expect(result.assertions).toBe(3);
    expect(result.failures[0]).toBeInstanceOf(Assertion);
    expect(result.failures[1]).toBeInstanceOf(Skip);
    expect((result.failures[2] as UnexpectedError).error.message).toBe("raised");
  });
});
