import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "../../lib/test-case.js";
import { Parallelization } from "../../lib/testing/parallelization.js";

describe("TestCase's parallelize hooks", () => {
  const lists = [
    Parallelization.beforeForkHooks,
    Parallelization.afterForkHooks,
    Parallelization.runCleanupHooks,
  ];
  let registered: ((number: number) => unknown)[][];

  beforeEach(() => {
    registered = lists.map((hooks) => hooks.splice(0));
  });

  afterEach(() => {
    lists.forEach((hooks, i) => hooks.splice(0, hooks.length, ...registered[i]));
  });

  it("register on Parallelization (test_case.rb:138,155,172)", () => {
    const [before, setup, teardown] = [() => {}, () => {}, () => {}];
    TestCase.parallelizeBeforeFork(before);
    TestCase.parallelizeSetup(setup);
    TestCase.parallelizeTeardown(teardown);
    expect(lists).toEqual([[before], [setup], [teardown]]);
  });

  it("run before the workers start, one at a time (parallelization.rb:47-49)", async () => {
    const ran: string[] = [];
    TestCase.parallelizeBeforeFork(async () => {
      await Promise.resolve();
      ran.push("first");
    });
    TestCase.parallelizeBeforeFork(() => ran.push("second"));
    await new Parallelization(2).beforeFork();
    expect(ran).toEqual(["first", "second"]);
  });
});
