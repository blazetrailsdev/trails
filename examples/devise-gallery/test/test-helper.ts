import { setLoadImporter } from "@blazetrails/ruby-compat/load";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";

if (env.TRAILS_ENV == null) setEnv("TRAILS_ENV", "test");
setLoadImporter((url) => import(url));
await import("../config/environment.ts");
await import("@blazetrails/trailties/test-help");

const { ActionMailer } = await import("@blazetrails/actionmailer");
const { TestCase } = await import("@blazetrails/activesupport/test-case");
const { Trails } = await import("@blazetrails/trailties");

/** Each parallel worker keeps its messages in its own directory. */
TestCase.parallelizeSetup((worker) => {
  ActionMailer.Base.letterOpenerSettings = {
    location: Trails.root()!.join("tmp", "letter-opener-test", String(worker)),
  };
});

const { IntegrationTest } = await import("@blazetrails/actionpack/testing");

/** Integration tests run against the booted application. */
export class ApplicationIntegrationTest extends IntegrationTest {}
