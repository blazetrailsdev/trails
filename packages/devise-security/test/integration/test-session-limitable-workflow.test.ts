import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
import { IntegrationTest } from "@blazetrails/actionpack/testing";
import { I18n } from "@blazetrails/activesupport";
import { User } from "../dummy/app/models/user.js";
import { useDatabaseCleaner } from "../orm/active-record.js";
import { teardown } from "../support/helpers.js";
import { IntegrationHelpers } from "../support/integration-helpers.js";

describe("TestSessionLimitableWorkflow", () => {
  useDatabaseCleaner();

  interface TestSessionLimitableWorkflow extends IntegrationHelpers {
    rootPath(): string;
    widgetsPath(): string;
    newUserSessionPath(): string;
    userPasswordExpiredPath(): string;
    userParanoidVerificationCodePath(): string;
  }
  class TestSessionLimitableWorkflow extends IntegrationTest {
    static {
      include(this, IntegrationHelpers);
    }
  }

  let t: TestSessionLimitableWorkflow;
  let user: User;

  beforeEach(async ({ task }) => {
    t = new TestSessionLimitableWorkflow(task.name);
    await t.beforeSetup();
    user = await User.createBang({
      password: "passWord1",
      passwordConfirmation: "passWord1",
      email: "bob@microsoft.com",
    });
    await user.confirm();
  });

  afterEach(async () => {
    await teardown(t);
  });

  it("failed login", async () => {
    expect(user.unique_session_id).toBeNil();

    const session = t.openSession();
    await t.failedSignIn(user, session);
    session.assertResponse(":success");
    expect((await session.flash()).get("alert")).toEqual(
      I18n.t("devise.failure.invalid", { authentication_keys: "email" }),
    );
    expect((await user.reload()).unique_session_id).toBeNil();
  });

  it("successful login", async () => {
    expect(user.unique_session_id).toBeNil();

    const session = t.openSession();
    await t.signIn(user, session);
    session.assertRedirectedTo("/");
    await session.get(t.widgetsPath());
    session.assertResponse(":success");
    expect(session.response.body).toEqual("success");
    expect((await user.reload()).unique_session_id).not.toBeNil();
  });

  it("session is logged out when another session is created", async () => {
    const firstSession = t.openSession();
    const secondSession = t.openSession();

    await t.signIn(user, firstSession);
    firstSession.assertRedirectedTo("/");
    await firstSession.get(t.widgetsPath());
    firstSession.assertResponse(":success");
    expect(firstSession.response.body).toEqual("success");
    const uniqueSessionId = (await user.reload()).unique_session_id;
    expect(uniqueSessionId).not.toBeNil();

    await t.signIn(user, secondSession);
    secondSession.assertRedirectedTo("/");
    await secondSession.get(t.widgetsPath());
    secondSession.assertResponse(":success");
    expect(secondSession.response.body).toEqual("success");
    expect((await user.reload()).unique_session_id).not.toEqual(uniqueSessionId);

    await firstSession.get(t.widgetsPath());
    firstSession.assertRedirectedTo(t.newUserSessionPath());
    expect((await firstSession.flash()).get("alert")).toEqual(
      I18n.t("devise.failure.session_limited"),
    );
  });
});
