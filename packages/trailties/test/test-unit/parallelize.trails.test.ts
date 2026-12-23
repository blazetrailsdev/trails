import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TestProject } from "vitest/node";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { setup } from "../../lib/test-unit/parallelize.js";

const sizes = vi.hoisted((): number[] => []);

vi.mock("@blazetrails/activesupport/testing/parallelize-executor", () => ({
  ParallelizeExecutor: class {
    constructor({ size }: { size: number }) {
      sizes.push(size);
    }
    async start(): Promise<void> {}
  },
}));

describe("parallelize", () => {
  const original = env.PARALLEL_WORKERS;

  beforeEach(() => {
    sizes.length = 0;
    setEnv("PARALLEL_WORKERS", undefined);
  });
  afterEach(() => setEnv("PARALLEL_WORKERS", original));

  const run = (config: object, isProvided: boolean) =>
    setup({
      vitest: {
        config: { pool: "forks", ...config, providedOptions: { maxWorkers: isProvided } },
        projects: [],
        state: { getPaths: () => [] },
      },
    } as unknown as TestProject);

  it("uses every processor unless the application sets maxWorkers", async () => {
    await run({ maxWorkers: 1 }, false);
    await run({ maxWorkers: 3 }, true);
    expect(sizes).toEqual([navigator.hardwareConcurrency, 3]);
  });

  it("starts no executor without fileParallelism unless PARALLEL_WORKERS is set", async () => {
    await run({ maxWorkers: 1, fileParallelism: false }, false);
    expect(sizes).toEqual([]);
    setEnv("PARALLEL_WORKERS", "4");
    await run({ maxWorkers: 1, fileParallelism: false }, false);
    expect(sizes).toEqual([4]);
  });
});
