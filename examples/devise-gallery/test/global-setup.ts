import { Base } from "@blazetrails/activerecord";
import { buildViews } from "@blazetrails/trails-tsc";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { parallelize, shutdown } from "@blazetrails/trailties/test-unit/parallelize";
import type { TestProject } from "vitest/node";

export async function setup(project: TestProject): Promise<void> {
  if (env.TRAILS_ENV == null) setEnv("TRAILS_ENV", "test");
  await import("../config/environment.ts");
  await buildViews();
  await import("@blazetrails/trailties/testing/maintain-test-schema");

  // Run test files in parallel, a worker for each processor.
  await parallelize(project);
}

export async function teardown(): Promise<void> {
  await shutdown();
  await Base.connectionHandler.clearAllConnectionsBang("all");
}
