import { setLoadImporter } from "@blazetrails/ruby-compat/load";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";

if (env.TRAILS_ENV == null) setEnv("TRAILS_ENV", "test");
setLoadImporter((url) => import(url));
await import("../config/environment.ts");
await import("@blazetrails/trailties/test-help");

const { Base } = await import("@blazetrails/activerecord");
for (const pool of Base.connectionHandler.connectionPoolList("all")) {
  await pool.schemaReflection.loadAllBang(pool);
}

const { IntegrationTest } = await import("@blazetrails/actionpack/testing");

/** Integration tests run against the booted application. */
export class ApplicationIntegrationTest extends IntegrationTest {}
