import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryAllByLabelText } from "@testing-library/dom";
import { AbstractController, ActionController } from "@blazetrails/actionpack";
import { I18n, camelize } from "@blazetrails/activesupport";
import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown, storeTranslations, swap } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";
import { ApplicationController } from "../trails-app/app/controllers/application-controller.js";
import { User } from "../trails-app/app/active-record/user.js";

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

interface Scoped {
  scopedViews: boolean;
  _scopedViews?: boolean;
  isScopedViews(): unknown;
}

const isAuthenticated = (scope: string) => (t.warden() as WardenProxy).isAuthenticated(scope);
const emailFields = () => [
  ...t.doc.querySelectorAll("#email, [name='email']"),
  ...queryAllByLabelText(t.doc.body, /^\W*email(\b|$)/i),
];
const text = () => t.doc.documentElement.textContent.replace(/\s+/g, " ");

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await teardown(t);
});

describe("AuthenticationSanityTest", () => {
  it("sign in should not run model validations", async () => {
    await t.signInAsUser();
    expect(User.validationsPerformed).toBeFalsy();
  });

  it("home should be accessible without sign in", async () => {
    await t.get("/", { headers: t.requestHeaders() });
    await t.followRedirects("/");
    t.assertResponse(":success");
    t.assertTemplate("home/index");
  });

  it("sign in as user should not authenticate admin scope", async () => {
    await t.signInAsUser();
    expect(await isAuthenticated("user")).toBeTruthy();
    expect(await isAuthenticated("admin")).toBeFalsy();
  });

  it("sign in as admin should not authenticate user scope", async () => {
    await t.signInAsAdmin();
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
  });

  it("sign in as both user and admin at same time", async () => {
    await t.signInAsUser();
    await t.signInAsAdmin();
    expect(await isAuthenticated("user")).toBeTruthy();
    expect(await isAuthenticated("admin")).toBeTruthy();
  });

  it("sign out as user should not touch admin authentication if sign_out_all_scopes is false", async () => {
    await swap(Devise, { signOutAllScopes: false }, async () => {
      await t.signInAsUser();
      await t.signInAsAdmin();
      await t.delete(t.destroyUserSessionPath());
      expect(await isAuthenticated("user")).toBeFalsy();
      expect(await isAuthenticated("admin")).toBeTruthy();
    });
  });

  it("sign out as admin should not touch user authentication if sign_out_all_scopes is false", async () => {
    await swap(Devise, { signOutAllScopes: false }, async () => {
      await t.signInAsUser();
      await t.signInAsAdmin();
      await t.delete(t.destroyAdminSessionPath());
      expect(await isAuthenticated("admin")).toBeFalsy();
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });

  it("sign out as user should also sign out admin if sign_out_all_scopes is true", async () => {
    await swap(Devise, { signOutAllScopes: true }, async () => {
      await t.signInAsUser();
      await t.signInAsAdmin();
      await t.delete(t.destroyUserSessionPath());
      expect(await isAuthenticated("user")).toBeFalsy();
      expect(await isAuthenticated("admin")).toBeFalsy();
    });
  });

  it("sign out as admin should also sign out user if sign_out_all_scopes is true", async () => {
    await swap(Devise, { signOutAllScopes: true }, async () => {
      await t.signInAsUser();
      await t.signInAsAdmin();
      await t.delete(t.destroyAdminSessionPath());
      expect(await isAuthenticated("admin")).toBeFalsy();
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("not signed in as admin should not be able to access admins actions", async () => {
    await t.get(t.adminsPath());
    t.assertRedirectedTo(t.newAdminSessionPath());
    expect(await isAuthenticated("admin")).toBeFalsy();
  });

  it("signed in as user should not be able to access admins actions", async () => {
    await t.signInAsUser();
    expect(await isAuthenticated("user")).toBeTruthy();
    expect(await isAuthenticated("admin")).toBeFalsy();
    await t.get(t.adminsPath());
    t.assertRedirectedTo(t.newAdminSessionPath());
  });

  it("signed in as admin should be able to access admin actions", async () => {
    await t.signInAsAdmin();
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
    await t.get(t.adminsPath());
    t.assertResponse(":success");
    t.assertTemplate("admins/index");
    expect(text()).toContain("Welcome Admin");
  });

  it("authenticated admin should not be able to sign as admin again", async () => {
    await t.signInAsAdmin();
    await t.get(t.newAdminSessionPath());
    t.assertResponse(":redirect");
    t.assertRedirectedTo(t.adminRootPath());
    expect(await isAuthenticated("admin")).toBeTruthy();
  });

  it("authenticated admin should be able to sign out", async () => {
    await t.signInAsAdmin();
    expect(await isAuthenticated("admin")).toBeTruthy();
    await t.delete(t.destroyAdminSessionPath());
    t.assertResponse(":redirect");
    t.assertRedirectedTo(t.rootPath());
    await t.get(t.rootPath());
    expect(text()).toContain("Signed out successfully");
    expect(await isAuthenticated("admin")).toBeFalsy();
  });

  it("unauthenticated admin set message on sign out", async () => {
    await t.delete(t.destroyAdminSessionPath());
    t.assertResponse(":redirect");
    t.assertRedirectedTo(t.rootPath());
    await t.get(t.rootPath());
    expect(text()).toContain("Signed out successfully");
  });

  it("scope uses custom failure app", async () => {
    await t.put("/en/accounts/management");
    expect(t.response.body).toEqual("Oops, not found");
    expect(t.response.status).toEqual(404);
  });
});

describe("AuthenticationRoutesRestrictions", () => {
  it("not signed in should not be able to access private route (authenticate denied)", async () => {
    await t.get(t.privatePath());
    t.assertRedirectedTo(t.newAdminSessionPath());
    expect(await isAuthenticated("admin")).toBeFalsy();
  });

  it("signed in as user should not be able to access private route restricted to admins (authenticate denied)", async () => {
    await t.signInAsUser();
    expect(await isAuthenticated("user")).toBeTruthy();
    expect(await isAuthenticated("admin")).toBeFalsy();
    await t.get(t.privatePath());
    t.assertRedirectedTo(t.newAdminSessionPath());
  });

  it("signed in as admin should be able to access private route restricted to admins (authenticate accepted)", async () => {
    await t.signInAsAdmin();
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
    await t.get(t.privatePath());
    t.assertResponse(":success");
    t.assertTemplate("home/private");
    expect(text()).toContain("Private!");
  });

  it("signed in as inactive admin should not be able to access private/active route restricted to active admins (authenticate denied)", async () => {
    await t.signInAsAdmin({ active: false });
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
    await expect(t.get("/private/active")).rejects.toThrow(ActionController.RoutingError);
  });

  it("signed in as active admin should be able to access private/active route restricted to active admins (authenticate accepted)", async () => {
    await t.signInAsAdmin({ active: true });
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
    await t.get(t.privateActivePath());
    t.assertResponse(":success");
    t.assertTemplate("home/private");
    expect(text()).toContain("Private!");
  });

  it("signed in as admin should get admin dashboard (authenticated accepted)", async () => {
    await t.signInAsAdmin();
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
    await t.get(t.dashboardPath());
    t.assertResponse(":success");
    t.assertTemplate("home/admin-dashboard");
    expect(text()).toContain("Admin dashboard");
  });

  it("signed in as user should get user dashboard (authenticated accepted)", async () => {
    await t.signInAsUser();
    expect(await isAuthenticated("user")).toBeTruthy();
    expect(await isAuthenticated("admin")).toBeFalsy();
    await t.get(t.dashboardPath());
    t.assertResponse(":success");
    t.assertTemplate("home/user-dashboard");
    expect(text()).toContain("User dashboard");
  });

  it("not signed in should get no dashboard (authenticated denied)", async () => {
    await expect(t.get(t.dashboardPath())).rejects.toThrow(ActionController.RoutingError);
  });

  it("signed in as inactive admin should not be able to access dashboard/active route restricted to active admins (authenticated denied)", async () => {
    await t.signInAsAdmin({ active: false });
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
    await expect(t.get("/dashboard/active")).rejects.toThrow(ActionController.RoutingError);
  });

  it("signed in as active admin should be able to access dashboard/active route restricted to active admins (authenticated accepted)", async () => {
    await t.signInAsAdmin({ active: true });
    expect(await isAuthenticated("admin")).toBeTruthy();
    expect(await isAuthenticated("user")).toBeFalsy();
    await t.get(t.dashboardActivePath());
    t.assertResponse(":success");
    t.assertTemplate("home/admin-dashboard");
    expect(text()).toContain("Admin dashboard");
  });

  it("signed in user should not see unauthenticated page (unauthenticated denied)", async () => {
    await t.signInAsUser();
    expect(await isAuthenticated("user")).toBeTruthy();
    expect(await isAuthenticated("admin")).toBeFalsy();
    await expect(t.get(t.joinPath())).rejects.toThrow(ActionController.RoutingError);
  });

  it("not signed in users should see unauthenticated page (unauthenticated accepted)", async () => {
    await t.get(t.joinPath());
    t.assertResponse(":success");
    t.assertTemplate("home/join");
    expect(text()).toContain("Join");
  });
});

describe("AuthenticationRedirectTest", () => {
  it("redirect from warden shows sign in or sign up message", async () => {
    await t.get(t.adminsPath());

    const wardenPath = t.newAdminSessionPath();
    t.assertRedirectedTo(wardenPath);
    await t.get(wardenPath);
    expect(text()).toContain("You need to sign in or sign up before continuing.");
  });

  it("redirect from warden respects i18n locale set at the controller", async () => {
    await t.get(t.adminsPath({ locale: "pt-BR" }));

    t.assertRedirectedTo(t.newAdminSessionPath());
    await t.followRedirectBang();

    expect(text()).toContain("Para continuar, faça login ou registre-se.");
  });

  it("redirect to default url if no other was configured", async () => {
    await t.signInAsUser();
    t.assertTemplate("home/index");
    expect(await t.session().get("user_return_to")).toBeNil();
  });

  it("redirect to requested url after sign in", async () => {
    await t.get(t.usersPath());
    t.assertRedirectedTo(t.newUserSessionPath());
    expect(await t.session().get("user_return_to")).toEqual(t.usersPath());

    await t.followRedirectBang();
    await t.signInAsUser({ visit: false });

    t.assertCurrentUrl("/users");
    expect(await t.session().get("user_return_to")).toBeNil();
  });

  it("redirect to last requested url overwriting the stored return_to option", async () => {
    await t.get(t.expireUserPath(await t.createUser()));
    t.assertRedirectedTo(t.newUserSessionPath());
    expect(await t.session().get("user_return_to")).toEqual(t.expireUserPath(await t.createUser()));

    await t.get(t.usersPath());
    t.assertRedirectedTo(t.newUserSessionPath());
    expect(await t.session().get("user_return_to")).toEqual(t.usersPath());

    await t.followRedirectBang();
    await t.signInAsUser({ visit: false });

    t.assertCurrentUrl("/users");
    expect(await t.session().get("user_return_to")).toBeNil();
  });

  it("xml http requests does not store urls for redirect", async () => {
    await t.get(t.usersPath(), { headers: { HTTP_X_REQUESTED_WITH: "XMLHttpRequest" } });
    expect(t.response.status).toEqual(401);
    expect(await t.session().get("user_return_to")).toBeNil();
  });

  it("redirect to configured home path for a given scope after sign in", async () => {
    await t.signInAsAdmin();
    expect(t.request.path).toEqual("/admin_area/home");
  });

  it("require_no_authentication should set the already_authenticated flash message", async () => {
    await t.signInAsUser();
    await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
    await t.followRedirects(t.newUserSessionPath());
    expect((await t.flash()).get("alert")).toEqual(I18n.t("devise.failure.already_authenticated"));
  });

  it("require_no_authentication should set the already_authenticated flash message as admin", async () => {
    const already_authenticated = "You are already signed in as admin.";
    const translations = { devise: { failure: { admin: { already_authenticated } } } };
    await storeTranslations("en", translations, async () => {
      await t.signInAsAdmin();
      await t.get(t.newAdminSessionPath(), { headers: t.requestHeaders() });
      await t.followRedirects(t.newAdminSessionPath());
      expect((await t.flash()).get("alert")).toEqual("You are already signed in as admin.");
    });
  });
});

describe("AuthenticationSessionTest", () => {
  it("destroyed account is signed out", async () => {
    await t.signInAsUser();
    await t.get("/users");

    await User.destroyAll();
    await t.get("/users");
    t.assertRedirectedTo(t.newUserSessionPath());
  });

  it("refreshes _csrf_token", async () => {
    await swap(ApplicationController, { allowForgeryProtection: true }, async () => {
      await t.get(t.newUserSessionPath());
      const tokenFromSession = await t.request.session.get("_csrf_token");
      const tokenFromEnv = t.request.env["action_controller.csrf_token"];

      await t.signInAsUser();
      expect(await t.request.session.get("_csrf_token")).not.toEqual(tokenFromSession);
      expect(t.request.env["action_controller.csrf_token"]).not.toEqual(tokenFromEnv);
    });
  });

  it("allows session to be set for a given scope", async () => {
    await t.signInAsUser();
    await t.get("/users");
    const controller = t.controller as unknown as { userSession(): Promise<object> };
    expect(hashAref(await controller.userSession(), "cart")).toEqual("Cart");
  });

  it("session id is changed on sign in", async () => {
    await t.get("/users");
    const sessionId = await t.request.session.get("session_id");

    await t.get("/users");
    expect(await t.request.session.get("session_id")).toEqual(sessionId);

    await t.signInAsUser();
    expect(await t.request.session.get("session_id")).not.toEqual(sessionId);
  });
});

describe("AuthenticationWithScopedViewsTest", () => {
  it("renders the scoped view if turned on and view is available", async () => {
    await swap(Devise, { scopedViews: true }, async () => {
      await t.createUser();
      await t.visitWithOption(undefined, t.newUserSessionPath());
      expect(emailFields()).toBeEmpty();
      expect(t.response.body).toMatch(/Special user view/);
    });
  });

  it("renders the scoped view if turned on in a specific controller", async () => {
    const { SessionsController, PasswordsController } = Devise as unknown as Record<string, Scoped>;
    try {
      SessionsController.scopedViews = true;
      await t.createUser();
      await t.visitWithOption(undefined, t.newUserSessionPath());
      expect(emailFields()).toBeEmpty();
      expect(t.response.body).toMatch(/Special user view/);
      expect(PasswordsController.isScopedViews()).toBeFalsy();
    } finally {
      delete SessionsController._scopedViews;
    }
  });

  it("does not render the scoped view if turned off", async () => {
    await swap(Devise, { scopedViews: false }, async () => {
      await assertNothingRaised(() => t.signInAsUser());
    });
  });

  it("does not render the scoped view if not available", async () => {
    await swap(Devise, { scopedViews: true }, async () => {
      await assertNothingRaised(() => t.signInAsAdmin());
    });
  });
});

describe("AuthenticationOthersTest", () => {
  it("handles unverified requests gets rid of caches", async () => {
    await swap(ApplicationController, { allowForgeryProtection: true }, async () => {
      await t.post(t.exhibitUserUrl(1));
      expect(await isAuthenticated("user")).toBeFalsy();

      await t.signInAsUser();
      expect(await isAuthenticated("user")).toBeTruthy();

      await t.post(t.exhibitUserUrl(1));
      expect(await isAuthenticated("user")).toBeFalsy();
      expect(t.response.body).toEqual("User is not authenticated");
    });
  });

  it("uses the custom controller with the custom controller view", async () => {
    await t.get("/admin_area/sign-in");
    expect(text()).toContain("Log in");
    expect(text()).toContain('Welcome to "admins/sessions" controller!');
    expect(text()).toContain('Welcome to "sessions/new" view!');
  });

  it("render 404 on roles without routes", async () => {
    await expect(t.get("/admin_area/password/new")).rejects.toThrow(ActionController.RoutingError);
  });

  it("does not intercept Trails 401 responses", async () => {
    await t.get("/unauthenticated");
    expect(t.response.status).toEqual(401);
  });

  it("render 404 on roles without mapping", async () => {
    await expect(t.get("/sign_in")).rejects.toThrow(AbstractController.ActionNotFound);
  });

  it("sign in with script name", async () => {
    await assertNothingRaised(async () => {
      await t.get(t.newUserSessionPath(), { headers: { SCRIPT_NAME: "/omg" } });
      t.findField("email").setAttribute("value", "user@test.com");
    });
  });

  it("sign in stub in json format", async () => {
    await t.get(t.newUserSessionPath({ format: "json" }));
    expect(t.response.body).toMatch('{"user":{');
    expect(t.response.body).toMatch('"email":""');
    expect(t.response.body).toMatch('"password":null');
  });

  it("sign in stub in json with non attribute key", async () => {
    await swap(Devise, { authenticationKeys: ["otherKey"] }, async () => {
      await t.get(t.newUserSessionPath({ format: "json" }));
      expect(t.response.body).toMatch('{"user":{');
      expect(t.response.body).toMatch('"otherKey":null');
      expect(t.response.body).toMatch('"password":null');
    });
  });

  it("uses the mapping from router", async () => {
    await t.signInAsUser({ visit: "/as/sign_in" });
    expect(await isAuthenticated("user")).toBeTruthy();
    expect(await isAuthenticated("admin")).toBeFalsy();
  });

  it("sign in with json format returns json response", async () => {
    await t.createUser();
    await t.post(t.userSessionPath({ format: "json" }), {
      params: { user: { email: "user@test.com", password: "12345678" } },
    });
    t.assertResponse(":success");
    expect(t.response.body).toContain('{"user":{');
  });

  it("sign in with json format is idempotent", async () => {
    await t.get(t.newUserSessionPath({ format: "json" }));
    t.assertResponse(":success");
    await t.createUser();
    await t.post(t.userSessionPath({ format: "json" }), {
      params: { user: { email: "user@test.com", password: "12345678" } },
    });
    t.assertResponse(":success");
    await t.get(t.newUserSessionPath({ format: "json" }));
    t.assertResponse(":success");
    await t.post(t.userSessionPath({ format: "json" }), {
      params: { user: { email: "user@test.com", password: "12345678" } },
    });
    t.assertResponse(":success");
    expect(t.response.body).toContain('{"user":{');
  });

  it("sign out with html redirects", async () => {
    await t.signInAsUser();
    await t.delete(t.destroyUserSessionPath());
    t.assertResponse(":redirect");
    t.assertCurrentUrl("/");

    await t.signInAsUser();
    await t.delete(t.destroyUserSessionPath({ format: "html" }));
    t.assertResponse(":redirect");
    t.assertCurrentUrl("/");
  });

  it("sign out with json format returns no content", async () => {
    await t.signInAsUser();
    await t.delete(t.destroyUserSessionPath({ format: "json" }));
    t.assertResponse(":no_content");
    expect(await isAuthenticated("user")).toBeFalsy();
  });

  it("sign out with non-navigational format via XHR does not redirect", async () => {
    await swap(Devise, { navigationalFormats: ["*/*", "html"] }, async () => {
      await t.signInAsAdmin();
      await t.get(t.destroySignOutViaGetSessionPath(), {
        xhr: true,
        headers: { HTTP_ACCEPT: "application/json,text/javascript,*/*" },
      });
      t.assertResponse(":no_content");
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("sign out with navigational format via XHR does redirect", async () => {
    await swap(Devise, { navigationalFormats: ["*/*", "html"] }, async () => {
      await t.signInAsUser();
      await t.delete(t.destroyUserSessionPath(), {
        xhr: true,
        headers: { HTTP_ACCEPT: "text/html,*/*" },
      });
      t.assertResponse(":redirect");
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });
});

describe("AuthenticationKeysTest", () => {
  it("missing authentication keys cause authentication to abort", async () => {
    await swap(Devise, { authenticationKeys: ["subdomain"] }, async () => {
      await t.signInAsUser();
      expect(text()).toContain("Invalid subdomain or password.");
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("missing authentication keys cause authentication to abort unless marked as not required", async () => {
    await swap(Devise, { authenticationKeys: { email: true, subdomain: false } }, async () => {
      await t.signInAsUser();
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });
});

describe("AuthenticationRequestKeysTest", () => {
  it("request keys are used on authentication", async () => {
    t.hostBang("foo.bar.baz");
    await swap(Devise, { requestKeys: ["subdomain"] }, async () => {
      const findForAuthentication = vi
        .spyOn(User, "findForAuthentication")
        .mockResolvedValue(await t.createUser());
      await t.signInAsUser();
      expect(findForAuthentication).toHaveBeenCalledExactlyOnceWith({
        subdomain: "foo",
        email: "user@test.com",
      });
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });

  it("invalid request keys raises NoMethodError", async () => {
    await swap(Devise, { requestKeys: ["unknownMethod"] }, async () => {
      await expect(t.signInAsUser()).rejects.toThrow(NoMethodError);

      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("blank request keys cause authentication to abort", async () => {
    t.hostBang("test.com");
    await swap(Devise, { requestKeys: ["subdomain"] }, async () => {
      await t.signInAsUser();
      expect(text()).toContain("Invalid email or password.");
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("blank request keys cause authentication to abort unless if marked as not required", async () => {
    t.hostBang("test.com");
    await swap(Devise, { requestKeys: { subdomain: false } }, async () => {
      await t.signInAsUser();
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });
});

describe("AuthenticationSignOutViaTest", () => {
  async function signInBang(scope: string): Promise<void> {
    await t.signInAsAdmin({ visit: t[`new${camelize(scope)}SessionPath`]() });
    expect(await isAuthenticated(scope)).toBeTruthy();
  }

  it("allow sign out via delete when sign_out_via provides only delete", async () => {
    await signInBang("sign_out_via_delete");
    await t.delete(t.destroySignOutViaDeleteSessionPath());
    expect(await isAuthenticated("sign_out_via_delete")).toBeFalsy();
  });

  it("do not allow sign out via get when sign_out_via provides only delete", async () => {
    await signInBang("sign_out_via_delete");
    await expect(t.get(t.destroySignOutViaDeleteSessionPath())).rejects.toThrow(
      ActionController.RoutingError,
    );
    expect(await isAuthenticated("sign_out_via_delete")).toBeTruthy();
  });

  it("allow sign out via post when sign_out_via provides only post", async () => {
    await signInBang("sign_out_via_post");
    await t.post(t.destroySignOutViaPostSessionPath());
    expect(await isAuthenticated("sign_out_via_post")).toBeFalsy();
  });

  it("do not allow sign out via get when sign_out_via provides only post", async () => {
    await signInBang("sign_out_via_post");
    await expect(t.get(t.destroySignOutViaDeleteSessionPath())).rejects.toThrow(
      ActionController.RoutingError,
    );
    expect(await isAuthenticated("sign_out_via_post")).toBeTruthy();
  });

  it("allow sign out via delete when sign_out_via provides delete and post", async () => {
    await signInBang("sign_out_via_delete_or_post");
    await t.delete(t.destroySignOutViaDeleteOrPostSessionPath());
    expect(await isAuthenticated("sign_out_via_delete_or_post")).toBeFalsy();
  });

  it("allow sign out via post when sign_out_via provides delete and post", async () => {
    await signInBang("sign_out_via_delete_or_post");
    await t.post(t.destroySignOutViaDeleteOrPostSessionPath());
    expect(await isAuthenticated("sign_out_via_delete_or_post")).toBeFalsy();
  });

  it("do not allow sign out via get when sign_out_via provides delete and post", async () => {
    await signInBang("sign_out_via_delete_or_post");
    await expect(t.get(t.destroySignOutViaDeleteOrPostSessionPath())).rejects.toThrow(
      ActionController.RoutingError,
    );
    expect(await isAuthenticated("sign_out_via_delete_or_post")).toBeTruthy();
  });
});

describe("DoubleAuthenticationRedirectTest", () => {
  it("signed in as user redirects when visiting user sign in page", async () => {
    await t.signInAsUser();
    await t.get(t.newUserSessionPath({ format: "html" }));
    t.assertRedirectedTo("/");
  });

  it("signed in as admin redirects when visiting admin sign in page", async () => {
    await t.signInAsAdmin();
    await t.get(t.newAdminSessionPath({ format: "html" }));
    t.assertRedirectedTo("/admin_area/home");
  });

  it("signed in as both user and admin redirects when visiting admin sign in page", async () => {
    await t.signInAsUser();
    await t.signInAsAdmin();
    await t.get(t.newUserSessionPath({ format: "html" }));
    t.assertRedirectedTo("/");
    await t.get(t.newAdminSessionPath({ format: "html" }));
    t.assertRedirectedTo("/admin_area/home");
  });
});

describe("DoubleSignOutRedirectTest", () => {
  it("sign out after already having signed out redirects to sign in", async () => {
    await t.signInAsUser();
    await t.post(t.destroySignOutViaDeleteOrPostSessionPath());

    await t.get(t.rootPath());
    expect(text()).toContain("Signed out successfully.");

    await t.post(t.destroySignOutViaDeleteOrPostSessionPath());

    await t.get(t.rootPath());
    expect(text()).toContain("Signed out successfully.");
  });
});
