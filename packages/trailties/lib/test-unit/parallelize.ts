import {
  ParallelizeExecutor,
  type ParallelExecutor,
} from "@blazetrails/activesupport/testing/parallelize-executor";
import { Parallelization } from "@blazetrails/activesupport/testing/parallelization";
import "@blazetrails/activerecord/test-databases";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { TestParser } from "./test-parser.js";

const WITH: Record<string, string> = { forks: "processes", threads: "threads" };

let parallelExecutor: ParallelizeExecutor | undefined;

interface Project {
  config: { maxWorkers: number };
}

interface TestProject {
  vitest: {
    config: { fileParallelism?: boolean; maxWorkers: number; pool: string };
    projects: Project[];
    state: { getPaths(): string[] };
  };
}

/** @noRailsEquivalent PERMANENT */
export async function parallelize({ vitest }: TestProject): Promise<void> {
  if (parallelExecutor !== undefined) return;
  const { config, projects, state } = vitest;
  const { fileParallelism } = config;
  const { providedOptions } = config as typeof config & {
    providedOptions: { maxWorkers: boolean };
  };
  if (fileParallelism === false && env.PARALLEL_WORKERS == null) return;

  const maxWorkers = providedOptions.maxWorkers ? config.maxWorkers : navigator.hardwareConcurrency;
  const workers =
    env.PARALLEL_WORKERS != null ? Number.parseInt(env.PARALLEL_WORKERS) || 0 : maxWorkers;
  const parallelizeWith = WITH[config.pool] ?? config.pool;

  const executor = (size: number): ParallelExecutor => ({
    size,
    async start() {
      await import("../testing/maintain-test-schema.js");
      if (parallelizeWith === "processes") await new Parallelization(size).beforeFork();
      for (const project of projects) project.config.maxWorkers = size;
      setEnv("TRAILS_TEST_PARALLELIZE_WITH", parallelizeWith);
    },
    shutdown() {
      setEnv("TRAILS_TEST_PARALLELIZE_WITH", undefined);
    },
  });

  await TestParser.requireParser();
  for (const project of projects) project.config.maxWorkers = 1;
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
export async function shutdown(): Promise<void> {
  await parallelExecutor?.shutdown();
  parallelExecutor = undefined;
}
