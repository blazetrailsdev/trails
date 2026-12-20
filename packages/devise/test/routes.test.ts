import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RouteSet } from "@blazetrails/actionpack";
import { TestCase } from "@blazetrails/actionpack/testing";
import { Assertion, assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import "./test-helper.js";
import "../lib/index.js";
import { teardown } from "./support/helpers.js";

const ExpectedRoutingError = Assertion;

type PathWithMethod = Exclude<Parameters<TestCase["assertRecognizes"]>[1], string>;

type UrlHelpers = Record<string, (...args: unknown[]) => string>;

function urlHelpers(tc: TestCase): UrlHelpers {
  return tc.routes!.urlHelpers() as unknown as UrlHelpers;
}

describe("DefaultRoutingTest", () => {
  let tc: TestCase;

  beforeEach(async ({ task }) => {
    tc = new TestCase(task.name);
    await tc.beforeSetup();
  });

  afterEach(async () => {
    await teardown(tc);
  });

  const assertNamedRoute = (result: string, name: string, ...args: unknown[]) => {
    expect(urlHelpers(tc)[name](...args)).toEqual(result);
  };

  it("map new user session", () => {
    tc.assertRecognizes(
      { controller: "devise/sessions", action: "new" },
      { path: "users/sign-in", method: "get" },
    );
    assertNamedRoute("/users/sign-in", "newUserSessionPath");
  });

  it("map create user session", () => {
    tc.assertRecognizes(
      { controller: "devise/sessions", action: "create" },
      { path: "users/sign-in", method: "post" },
    );
    assertNamedRoute("/users/sign-in", "userSessionPath");
  });

  it("map destroy user session", () => {
    tc.assertRecognizes(
      { controller: "devise/sessions", action: "destroy" },
      { path: "users/sign-out", method: "delete" },
    );
    assertNamedRoute("/users/sign-out", "destroyUserSessionPath");
  });

  it("map new user confirmation", () => {
    tc.assertRecognizes(
      { controller: "devise/confirmations", action: "new" },
      "users/confirmation/new",
    );
    assertNamedRoute("/users/confirmation/new", "newUserConfirmationPath");
  });

  it("map create user confirmation", () => {
    tc.assertRecognizes(
      { controller: "devise/confirmations", action: "create" },
      { path: "users/confirmation", method: "post" },
    );
    assertNamedRoute("/users/confirmation", "userConfirmationPath");
  });

  it("map show user confirmation", () => {
    tc.assertRecognizes(
      { controller: "devise/confirmations", action: "show" },
      { path: "users/confirmation", method: "get" },
    );
  });

  it("map new user password", () => {
    tc.assertRecognizes({ controller: "devise/passwords", action: "new" }, "users/password/new");
    assertNamedRoute("/users/password/new", "newUserPasswordPath");
  });

  it("map create user password", () => {
    tc.assertRecognizes(
      { controller: "devise/passwords", action: "create" },
      { path: "users/password", method: "post" },
    );
    assertNamedRoute("/users/password", "userPasswordPath");
  });

  it("map edit user password", () => {
    tc.assertRecognizes({ controller: "devise/passwords", action: "edit" }, "users/password/edit");
    assertNamedRoute("/users/password/edit", "editUserPasswordPath");
  });

  it("map update user password", () => {
    tc.assertRecognizes(
      { controller: "devise/passwords", action: "update" },
      { path: "users/password", method: "put" },
    );
  });

  it("map new user unlock", () => {
    tc.assertRecognizes({ controller: "devise/unlocks", action: "new" }, "users/unlock/new");
    assertNamedRoute("/users/unlock/new", "newUserUnlockPath");
  });

  it("map create user unlock", () => {
    tc.assertRecognizes(
      { controller: "devise/unlocks", action: "create" },
      { path: "users/unlock", method: "post" },
    );
    assertNamedRoute("/users/unlock", "userUnlockPath");
  });

  it("map show user unlock", () => {
    tc.assertRecognizes(
      { controller: "devise/unlocks", action: "show" },
      { path: "users/unlock", method: "get" },
    );
  });

  it("map new user registration", () => {
    tc.assertRecognizes({ controller: "devise/registrations", action: "new" }, "users/sign-up");
    assertNamedRoute("/users/sign-up", "newUserRegistrationPath");
  });

  it("map create user registration", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "create" },
      { path: "users", method: "post" },
    );
    assertNamedRoute("/users", "userRegistrationPath");
  });

  it("map edit user registration", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "edit" },
      { path: "users/edit", method: "get" },
    );
    assertNamedRoute("/users/edit", "editUserRegistrationPath");
  });

  it("map update user registration", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "update" },
      { path: "users", method: "put" },
    );
  });

  it("map destroy user registration", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "destroy" },
      { path: "users", method: "delete" },
    );
  });

  it("map cancel user registration", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "cancel" },
      { path: "users/cancel", method: "get" },
    );
    assertNamedRoute("/users/cancel", "cancelUserRegistrationPath");
  });

  // BLOCKED: devise-test-app-initializer-omniauth-providers
  it.skip("map omniauth callbacks", () => {
    tc.assertRecognizes(
      { controller: "users/omniauth_callbacks", action: "facebook" },
      { path: "users/auth/facebook/callback", method: "get" },
    );
    tc.assertRecognizes(
      { controller: "users/omniauth_callbacks", action: "facebook" },
      { path: "users/auth/facebook/callback", method: "post" },
    );
    assertNamedRoute("/users/auth/facebook/callback", "userFacebookOmniauthCallbackPath");

    tc.assertRecognizes(
      { controller: "users/omniauth_callbacks", action: "google" },
      { path: "users/auth/google/callback", method: "get" },
    );
    tc.assertRecognizes(
      { controller: "users/omniauth_callbacks", action: "google" },
      { path: "users/auth/google/callback", method: "post" },
    );
    assertNamedRoute("/users/auth/google/callback", "userGoogleOmniauthCallbackPath");

    expect(() =>
      tc.assertRecognizes(
        { controller: "ysers/omniauth_callbacks", action: "twitter" },
        { path: "users/auth/twitter/callback", method: "get" },
      ),
    ).toThrow(ExpectedRoutingError);
  });
});

