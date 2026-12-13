import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import { Process } from "@blazetrails/ruby-compat/process";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging, @typescript-eslint/no-empty-object-type
interface ActiveJobAdapterTest extends Generation {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class ActiveJobAdapterTest extends TestCase {}
include(ActiveJobAdapterTest, Isolation);
registerSpecType(/^ApplicationTests::ActiveJobAdapterTest$/, ActiveJobAdapterTest);

describe("ApplicationTests::ActiveJobAdapterTest", { timeout: 240_000 }, () => {
  let t: ActiveJobAdapterTest;
  let old: string | undefined;

  beforeEach(async () => {
    old = ENV["PARALLEL_WORKERS"];
    setEnv("PARALLEL_WORKERS", "0");

    t = new ActiveJobAdapterTest("test");
    await t.buildApp();
  });

  afterEach(async () => {
    setEnv("PARALLEL_WORKERS", old);

    await t.teardownApp();
  });

  it("config set via application.rb", async () => {
    await t.addToConfig('this.config.activeJob.queueAdapter = "inline";');
    await makeInlineTestFile();
    await assertSuccessfulTestRun("integration/config.test.ts");
  });

  it("config set via environment config", async () => {
    await t.addToConfig('this.config.activeJob.queueAdapter = "async";');
    await t.appFile(
      "config/environments/test.ts",
      `
        import { Trails } from "@blazetrails/trailties";
        Trails.application.configure(function () {
          this.config.activeJob.queueAdapter = "inline";
        });
`,
    );
    await makeInlineTestFile();
    await assertSuccessfulTestRun("integration/config.test.ts");
  });

  it("config is set for production, but test uses defaults", async () => {
    await t.appFile(
      "config/environments/production.ts",
      `
        import { Trails } from "@blazetrails/trailties";
        Trails.application.configure(function () {
          this.config.activeJob.queueAdapter = "sidekiq";
        });
`,
    );
    await makeTestTestFile();
    await assertSuccessfulTestRun("integration/config.test.ts");
  });

  const makeInlineTestFile = () =>
    makeConfigTestFile(
      "Inline",
      `
          await assertRaises(
            [ArgumentError],
            { message: "assert_enqueued_jobs requires the Active Job test adapter, you're using ActiveJob::QueueAdapters::InlineAdapter" },
            () => t.assertNoEnqueuedJobs(() => {}),
          );`,
    );

  const makeTestTestFile = () =>
    makeConfigTestFile(
      "Test",
      `
          await assertNothingRaised(() => t.assertNoEnqueuedJobs(() => {}));`,
    );

  async function makeConfigTestFile(adapter: "Inline" | "Test", jobs: string): Promise<void> {
    const emails = `
          await t.assertEmails(0, () => {});
          await t.assertEmails(0);`;
    const testCase = (name: string, parent: string, kind: string, body = "") => `
      class ${name} extends ${parent} {}
      constSet(TopLevel, "${name}", ${name});

      describe("${name}", () => {
        it("the ${adapter} Active Job adapter is used in ${kind} tests", async ({ testCase: t }) => {
          expect(ActiveJob.Base.queueAdapter).toBeInstanceOf(ActiveJob.QueueAdapters.${adapter}Adapter);
          expect(Trails.application.config.activeJob.queueAdapter).toBe("${adapter.toLowerCase()}");${body}
        });
      });
`;
    await t.appFile(
      "test/integration/config.test.ts",
      `
      import "../test-helper.ts";
      import { describe, expect, it } from "vitest";
      import { ActionMailer } from "@blazetrails/actionmailer";
      import { IntegrationTest, TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
      import { SystemTestCase } from "@blazetrails/actionpack/system-testing";
      import { TestCase as ViewTestCase } from "@blazetrails/actionview/test-case";
      import { ActiveJob } from "@blazetrails/activejob";
      import { TestCase } from "@blazetrails/activesupport/test-case";
      import { assertNothingRaised, assertRaises } from "@blazetrails/activesupport/testing/assertions";
      import { ArgumentError, constSet, TopLevel } from "@blazetrails/ruby-compat";
      import { Trails } from "@blazetrails/trailties";
${testCase("RailsConfigUnitTest", "TestCase", "unit")}
${testCase("RailsConfigIntegrationTest", "IntegrationTest", "integration", jobs)}
${testCase("RailsConfigJobTest", "ActiveJob.TestCase", "job", jobs)}
${testCase("RailsConfigMailerTest", "ActionMailer.TestCase", "mailer", emails)}
${testCase("RailsConfigHelperTest", "ViewTestCase", "helper")}
${testCase("RailsConfigControllerTest", "ControllerTestCase", "controller")}
${testCase("RailsConfigSystemTest", "SystemTestCase", "system")}
`,
    );
  }

  async function assertSuccessfulTestRun(name: string): Promise<string> {
    const result = await runTestFile(name);
    expect(Process.lastStatus!.exitstatus(), result).toBe(0);
    return result;
  }

  async function runTestFile(name: string): Promise<string> {
    return t.trails("test", `${await t.appPath()}/test/${name}`, { allowFailure: true });
  }
});
