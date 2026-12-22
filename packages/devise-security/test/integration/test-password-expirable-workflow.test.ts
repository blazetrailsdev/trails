import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { months, zone, type TimeZone } from "@blazetrails/activesupport";
import { User } from "../dummy/app/models/user.js";
import { useDatabaseCleaner } from "../orm/active-record.js";
import { teardown } from "../support/helpers.js";
import { IntegrationHelpers } from "../support/integration-helpers.js";

describe("TestPasswordExpirableWorkflow", () => {
  useDatabaseCleaner();

  interface TestPasswordExpirableWorkflow extends IntegrationHelpers {
    rootPath(): string;
    widgetsPath(): string;
    newUserSessionPath(): string;
    userPasswordExpiredPath(): string;
    userParanoidVerificationCodePath(): string;
  }
  class TestPasswordExpirableWorkflow extends IntegrationTest {
    static {
      include(this, IntegrationHelpers);
    }
  }

  let t: TestPasswordExpirableWorkflow;
  let user: User;

  beforeEach(async ({ task }) => {
    t = new TestPasswordExpirableWorkflow(task.name);
    await t.beforeSetup();
    user = await User.createBang({
      password: "passWord1",
      passwordConfirmation: "passWord1",
      email: "bob@microsoft.com",
      password_changed_at: months(4).ago(),
    });
    await user.confirm();

    expect(await user.isValid()).toBeTruthy();
    expect(user.isNeedChangePassword()).toBeTruthy();
  });

  afterEach(async () => {
    await teardown(t);
  });

  it("sign in and change expired password", async () => {
    await t.signIn(user);
    t.assertRedirectedTo(t.rootPath());
    await t.followRedirectBang();
    t.assertRedirectedTo(t.userPasswordExpiredPath());
    await t.put("/users/password-expired", {
      params: {
        user: {
          currentPassword: "passWord1",
          password: "Password12345!",
          passwordConfirmation: "Password12345!",
        },
      },
    });
    t.assertRedirectedTo(t.rootPath());
    await user.reload();
    expect(user.isNeedChangePassword()).toBeFalsy();
  });

  it("sign in and password is updated before redirect completes", async () => {
    await t.signIn(user);
    t.assertRedirectedTo(t.rootPath());

    await user.update({ password_changed_at: (zone() as TimeZone).now() });
    expect(user.isNeedChangePassword()).toBeFalsy();

    await t.followRedirectBang();
    t.assertResponse(":success");

    await t.get(t.rootPath());
    t.assertResponse(":success");
  });
});
