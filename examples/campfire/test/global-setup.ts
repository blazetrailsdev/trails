import { Base } from "@blazetrails/activerecord";
import { buildViews } from "@blazetrails/trails-tsc";
import { env, setEnv } from "@blazetrails/ruby-compat";

export async function setup(): Promise<void> {
  await buildViews({
    cwd: decodeURIComponent(new URL("../../../packages/actiontext", import.meta.url).pathname),
  });
  if (env.TRAILS_ENV == null) setEnv("TRAILS_ENV", "test");
  await import("../config/environment.ts");
  await import("@blazetrails/trailties/testing/maintain-test-schema");
}

export async function teardown(): Promise<void> {
  await Base.connectionHandler.clearAllConnectionsBang("all");
}
