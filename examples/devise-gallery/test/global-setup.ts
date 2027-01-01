import { Base } from "@blazetrails/activerecord";
import { buildViews } from "@blazetrails/trails-tsc";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { parallelize, shutdown } from "@blazetrails/trailties/test-unit/parallelize";
import type {} from "@blazetrails/vite-trails";
import type { TestProject } from "vitest/node";

export async function setup(project: TestProject): Promise<void> {
  if (env.TRAILS_ENV == null) setEnv("TRAILS_ENV", "test");
  await import("../config/environment.ts");
  await buildViews();
  const vite = TopLevel.ViteAssets?.instance();
  if (vite?.config().autoBuild && !(await vite.isDevServerRunning())) {
    if (!(await vite.builder().build()))
      throw new Error("The Vite build of the test assets failed.");
  }
  await import("@blazetrails/trailties/testing/maintain-test-schema");

  // Run test files in parallel, a worker for each processor.
  await parallelize(project);
}

export async function teardown(): Promise<void> {
  await shutdown();
  await Base.connectionHandler.clearAllConnectionsBang("all");
}
