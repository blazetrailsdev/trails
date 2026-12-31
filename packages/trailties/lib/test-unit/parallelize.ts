import {
  ParallelizeExecutor,
  type ParallelExecutor,
} from "@blazetrails/activesupport/testing/parallelize-executor";
import { Parallelization } from "@blazetrails/activesupport/testing/parallelization";
import { ActiveSupport } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/activerecord";
import { TestDatabases } from "@blazetrails/activerecord/test-databases";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "../trails.js";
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

async function createDatabases(workerCount: number): Promise<void> {
  if (!ActiveSupport.parallelizeTestDatabases) return;
  const envName = Trails.env.toString();
  const dbConfigs = Base.configurations().configsFor({ envName, includeHidden: true });
  const databases = dbConfigs.map((dbConfig) => dbConfig.database);
  for (let i = 0; i < workerCount; i++) {
    await TestDatabases.createAndLoadSchema(i, { envName });
    dbConfigs.forEach((dbConfig, index) => {
      dbConfig._database = databases[index]!;
    });
  }
  await Base.establishConnection();
  await Base.connectionHandler.clearAllConnectionsBang();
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

  const executor = (size: number): ParallelExecutor => {
    const parallelization = new Parallelization(size);
    return {
      size,
      async start() {
        await import("../testing/maintain-test-schema.js");
        if (parallelizeWith === "processes") {
          await parallelization.beforeFork();
          await createDatabases(size);
        }
        for (const project of projects) project.config.maxWorkers = size;
        setEnv("TRAILS_TEST_PARALLELIZE_WITH", parallelizeWith);
      },
      async shutdown() {
        setEnv("TRAILS_TEST_PARALLELIZE_WITH", undefined);
        if (parallelizeWith === "processes") await parallelization.shutdown();
      },
    };
  };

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
