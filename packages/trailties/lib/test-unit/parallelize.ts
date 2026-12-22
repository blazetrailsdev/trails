import {
  ParallelizeExecutor,
  type ParallelExecutor,
} from "@blazetrails/activesupport/testing/parallelize-executor";
import { TestDatabases } from "@blazetrails/activerecord/test-databases";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import type { TestProject } from "vitest/node";
import { TestParser } from "./test-parser.js";

const WITH: Record<string, string> = { forks: "processes", threads: "threads" };

let parallelExecutor: ParallelizeExecutor | undefined;

/** @noRailsEquivalent PERMANENT */
export async function setup({ vitest }: TestProject): Promise<void> {
  const { config, state } = vitest;
  if (!config.fileParallelism && env.PARALLEL_WORKERS == null) return;

  const workers =
    env.PARALLEL_WORKERS != null
      ? Number.parseInt(env.PARALLEL_WORKERS) || 0
      : Number(config.maxWorkers ?? navigator.hardwareConcurrency);
  const parallelizeWith = WITH[config.pool] ?? config.pool;

  const executor = (size: number): ParallelExecutor => ({
    size,
    async start() {
      await import("../testing/maintain-test-schema.js");
      if (parallelizeWith === "processes") await TestDatabases.beforeFork(size);
      config.fileParallelism = true;
      config.maxWorkers = size;
      setEnv("TRAILS_TEST_PARALLELIZE_WITH", parallelizeWith);
    },
    shutdown() {
      setEnv("TRAILS_TEST_PARALLELIZE_WITH", undefined);
    },
  });

  await TestParser.requireParser();
  config.fileParallelism = false;
  parallelExecutor = new ParallelizeExecutor({
    size: workers,
    with: parallelizeWith,
    executor,
    runnables: () =>
      state.getPaths().map((path) => ({ runnableMethods: () => TestParser.calls(path) })),
  });
  await parallelExecutor.start();
}

/** @noRailsEquivalent PERMANENT */
export async function teardown(): Promise<void> {
  await parallelExecutor?.shutdown();
}
