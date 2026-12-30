import { ActionMailer } from "@blazetrails/actionmailer/namespaces";
import { includedModules } from "@blazetrails/ruby-compat/include";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterAll, describe, expect, it } from "vitest";
import { Trails } from "../../lib/trails.js";

const previousEnv = env.TRAILS_ENV;

describe("action_mailer.base with IntegrationTest loaded after boot and no test_help", () => {
  afterAll(() => {
    setEnv("TRAILS_ENV", previousEnv);
    Trails.application = null;
    Trails.appClass = null;
  });

  it("includes the mailer test modules", async () => {
    setEnv("TRAILS_ENV", "test");
    await import("../fixtures/boot-app/config/environment.js");
    expect(Trails.application?.isInitialized()).toBe(true);

    const { IntegrationTest } = await import("@blazetrails/actionpack/testing");
    const { ClearTestDeliveries } =
      await import("@blazetrails/actionmailer/test-case/clear-test-deliveries");
    const modules = includedModules(IntegrationTest);
    expect(modules).toContain(ActionMailer.TestHelper);
    expect(modules).toContain(ClearTestDeliveries);
  });
});
