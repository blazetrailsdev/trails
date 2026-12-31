import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { ActionMailer } from "@blazetrails/actionmailer/namespaces";
import type { FixtureSetAccessor } from "@blazetrails/activerecord/test-fixtures";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { include, includedModules, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { afterAll, describe, expect, it } from "vitest";
import { Trails } from "../../lib/trails.js";

const previousEnv = env.TRAILS_ENV;
const previousUrl = env.DATABASE_URL;
setEnv("DATABASE_URL", `sqlite3:${Dir.mktmpdir("boot-app-")}/test.sqlite3`);

const EngineTestHelper = {
  beforeSetup(this: object): unknown {
    return rbCallSuper(this, EngineTestHelper.beforeSetup);
  },
};
include(TestCase, EngineTestHelper);
await import("../fixtures/boot-app/test/test-helper.js");

describe("action_mailer.base with IntegrationTest loaded before boot", () => {
  afterAll(() => {
    setEnv("TRAILS_ENV", previousEnv);
    setEnv("DATABASE_URL", previousUrl);
    Trails.application = null;
    Trails.appClass = null;
  });

  it("includes the mailer test modules without evaluating ActionMailer::TestCase", async () => {
    expect(ActionMailer.TestCase).toBeUndefined();
    const { TestCase: MailerTestCase } = await import("@blazetrails/actionmailer/test-case");
    const modules = includedModules(IntegrationTest);
    expect(modules).toContain(ActionMailer.TestHelper);
    expect(modules).toContain(MailerTestCase.ClearTestDeliveries);
  });

  it("loads the app's fixtures in an ActionMailer::TestCase subclass", async () => {
    const { TestCase: MailerTestCase } = await import("@blazetrails/actionmailer/test-case");
    class FixtureTest extends MailerTestCase {
      test(): void {}
    }
    const testCase = new FixtureTest("test") as unknown as {
      posts: FixtureSetAccessor<{ title: string }>;
      beforeSetup(): Promise<void>;
      afterTeardown(): Promise<void>;
    };
    await testCase.beforeSetup();
    try {
      expect((await testCase.posts("welcome")).title).toBe("Welcome to Trails");
    } finally {
      await testCase.afterTeardown();
    }
  });
});
