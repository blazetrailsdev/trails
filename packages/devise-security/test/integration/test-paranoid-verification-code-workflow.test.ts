import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { User } from "../dummy/app/models/user.js";
import { useDatabaseCleaner } from "../orm/active-record.js";
import { teardown } from "../support/helpers.js";
import { IntegrationHelpers } from "../support/integration-helpers.js";

describe("TestParanoidVerificationCodeWorkflow", () => {
  useDatabaseCleaner();

  interface TestParanoidVerificationCodeWorkflow extends IntegrationHelpers {
    rootPath(): string;
    widgetsPath(): string;
    newUserSessionPath(): string;
    userPasswordExpiredPath(): string;
    userParanoidVerificationCodePath(): string;
  }
  class TestParanoidVerificationCodeWorkflow extends IntegrationTest {
    static {
      include(this, IntegrationHelpers);
    }
  }

  let t: TestParanoidVerificationCodeWorkflow;
  let user: User;

  beforeEach(async ({ task }) => {
    t = new TestParanoidVerificationCodeWorkflow(task.name);
    await t.beforeSetup();
    user = await User.createBang({
      password: "passWord1",
      passwordConfirmation: "passWord1",
      email: "bob@microsoft.com",
      paranoid_verification_code: "cookies",
    });
    await user.confirm();

    expect(await user.isValid()).toBeTruthy();
    expect(user.isNeedParanoidVerification()).toBeTruthy();
  });

  afterEach(async () => {
    await teardown(t);
  });

  it("sign in and check paranoid verification code", async () => {
    await t.signIn(user);
    t.assertRedirectedTo(t.rootPath());
    await t.followRedirectBang();
    t.assertRedirectedTo(t.userParanoidVerificationCodePath());
    await t.patch("/users/verification-code", {
      params: { user: { paranoid_verification_code: "cookies" } },
    });
    t.assertRedirectedTo(t.rootPath());
    await user.reload();
    expect(user.isNeedParanoidVerification()).toBeFalsy();
  });

  it("sign in and paranoid verification code is checked before redirect completes", async () => {
    await t.signIn(user);
    t.assertRedirectedTo(t.rootPath());

    await user.update({ paranoid_verification_code: null });
    expect(user.isNeedParanoidVerification()).toBeFalsy();

    await t.followRedirectBang();
    t.assertResponse(":success");

    await t.get(t.rootPath());
    t.assertResponse(":success");
  });
});
