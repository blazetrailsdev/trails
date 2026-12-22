import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { I18n, isPresent } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { ControllerHelpers } from "@blazetrails/devise/test/controller-helpers";
import { UnlocksController } from "@blazetrails/devise/app/controllers/devise/unlocks-controller";
import { UnlocksController as SecurityQuestionUnlocksController } from "../dummy/app/controllers/security-question/unlocks-controller.js";
import { SecurityQuestionUser } from "../dummy/app/models/security-question-user.js";
import { User } from "../dummy/app/models/user.js";
import { useDatabaseCleaner } from "../orm/active-record.js";
import { teardown, type DeviseControllerHelpers } from "../support/helpers.js";

type RouteHelpers = Record<`${string}Path`, () => string>;

describe("TestWithSecurityQuestion", () => {
  useDatabaseCleaner();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TestWithSecurityQuestion extends DeviseControllerHelpers {}
  class TestWithSecurityQuestion extends ControllerTestCase {
    static {
      this.tests(SecurityQuestionUnlocksController);
      include(this, ControllerHelpers);
    }
  }

  let tc: TestWithSecurityQuestion;
  let user: SecurityQuestionUser;

  beforeEach(async ({ task }) => {
    tc = new TestWithSecurityQuestion(task.name);
    await tc.beforeSetup();
    user = await SecurityQuestionUser.createBang({
      username: "hello",
      email: "hello@microsoft.com",
      password: "A1234567z!",
      security_question_answer: "Right Answer",
    });
    await user.lockAccessBang();
    expect(isPresent(user.locked_at)).toBeTruthy();
    tc.request.env["devise.mapping"] = Devise.mappings.security_question_user;
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("When security question is enabled, it is inserted correctly", async () => {
    await tc.post("create", {
      params: {
        security_question_answer: "wrong answer",
        security_question_user: { email: user.email },
      },
    });
    expect((await tc.flash()).get("alert")).toEqual(I18n.t("devise.invalid_security_question"));
    tc.assertRedirectedTo((tc as unknown as RouteHelpers).newSecurityQuestionUserUnlockPath());
  });

  it("When security_question is valid, it runs as normal", async () => {
    await tc.post("create", {
      params: {
        security_question_answer: user.security_question_answer,
        security_question_user: { email: user.email },
      },
    });

    expect((await tc.flash()).get("notice")).toEqual(I18n.t("devise.unlocks.send_instructions"));
    tc.assertRedirectedTo((tc as unknown as RouteHelpers).newSecurityQuestionUserSessionPath());
  });
});

describe("TestWithoutSecurityQuestion", () => {
  useDatabaseCleaner();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TestWithoutSecurityQuestion extends DeviseControllerHelpers {}
  class TestWithoutSecurityQuestion extends ControllerTestCase {
    static {
      this.tests(UnlocksController);
      include(this, ControllerHelpers);
    }
  }

  let tc: TestWithoutSecurityQuestion;
  let user: User;

  beforeEach(async ({ task }) => {
    tc = new TestWithoutSecurityQuestion(task.name);
    await tc.beforeSetup();
    user = await User.create({
      username: "hello",
      email: "hello@path.travel",
      password: "1234",
      security_question_answer: "Right Answer",
    });
    await user.lockAccessBang();
    tc.request.env["devise.mapping"] = Devise.mappings.user;
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("When security question is not enabled it is not inserted", async () => {
    await tc.post("create", { params: { user: { email: user.email } } });

    expect((await tc.flash()).get("notice")).toEqual(I18n.t("devise.unlocks.send_instructions"));
    tc.assertRedirectedTo((tc as unknown as RouteHelpers).newUserSessionPath());
  });
});