describe("CustomizedRoutingTest", () => {
  let tc: TestCase;

  beforeEach(async ({ task }) => {
    tc = new TestCase(task.name);
    await tc.beforeSetup();
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("map admin with :path option", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "new" },
      { path: "admin_area/sign-up", method: "get" },
    );
  });

  it("map admin with :controllers option", () => {
    tc.assertRecognizes(
      { controller: "admins/sessions", action: "new" },
      { path: "admin_area/sign-in", method: "get" },
    );
  });

  it("does not map admin password", () => {
    expect(() =>
      tc.assertRecognizes(
        { controller: "devise/passwords", action: "new" },
        "admin_area/password/new",
      ),
    ).toThrow(ExpectedRoutingError);
  });

  it("subdomain admin", () => {
    tc.assertRecognizes({ host: "sub.example.com", controller: "devise/sessions", action: "new" }, {
      host: "sub.example.com",
      path: "/sub_admin/sign-in",
      method: "get",
    } as PathWithMethod);
  });

  it("does only map reader password", () => {
    expect(() =>
      tc.assertRecognizes({ controller: "devise/sessions", action: "new" }, "reader/sessions/new"),
    ).toThrow(ExpectedRoutingError);
    tc.assertRecognizes({ controller: "devise/passwords", action: "new" }, "reader/password/new");
  });

  it("map account with custom path name for session sign in", () => {
    tc.assertRecognizes(
      { controller: "devise/sessions", action: "new", locale: "en" },
      "/en/accounts/login",
    );
  });

  it("map account with custom path name for session sign out", () => {
    tc.assertRecognizes(
      { controller: "devise/sessions", action: "destroy", locale: "en" },
      { path: "/en/accounts/logout", method: "delete" },
    );
  });

  it("map account with custom path name for password", () => {
    tc.assertRecognizes(
      { controller: "devise/passwords", action: "new", locale: "en" },
      "/en/accounts/secret/new",
    );
  });

  it("map account with custom path name for registration", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "new", locale: "en" },
      "/en/accounts/management/register",
    );
  });

  it("map account with custom path name for edit registration", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "edit", locale: "en" },
      "/en/accounts/management/edit/profile",
    );
  });

  it("map account with custom path name for cancel registration", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "cancel", locale: "en" },
      "/en/accounts/management/giveup",
    );
  });

  it("map deletes with :sign_out_via option", () => {
    tc.assertRecognizes(
      { controller: "devise/sessions", action: "destroy" },
      { path: "/sign_out_via/deletes/sign-out", method: "delete" },
    );
    expect(() =>
      tc.assertRecognizes(
        { controller: "devise/sessions", action: "destroy" },
        { path: "/sign_out_via/deletes/sign-out", method: "get" },
      ),
    ).toThrow(ExpectedRoutingError);
  });

  it("map posts with :sign_out_via option", () => {
    tc.assertRecognizes(
      { controller: "devise/sessions", action: "destroy" },
      { path: "/sign_out_via/posts/sign-out", method: "post" },
    );
    expect(() =>
      tc.assertRecognizes(
        { controller: "devise/sessions", action: "destroy" },
        { path: "/sign_out_via/posts/sign-out", method: "get" },
      ),
    ).toThrow(ExpectedRoutingError);
  });

  it("map delete_or_posts with :sign_out_via option", () => {
    tc.assertRecognizes(
      { controller: "devise/sessions", action: "destroy" },
      { path: "/sign_out_via/delete_or_posts/sign-out", method: "post" },
    );
    tc.assertRecognizes(
      { controller: "devise/sessions", action: "destroy" },
      { path: "/sign_out_via/delete_or_posts/sign-out", method: "delete" },
    );
    expect(() =>
      tc.assertRecognizes(
        { controller: "devise/sessions", action: "destroy" },
        { path: "/sign_out_via/delete_or_posts/sign-out", method: "get" },
      ),
    ).toThrow(ExpectedRoutingError);
  });

  it("map with constraints defined in hash", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "new" },
      { path: "http://192.168.1.100/headquarters/sign-up", method: "get" },
    );
    expect(() =>
      tc.assertRecognizes(
        { controller: "devise/registrations", action: "new" },
        { path: "http://10.0.0.100/headquarters/sign-up", method: "get" },
      ),
    ).toThrow(ExpectedRoutingError);
  });

  it("map with constraints defined in block", () => {
    tc.assertRecognizes(
      { controller: "devise/registrations", action: "new" },
      { path: "http://192.168.1.100/homebase/sign-up", method: "get" },
    );
    expect(() =>
      tc.assertRecognizes(
        { controller: "devise/registrations", action: "new" },
        { path: "http://10.0.0.100//homebase/sign-up", method: "get" },
      ),
    ).toThrow(ExpectedRoutingError);
  });

  it("map with format false for sessions", () => {
    const expectedParams = { controller: "devise/sessions", action: "new" };

    tc.assertRecognizes(expectedParams, { path: "/htmlonly_admin/sign-in", method: "get" });
    expect(() =>
      tc.assertRecognizes(expectedParams, { path: "/htmlonly_admin/sign-in.json", method: "get" }),
    ).toThrow(ExpectedRoutingError);
  });

  it("map with format false for passwords", () => {
    const expectedParams = { controller: "devise/passwords", action: "create" };

    tc.assertRecognizes(expectedParams, { path: "/htmlonly_admin/password", method: "post" });
    expect(() =>
      tc.assertRecognizes(expectedParams, {
        path: "/htmlonly_admin/password.json",
        method: "post",
      }),
    ).toThrow(ExpectedRoutingError);
  });

  it("map with format false for registrations", () => {
    const expectedParams = { controller: "devise/registrations", action: "new" };

    tc.assertRecognizes(expectedParams, { path: "/htmlonly_admin/sign-up", method: "get" });
    expect(() =>
      tc.assertRecognizes(expectedParams, { path: "/htmlonly_admin/sign-up.json", method: "get" }),
    ).toThrow(ExpectedRoutingError);
  });

  it("map with format false for confirmations", () => {
    const expectedParams = { controller: "devise/confirmations", action: "show" };

    tc.assertRecognizes(expectedParams, { path: "/htmlonly_users/confirmation", method: "get" });
    expect(() =>
      tc.assertRecognizes(expectedParams, {
        path: "/htmlonly_users/confirmation.json",
        method: "get",
      }),
    ).toThrow(ExpectedRoutingError);
  });

  it("map with format false for unlocks", () => {
    const expectedParams = { controller: "devise/unlocks", action: "show" };

    tc.assertRecognizes(expectedParams, { path: "/htmlonly_users/unlock", method: "get" });
    expect(() =>
      tc.assertRecognizes(expectedParams, { path: "/htmlonly_users/unlock.json", method: "get" }),
    ).toThrow(ExpectedRoutingError);
  });

  it("map with format false is not permanent", () => {
    expect(urlHelpers(tc).setPath("json")).toEqual("/set.json");
  });

  it("checks if mapping has proper configuration for omniauth callback", async () => {
    const e = await assertRaises([ArgumentError], {}, () => {
      const routes = new RouteSet();
      routes.draw(function () {
        this.deviseFor("not_omniauthable", {
          className: "Admin",
          controllers: { omniauthCallbacks: "users/omniauth_callbacks" },
        });
      });
    });
    expect(e.message).toMatch("Mapping omniauth_callbacks on a resource that is not omniauthable");
  });
});

describe("ScopedRoutingTest", () => {
  let tc: TestCase;

  beforeEach(async ({ task }) => {
    tc = new TestCase(task.name);
    await tc.beforeSetup();
  });

  afterEach(async () => {
    await teardown(tc);
  });

  it("map publisher account", () => {
    tc.assertRecognizes(
      { controller: "publisher/registrations", action: "new" },
      { path: "/publisher/accounts/sign-up", method: "get" },
    );
    expect(urlHelpers(tc).newPublisherAccountRegistrationPath()).toEqual(
      "/publisher/accounts/sign-up",
    );
  });

  it("map publisher account merges path names", () => {
    tc.assertRecognizes(
      { controller: "publisher/sessions", action: "new" },
      { path: "/publisher/accounts/get_in", method: "get" },
    );
    expect(urlHelpers(tc).newPublisherAccountSessionPath()).toEqual("/publisher/accounts/get_in");
  });
});
