import { Base } from "@blazetrails/activerecord";
import { buildViews } from "@blazetrails/trails-tsc";
import { env, setEnv } from "@blazetrails/ruby-compat";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { parallelize, shutdown } from "@blazetrails/trailties/test-unit/parallelize";
import type {} from "@blazetrails/vite-trails";
import type { TestProject } from "vitest/node";

export async function setup(project: TestProject): Promise<void> {
  await buildViews({
    cwd: decodeURIComponent(new URL("../../../packages/actiontext", import.meta.url).pathname),
  });
  if (env.TRAILS_ENV == null) setEnv("TRAILS_ENV", "test");
  await import("../config/environment.ts");
  const vite = TopLevel.ViteAssets?.instance();
  if (vite?.config().autoBuild && !(await vite.isDevServerRunning())) {
    const built = await vite.builder().build();
    if (!built) throw new Error("The Vite build of the test assets failed.");
  }
  await import("@blazetrails/trailties/testing/maintain-test-schema");

  // Run test files in parallel, a worker for each processor.
  await parallelize(project);
}

export async function teardown(): Promise<void> {
  await shutdown();
  await Base.connectionHandler.clearAllConnectionsBang("all");
}
