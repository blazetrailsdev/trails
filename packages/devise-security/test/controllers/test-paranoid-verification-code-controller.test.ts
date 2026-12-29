import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
import type { ActionController } from "@blazetrails/actionpack";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { months } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { ControllerHelpers } from "@blazetrails/devise/test/controller-helpers";
import { ParanoidVerificationCodeController } from "../../lib/app/controllers/devise/paranoid-verification-code-controller.js";
import { ParanoidVerificationCodeController as OverridesParanoidVerificationCodeController } from "../dummy/app/controllers/overrides/paranoid-verification-code-controller.js";
import { ParanoidVerificationUser } from "../dummy/app/models/paranoid-verification-user.js";
import { User } from "../dummy/app/models/user.js";
import { useDatabaseCleaner } from "../orm/active-record.js";
import { teardown, type DeviseControllerHelpers } from "../support/helpers.js";

describe("Devise::ParanoidVerificationCodeControllerTest", () => {
  useDatabaseCleaner();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface ParanoidVerificationCodeControllerTest extends DeviseControllerHelpers {}
  class ParanoidVerificationCodeControllerTest extends ControllerTestCase {
    static {
      this.tests(ParanoidVerificationCodeController);
      include(this, ControllerHelpers);
    }
  }

  let tc: ParanoidVerificationCodeControllerTest;
  let user: User;

  const routes = () => tc as unknown as { rootPath(): string; rootUrl(): string };

  beforeEach(async ({ task }) => {
    tc = new ParanoidVerificationCodeControllerTest(task.name);
    await tc.beforeSetup();
    (tc.controller.constructor as typeof ActionController.Base).respondTo("json", "xml");
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    user = await User.createBang({
      username: "hello",
      email: "hello@path.travel",
      password: "Password4",
      confirmed_at: months(5).ago(),
      paranoid_verification_code: "cookies",
    });
    expect(await user.isValid()).toBeTruthy();
    expect(user.isNeedParanoidVerification()).toBeTruthy();

    await tc.signIn(user);
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("redirects to root on show if user not logged in", async () => {
    await tc.signOut(user);
    await tc.get("show");
    tc.assertRedirectedTo(Symbol.for("root"));
  });

  it("redirects to root on show if user doesn't need paranoid verification", async () => {
    await user.update({ paranoid_verification_code: null });
    await tc.get("show");
    tc.assertRedirectedTo(Symbol.for("root"));
  });

  it("renders show on show if user needs paranoid verification", async () => {
    await user.update({ paranoid_verification_code: "cookies" });
    await tc.get("show");
    tc.assertTemplate(":show");
  });

  it("redirects on update if user not logged in", async () => {
    await tc.signOut(user);
    await tc.patch("update");
    tc.assertRedirectedTo(Symbol.for("root"));
  });

  it("redirects on update if user does not need paranoid verification", async () => {
    await user.update({ paranoid_verification_code: null });
    await tc.patch("update");
    tc.assertRedirectedTo(Symbol.for("root"));
  });

  it("update paranoid_verification_code with default format", async () => {
    await tc.patch("update", {
      params: {
        user: {
          paranoid_verification_code: "cookies",
        },
      },
    });
    tc.assertRedirectedTo(routes().rootPath());
    expect((await tc.flash()).get("notice")).toEqual("Verification code accepted");
    expect(tc.response.mediaType).toEqual("text/html");
  });

  it("update paranoid_verification_code using JSON format", async () => {
    await tc.patch("update", {
      format: "json",
      params: {
        user: {
          paranoid_verification_code: "cookies",
        },
      },
    });

    tc.assertResponse(204);
    expect(tc.response.location).toEqual(routes().rootUrl());
    expect(
      tc.response.mediaType,
      "No Content-Type header should be set for No Content response",
    ).toBeNil();
  });

  it("update paranoid_verification_code using XML format", async () => {
    await tc.patch("update", {
      format: "xml",
      params: {
        user: {
          paranoid_verification_code: "cookies",
        },
      },
    });

    tc.assertResponse(204);
    expect(tc.response.location).toEqual(routes().rootUrl());
    expect(
      tc.response.mediaType,
      "No Content-Type header should be set for No Content response",
    ).toBeNil();
  });
});

describe("ParanoidVerificationCodeCustomRedirectTest", () => {
  useDatabaseCleaner();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface ParanoidVerificationCodeCustomRedirectTest extends DeviseControllerHelpers {}
  class ParanoidVerificationCodeCustomRedirectTest extends ControllerTestCase {
    static {
      this.tests(OverridesParanoidVerificationCodeController);
      include(this, ControllerHelpers);
    }
  }

  let tc: ParanoidVerificationCodeCustomRedirectTest;
  let user: ParanoidVerificationUser;

  beforeEach(async ({ task }) => {
    tc = new ParanoidVerificationCodeCustomRedirectTest(task.name);
    await tc.beforeSetup();
    (tc.controller.constructor as typeof ActionController.Base).respondTo("json", "xml");
    tc.request.env["devise.mapping"] = Devise.mappings.paranoid_verification_user;
    user = await ParanoidVerificationUser.createBang({
      username: "hello",
      email: "hello@path.travel",
      password: "Password4",
      confirmed_at: months(5).ago(),
      paranoid_verification_code: "cookies",
    });
    expect(await user.isValid()).toBeTruthy();
    expect(user.isNeedParanoidVerification()).toBeTruthy();

    await tc.signIn(user);
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("redirects to custom redirect route on update", async () => {
    await tc.patch("update", {
      params: {
        paranoid_verification_user: {
          paranoid_verification_code: "cookies",
        },
      },
    });

    tc.assertRedirectedTo("/cats");
    expect((await tc.flash()).get("notice")).toEqual("Verification code accepted");
  });
});
