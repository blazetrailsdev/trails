import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { Devise } from "@blazetrails/devise";
import { ControllerHelpers } from "@blazetrails/devise/test/controller-helpers";
import { SessionsController } from "@blazetrails/devise/app/controllers/devise/sessions-controller";
import { SessionsController as CaptchaSessionsController } from "../dummy/app/controllers/captcha/sessions-controller.js";
import { useDatabaseCleaner } from "../orm/active-record.js";
import { teardown, type DeviseControllerHelpers } from "../support/helpers.js";

type RouteHelpers = Record<`${string}Path`, () => string>;

describe("TestWithCaptcha", () => {
  useDatabaseCleaner();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TestWithCaptcha extends DeviseControllerHelpers {}
  class TestWithCaptcha extends ControllerTestCase {
    static {
      this.tests(CaptchaSessionsController);
      include(this, ControllerHelpers);
    }
  }

  let tc: TestWithCaptcha;

  beforeEach(async ({ task }) => {
    tc = new TestWithCaptcha(task.name);
    await tc.beforeSetup();
    tc.request.env["devise.mapping"] = Devise.mappings.captcha_user;
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("When captcha is enabled, it is inserted correctly", async () => {
    await tc.post("create", {
      params: {
        captcha_user: {
          email: "wrong@email.com",
          password: "wrongpassword",
        },
      },
    });

    expect((await tc.flash()).get("alert")).toEqual("The captcha input was invalid.");
    tc.assertRedirectedTo((tc as unknown as RouteHelpers).newCaptchaUserSessionPath());
  });

  it("When captcha is valid, it runs as normal", async () => {
    Object.assign(tc.controller, { verifyRecaptcha: () => true });

    await tc.post("create", {
      params: {
        captcha: "ABCDE",
        captcha_user: {
          email: "wrong@email.com",
          password: "wrongpassword",
        },
      },
    });

    expect((await tc.flash()).get("alert")).toEqual("Invalid email or password.");
  });
});

describe("TestWithoutCaptcha", () => {
  useDatabaseCleaner();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface TestWithoutCaptcha extends DeviseControllerHelpers {}
  class TestWithoutCaptcha extends ControllerTestCase {
    static {
      this.tests(SessionsController);
      include(this, ControllerHelpers);
    }
  }

  let tc: TestWithoutCaptcha;

  beforeEach(async ({ task }) => {
    tc = new TestWithoutCaptcha(task.name);
    await tc.beforeSetup();
    tc.request.env["devise.mapping"] = Devise.mappings.user;
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("When captcha is not enabled, it is not inserted", async () => {
    await tc.post("create", {
      params: {
        user: {
          email: "wrong@email.com",
          password: "wrongpassword",
        },
      },
    });

    expect((await tc.flash()).get("alert")).toEqual("Invalid email or password.");
  });
});
