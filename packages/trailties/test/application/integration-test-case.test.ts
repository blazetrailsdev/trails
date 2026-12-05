import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { include } from "@blazetrails/ruby-compat/include";
import { EnvHelpers } from "../support/env-helpers.js";
import type { Generation } from "../support/isolation/abstract-unit.js";
import "../support/isolation/abstract-unit.js";

class IntegrationTestCaseTest extends TestCase {}
include(IntegrationTestCaseTest, Isolation);
include(IntegrationTestCaseTest, EnvHelpers);
registerSpecType(/^IntegrationTestCaseTest$/, IntegrationTestCaseTest);

describe("IntegrationTestCaseTest", { timeout: 600_000 }, () => {
  let t: Generation;

  beforeEach(async () => {
    t = new IntegrationTestCaseTest("test") as unknown as Generation;
    await t.buildApp();
  });

  afterEach(async () => {
    await t.teardownApp();
  });

  it("resets Action Mailer test deliveries", async () => {
    await t.trails("generate", "mailer", "BaseMailer", "welcome");

    await t.appFile(
      "test/integration/mailer-integration.test.ts",
      `import "../test-helper.js";
import { describe, it, expect } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { ActionMailer, type MessageDelivery } from "@blazetrails/actionmailer";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { BaseMailer } from "../../app/mailers/base-mailer.js";

export class MailerIntegrationTest extends IntegrationTest {
  declare "@old_delivery_method": unknown;

  static {
    constSet(TopLevel, "MailerIntegrationTest", this);
    this.setup(function (this: MailerIntegrationTest) {
      this["@old_delivery_method"] = ActionMailer.Base.deliveryMethod;
      ActionMailer.Base.deliveryMethod = "test";
    });

    this.teardown(function (this: MailerIntegrationTest) {
      ActionMailer.Base.deliveryMethod = this["@old_delivery_method"];
    });
  }
}

describe("MailerIntegrationTest", () => {
  for (let i = 0; i < 2; i++) {
    it(\`test_resets_deliveries_\${i}\`, async () => {
      await (BaseMailer as unknown as Record<string, () => MessageDelivery>).welcome().deliverNow();
      expect(ActionMailer.Base.deliveries.length).toBe(1);
    });
  }
});
`,
    );

    await t.withTrailsEnv("test", () => t.trails("db:migrate"));
    const output = await t.trails("test");
    expect(output).toMatch(/0 failures, 0 errors/);
  });
});

class IntegrationTestDefaultApp extends TestCase {}
include(IntegrationTestDefaultApp, Isolation);
include(IntegrationTestDefaultApp, EnvHelpers);
registerSpecType(/^IntegrationTestDefaultApp$/, IntegrationTestDefaultApp);

describe("IntegrationTestDefaultApp", { timeout: 600_000 }, () => {
  let t: Generation;

  beforeEach(async () => {
    t = new IntegrationTestDefaultApp("test") as unknown as Generation;
    await t.buildApp();
  });

  afterEach(async () => {
    await t.teardownApp();
  });

  it("app method of integration tests returns test_app by default", async () => {
    await t.appFile(
      "test/integration/default-app.test.ts",
      `import "../test-helper.js";
import { describe, it, expect } from "vitest";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { ActionDispatch } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class DefaultAppIntegrationTest extends IntegrationTest {
  static {
    constSet(TopLevel, "DefaultAppIntegrationTest", this);
  }
}

describe("DefaultAppIntegrationTest", () => {
  it<{ testCase: DefaultAppIntegrationTest }>("test_app_returns_action_dispatch_test_app_by_default", ({ testCase: t }) => {
    expect(t.app).toBe(ActionDispatch.testApp);
  });
});
`,
    );

    await t.withTrailsEnv("test", () => t.trails("db:migrate"));
    const output = await t.trails("test");
    expect(output).toMatch(/0 failures, 0 errors/);
  });
});
