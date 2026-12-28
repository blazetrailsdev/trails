import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
import type { ActionController } from "@blazetrails/actionpack";
import { TestCase as ControllerTestCase } from "@blazetrails/actionpack/testing";
import { months, zone, type TimeZone } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { ControllerHelpers } from "@blazetrails/devise/test/controller-helpers";
import { PasswordExpiredController } from "../../lib/app/controllers/devise/password-expired-controller.js";
import { PasswordExpiredController as OverridesPasswordExpiredController } from "../dummy/app/controllers/overrides/password-expired-controller.js";
import { PasswordExpiredUser } from "../dummy/app/models/password-expired-user.js";
import { User } from "../dummy/app/models/user.js";
import { useDatabaseCleaner } from "../orm/active-record.js";
import { teardown, type DeviseControllerHelpers } from "../support/helpers.js";

describe("Devise::PasswordExpiredControllerTest", () => {
  useDatabaseCleaner();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface PasswordExpiredControllerTest extends DeviseControllerHelpers {}
  class PasswordExpiredControllerTest extends ControllerTestCase {
    static {
      this.tests(PasswordExpiredController);
      include(this, ControllerHelpers);
    }
  }

  let tc: PasswordExpiredControllerTest;
  let user: User;

  const routes = () => tc as unknown as { rootPath(): string; rootUrl(): string };

  beforeEach(async ({ task }) => {
    tc = new PasswordExpiredControllerTest(task.name);
    await tc.beforeSetup();
    (tc.controller.constructor as typeof ActionController.Base).respondTo("json", "xml");
    tc.request.env["devise.mapping"] = Devise.mappings.user;
    user = await User.createBang({
      username: "hello",
      email: "hello@path.travel",
      password: "Password4",
      password_changed_at: months(4).ago(),
      confirmed_at: months(5).ago(),
    });
    expect(await user.isValid()).toBeTruthy();
    expect(user.isNeedChangePassword()).toBeTruthy();

    await tc.signIn(user);
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("redirects on show if user not logged in", async () => {
    await tc.signOut(user);
    await tc.get("show");
    tc.assertRedirectedTo(Symbol.for("root"));
  });

  it("redirects on show if user does not need password change", async () => {
    await user.update({ password_changed_at: (zone() as TimeZone).now() });
    await tc.get("show");
    tc.assertRedirectedTo(Symbol.for("root"));
  });

  it("should render show", async () => {
    await tc.get("show");
    expect(tc.response.body).toContain("Renew your password");
  });

  it("redirects on update if user not logged in", async () => {
    await tc.signOut(user);
    await tc.put("update");
    tc.assertRedirectedTo(Symbol.for("root"));
  });

  it("redirects on update if user does not need password change", async () => {
    await user.update({ password_changed_at: (zone() as TimeZone).now() });
    await tc.put("update");
    tc.assertRedirectedTo(Symbol.for("root"));
  });

  it("update password with default format", async () => {
    await tc.put("update", {
      params: {
        user: {
          currentPassword: "Password4",
          password: "Password5",
          passwordConfirmation: "Password5",
        },
      },
    });
    tc.assertRedirectedTo(routes().rootPath());
    expect(tc.response.mediaType).toEqual("text/html");
  });

  it("password confirmation does not match", async () => {
    await tc.put("update", {
      params: {
        user: {
          currentPassword: "Password4",
          password: "Password5",
          passwordConfirmation: "Password6",
        },
      },
    });

    tc.assertResponse(":success");
    tc.assertTemplate(":show");
    expect(tc.response.mediaType).toEqual("text/html");
    expect(tc.response.body).toContain("Password confirmation doesn&#39;t match Password");
  });

  it("update password using JSON format", async () => {
    await tc.put("update", {
      format: "json",
      params: {
        user: {
          currentPassword: "Password4",
          password: "Password5",
          passwordConfirmation: "Password5",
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

  it("update password using XML format", async () => {
    await tc.put("update", {
      format: "xml",
      params: {
        user: {
          currentPassword: "Password4",
          password: "Password5",
          passwordConfirmation: "Password5",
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

describe("PasswordExpiredCustomRedirectTest", () => {
  useDatabaseCleaner();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface PasswordExpiredCustomRedirectTest extends DeviseControllerHelpers {}
  class PasswordExpiredCustomRedirectTest extends ControllerTestCase {
    static {
      this.tests(OverridesPasswordExpiredController);
      include(this, ControllerHelpers);
    }
  }

  let tc: PasswordExpiredCustomRedirectTest;
  let user: PasswordExpiredUser;

  beforeEach(async ({ task }) => {
    tc = new PasswordExpiredCustomRedirectTest(task.name);
    await tc.beforeSetup();
    (tc.controller.constructor as typeof ActionController.Base).respondTo("json", "xml");
    tc.request.env["devise.mapping"] = Devise.mappings.password_expired_user;
    user = await PasswordExpiredUser.createBang({
      username: "hello",
      email: "hello@path.travel",
      password: "Password4",
      password_changed_at: months(4).ago(),
      confirmed_at: months(5).ago(),
    });
    expect(await user.isValid()).toBeTruthy();
    expect(user.isNeedChangePassword()).toBeTruthy();

    await tc.signIn(user);
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("update password with custom redirect route", async () => {
    await tc.put("update", {
      params: {
        password_expired_user: {
          currentPassword: "Password4",
          password: "Password5",
          passwordConfirmation: "Password5",
        },
      },
    });

    tc.assertRedirectedTo("/cookies");
  });

  it("yield resource to block on update", async () => {
    await tc.put("update", { params: { password_expired_user: { currentPassword: "123" } } });
    expect(
      (tc.controller as unknown as OverridesPasswordExpiredController).isUpdateBlockCalled(),
      "Update failed to yield resource to provided block",
    ).toBeTruthy();
  });
});
