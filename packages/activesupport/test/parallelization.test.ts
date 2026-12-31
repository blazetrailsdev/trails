import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "../lib/test-case.js";
import { Parallelization } from "../lib/testing/parallelization.js";

describe("ParallelizationTest", () => {
  let originalWorkerId: number | null;

  beforeEach(() => {
    originalWorkerId = TestCase.parallelWorkerId;
  });

  afterEach(() => {
    TestCase.parallelWorkerId = originalWorkerId;
  });

  it("parallel_worker_id is accessible as an attribute and method", () => {
    TestCase.parallelWorkerId = null;
    expect(TestCase.parallelWorkerId).toBeNull();
    expect(new TestCase("test").parallelWorkerId).toBeNull();
  });

  it("parallel_worker_id is set and accessible from class and instance", () => {
    TestCase.parallelWorkerId = 3;

    expect(TestCase.parallelWorkerId).toEqual(3);
    expect(new TestCase("test").parallelWorkerId).toEqual(3);
  });

  it("parallel_worker_id persists across test subclasses", () => {
    TestCase.parallelWorkerId = 5;

    const subclass = class extends TestCase {};
    expect(subclass.parallelWorkerId).toEqual(5);

    const instance = new subclass("test");
    expect(instance.parallelWorkerId).toEqual(5);
  });

  // PERMANENT-SKIP: `Parallelization` forks its workers and the test kills one by pid; Node's `child_process.fork` starts a fresh process rather than copying the parent (docs/porting/runtime-facts.md, "Runtime facts Node does not expose", the `fork` bullet).
  it.skip("shutdown handles dead workers gracefully");

  // PERMANENT-SKIP: `Parallelization` forks no worker, so it starts no DRb service (docs/porting/runtime-facts.md, "Runtime facts Node does not expose", the `fork` bullet).
  it.skip("shutdown stops the DRb service started in initialize");

  it("shutdown calls run_cleanup_hooks", async () => {
    let called = false;
    Parallelization.runCleanupHook(() => {
      called = true;
    });

    try {
      const parallelization = new Parallelization(1);
      await parallelization.shutdown();

      expect(called).toBeTruthy();
    } finally {
      Parallelization.runCleanupHooks.pop();
    }
  });
});
