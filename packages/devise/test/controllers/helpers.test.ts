import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import { rbObjIvarGet, rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { swap } from "../support/helpers.js";
import { ControllerTestCase } from "../support/http-method-compatibility.js";
import { Admin } from "../trails-app/app/active-record/admin.js";
import { User } from "../trails-app/app/active-record/user.js";
import { ApplicationController } from "../trails-app/app/controllers/application-controller.js";

type Controller = Record<string, (...args: unknown[]) => unknown> & {
  request: { env: Record<string, unknown>; isRespondTo?: unknown };
  session: {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
  };
  warden: unknown;
};

describe("ControllerAuthenticatableTest", () => {
  useDeviseSchema();

  class ControllerAuthenticatableTest extends ControllerTestCase {
    static {
      this.tests(ApplicationController);
    }
  }

  let controller: Controller;
  let rootPath: () => string;
  let adminRootPath: () => string;
  let mockWarden: object;

  const expects = <T extends Record<string, unknown>>(returns: T) => {
    const spies = Object.entries(returns).map(([mid, value]) => [mid, vi.fn(() => value)]);
    return Object.assign(mockWarden, Object.fromEntries(spies)) as Record<keyof T, Mock>;
  };
  const expectsRedirectTo = () => {
    const redirectTo = vi.fn();
    Object.defineProperty(controller, "redirectTo", { value: redirectTo });
    return redirectTo;
  };
  const groupScopes = ["user", "admin"];
  const en = () => I18n.locale();

  beforeEach(async ({ task }) => {
    const tc = new ControllerAuthenticatableTest(task.name) as ControllerAuthenticatableTest &
      Record<"rootPath" | "adminRootPath", () => string>;
    await tc.beforeSetup();
    tc.routes = Trails.application!.routes();
    rootPath = () => tc.rootPath();
    adminRootPath = () => tc.adminRootPath();
    controller = tc.controller as unknown as Controller;
    mockWarden = { clearStrategiesCacheBang: () => null, lockBang: () => null };
    controller.request.env["warden"] = mockWarden;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("provide access to warden instance", () => {
    expect(controller.warden).toEqual(mockWarden);
  });

  it("proxy signed_in?(scope) to authenticate?", async () => {
    const { isAuthenticate } = expects({ isAuthenticate: null });
    await controller.isSignedIn("my_scope");
    expect(isAuthenticate).toHaveBeenCalledWith({ scope: "my_scope" });
  });

  it("proxy signed_in?(nil) to authenticate?", async () => {
    const { isAuthenticate } = expects({ isAuthenticate: null });
    await controller.isSignedIn();
    Object.keys(Devise.mappings).forEach((scope) => {
      expect(isAuthenticate).toHaveBeenCalledWith({ scope });
    });
  });

  it("proxy [group]_signed_in? to authenticate? with each scope", async () => {
    const { isAuthenticate } = expects({ isAuthenticate: false });
    await controller.isCommenterSignedIn();
    for (const scope of groupScopes) expect(isAuthenticate).toHaveBeenCalledWith({ scope });
  });

  it("proxy current_user to authenticate with user scope", async () => {
    const { authenticate } = expects({ authenticate: null });
    await controller.currentUser();
    expect(authenticate).toHaveBeenCalledWith({ scope: "user" });
  });

  it("proxy current_admin to authenticate with admin scope", async () => {
    const { authenticate } = expects({ authenticate: null });
    await controller.currentAdmin();
    expect(authenticate).toHaveBeenCalledWith({ scope: "admin" });
  });

  it("proxy current_[group] to authenticate with each scope", async () => {
    const { authenticate } = expects({ authenticate: null });
    await controller.currentCommenter();
    for (const scope of groupScopes) expect(authenticate).toHaveBeenCalledWith({ scope });
  });

  it("proxy current_[plural_group] to authenticate with each scope", async () => {
    const { authenticate } = expects({ authenticate: null });
    await controller.currentCommenters();
    for (const scope of groupScopes) expect(authenticate).toHaveBeenCalledWith({ scope });
  });

  it("proxy current_publisher_account to authenticate with namespaced publisher account scope", async () => {
    const { authenticate } = expects({ authenticate: null });
    await controller.currentPublisherAccount();
    expect(authenticate).toHaveBeenCalledWith({ scope: "publisher_account" });
  });

  it("proxy authenticate_user! to authenticate with user scope", async () => {
    const { authenticateBang } = expects({ authenticateBang: null });
    await controller.authenticateUserBang();
    expect(authenticateBang).toHaveBeenCalledWith({ scope: "user", locale: en() });
  });

  it("proxy authenticate_user! options to authenticate with user scope", async () => {
    const { authenticateBang } = expects({ authenticateBang: null });
    await controller.authenticateUserBang({ recall: "foo" });
    expect(authenticateBang).toHaveBeenCalledWith({ scope: "user", recall: "foo", locale: en() });
  });

  it("proxy authenticate_admin! to authenticate with admin scope", async () => {
    const { authenticateBang } = expects({ authenticateBang: null });
    await controller.authenticateAdminBang();
    expect(authenticateBang).toHaveBeenCalledWith({ scope: "admin", locale: en() });
  });

  it("proxy authenticate_[group]! to authenticate!? with each scope", async () => {
    const authenticated = vi.fn();
    const { isAuthenticate, authenticateBang } = expects({
      isAuthenticate: false,
      authenticateBang: null,
    });
    authenticateBang.mockImplementation((opts: object) => authenticated({ ...opts }));
    await controller.authenticateCommenterBang();
    for (const scope of groupScopes) {
      expect(authenticated).toHaveBeenCalledWith({ scope, locale: en() });
    }
    for (const scope of groupScopes) expect(isAuthenticate).toHaveBeenCalledWith({ scope });
  });

  it("proxy authenticate_publisher_account! to authenticate with namespaced publisher account scope", async () => {
    const { authenticateBang } = expects({ authenticateBang: null });
    await controller.authenticatePublisherAccountBang();
    expect(authenticateBang).toHaveBeenCalledWith({ scope: "publisher_account", locale: en() });
  });

  it("proxy user_signed_in? to authenticate with user scope", async () => {
    const { authenticate } = expects({ authenticate: "user" });
    expect(await controller.isUserSignedIn()).toBeTruthy();
    expect(authenticate).toHaveBeenCalledWith({ scope: "user" });
  });

  it("proxy admin_signed_in? to authenticatewith admin scope", async () => {
    const { authenticate } = expects({ authenticate: null });
    expect(await controller.isAdminSignedIn()).toBeFalsy();
    expect(authenticate).toHaveBeenCalledWith({ scope: "admin" });
  });

  it("proxy publisher_account_signed_in? to authenticate with namespaced publisher account scope", async () => {
    const { authenticate } = expects({ authenticate: null });
    await controller.isPublisherAccountSignedIn();
    expect(authenticate).toHaveBeenCalledWith({ scope: "publisher_account" });
  });

  it("proxy user_session to session scope in warden", async () => {
    const { authenticate, session } = expects({ authenticate: true, session: {} });
    await controller.userSession();
    expect(authenticate).toHaveBeenCalledWith({ scope: "user" });
    expect(session).toHaveBeenCalledWith("user");
  });

  it("proxy admin_session to session scope in warden", async () => {
    const { authenticate, session } = expects({ authenticate: true, session: {} });
    await controller.adminSession();
    expect(authenticate).toHaveBeenCalledWith({ scope: "admin" });
    expect(session).toHaveBeenCalledWith("admin");
  });

  it("proxy publisher_account_session from namespaced scope to session scope in warden", async () => {
    const { authenticate, session } = expects({ authenticate: true, session: {} });
    await controller.publisherAccountSession();
    expect(authenticate).toHaveBeenCalledWith({ scope: "publisher_account" });
    expect(session).toHaveBeenCalledWith("publisher_account");
  });

  it("sign in proxy to set_user on warden", async () => {
    const user = new User();
    const { user: wardenUser, setUser } = expects({ user: null, setUser: true });
    await controller.signIn("user", user);
    expect(wardenUser).toHaveBeenCalledOnce();
    expect(setUser).toHaveBeenCalledWith(user, { scope: "user" });
  });

  it("sign in accepts a resource as argument", async () => {
    const user = new User();
    const { user: wardenUser, setUser } = expects({ user: null, setUser: true });
    await controller.signIn(user);
    expect(wardenUser).toHaveBeenCalledOnce();
    expect(setUser).toHaveBeenCalledWith(user, { scope: "user" });
  });

  it("does not sign in again if the user is already in", async () => {
    const user = new User();
    const { user: wardenUser, setUser } = expects({ user: user, setUser: null });
    expect(await controller.signIn(user)).toBeTruthy();
    expect(wardenUser).toHaveBeenCalledOnce();
    expect(setUser).not.toHaveBeenCalled();
  });

  it("sign in again when the user is already in only if force is given", async () => {
    const user = new User();
    const { user: wardenUser, setUser } = expects({ user: user, setUser: true });
    await controller.signIn(user, { force: true });
    expect(wardenUser).toHaveBeenCalledOnce();
    expect(setUser).toHaveBeenCalledWith(user, { scope: "user" });
  });

  it("bypass the sign in", async () => {
    const user = new User();
    const serializer = { store: vi.fn() };
    const { sessionSerializer } = expects({ sessionSerializer: serializer });
    await controller.bypassSignIn(user);
    expect(sessionSerializer).toHaveBeenCalledOnce();
    expect(serializer.store).toHaveBeenCalledWith(user, "user");
  });

  it("sign out clears up any signed in user from all scopes", async () => {
    const user = new User();
    const { user: wardenUser, logout } = expects({ user: null, logout: true });
    rbObjIvarSet(controller, "@current_user", user);
    rbObjIvarSet(controller, "@current_admin", user);
    await controller.signOut();
    expect(wardenUser).toHaveBeenCalledTimes(Object.keys(Devise.mappings).length);
    expect(logout).toHaveBeenCalledWith();
    expect(rbObjIvarGet(controller, "@current_user")).toBeNull();
    expect(rbObjIvarGet(controller, "@current_admin")).toBeNull();
  });

  it("sign out logs out and clears up any signed in user by scope", async () => {
    const user = new User();
    const {
      user: wardenUser,
      logout,
      clearStrategiesCacheBang,
    } = expects({ user: user, logout: true, clearStrategiesCacheBang: true });
    rbObjIvarSet(controller, "@current_user", user);
    await controller.signOut("user");
    expect(wardenUser).toHaveBeenCalledWith({ scope: "user", runCallbacks: false });
    expect(logout).toHaveBeenCalledWith("user");
    expect(clearStrategiesCacheBang).toHaveBeenCalledWith({ scope: "user" });
    expect(rbObjIvarGet(controller, "@current_user")).toBeNull();
  });

  it("sign out accepts a resource as argument", async () => {
    const {
      user: wardenUser,
      logout,
      clearStrategiesCacheBang,
    } = expects({ user: true, logout: true, clearStrategiesCacheBang: true });
    await controller.signOut(new User());
    expect(wardenUser).toHaveBeenCalledWith({ scope: "user", runCallbacks: false });
    expect(logout).toHaveBeenCalledWith("user");
    expect(clearStrategiesCacheBang).toHaveBeenCalledWith({ scope: "user" });
  });

  it("sign out without args proxy to sign out all scopes", async () => {
    const {
      user: wardenUser,
      logout,
      clearStrategiesCacheBang,
    } = expects({ user: null, logout: true, clearStrategiesCacheBang: true });
    await controller.signOut();
    expect(wardenUser).toHaveBeenCalledTimes(Object.keys(Devise.mappings).length);
    expect(logout).toHaveBeenCalledWith();
    expect(clearStrategiesCacheBang).toHaveBeenCalledWith();
  });

  it("sign out everybody proxy to logout on warden", async () => {
    const { user: wardenUser, logout } = expects({ user: null, logout: true });
    await controller.signOutAllScopes();
    expect(wardenUser).toHaveBeenCalledTimes(Object.keys(Devise.mappings).length);
    expect(logout).toHaveBeenCalledWith();
  });

  it("stored location for returns the location for a given scope", async () => {
    expect(await controller.storedLocationFor("user")).toBeNil();
    await controller.session.set("user_return_to", "/foo.bar");
    expect(await controller.storedLocationFor("user")).toEqual("/foo.bar");
  });

  it("stored location for accepts a resource as argument", async () => {
    expect(await controller.storedLocationFor("user")).toBeNil();
    await controller.session.set("user_return_to", "/foo.bar");
    expect(await controller.storedLocationFor(new User())).toEqual("/foo.bar");
  });

  it("stored location cleans information after reading", async () => {
    await controller.session.set("user_return_to", "/foo.bar");
    expect(await controller.storedLocationFor("user")).toEqual("/foo.bar");
    expect(await controller.session.get("user_return_to")).toBeNil();
  });

  it("store location for stores a location to redirect back to", async () => {
    expect(await controller.storedLocationFor("user")).toBeNil();
    await controller.storeLocationFor("user", "/foo.bar");
    expect(await controller.storedLocationFor("user")).toEqual("/foo.bar");
  });

  it("store bad location for does not store a location to redirect back to", async () => {
    const badLocations = [
      '/foo.bar">Carry',
      "http://[invalid",
      "javascript:alert(1)",
      "mailto:foo@example.com",
      null,
    ];

    for (const location of badLocations) {
      await controller.storeLocationFor("user", location);
      expect(
        await controller.storedLocationFor("user"),
        `expected bad location ${location} to not be stored`,
      ).toBeNil();
    }
  });

  it("store location for accepts a resource as argument", async () => {
    await controller.storeLocationFor(new User(), "/foo.bar");
    expect(await controller.storedLocationFor(new User())).toEqual("/foo.bar");
  });

  it("store location for stores paths", async () => {
    await controller.storeLocationFor("user", "//host/foo.bar");
    expect(await controller.storedLocationFor("user")).toEqual("/foo.bar");
    await controller.storeLocationFor("user", "///foo.bar");
    expect(await controller.storedLocationFor("user")).toEqual("/foo.bar");
  });

  it("store location for stores query string", async () => {
    await controller.storeLocationFor("user", "/foo?bar=baz");
    expect(await controller.storedLocationFor("user")).toEqual("/foo?bar=baz");
  });

  it("store location for stores fragments", async () => {
    await controller.storeLocationFor("user", "/foo#bar");
    expect(await controller.storedLocationFor("user")).toEqual("/foo#bar");
  });

  it("after sign in path defaults to root path if none by was specified for the given scope", async () => {
    expect(await controller.afterSignInPathFor("user")).toEqual(rootPath());
  });

  it("after sign in path defaults to the scoped root path", async () => {
    expect(await controller.afterSignInPathFor("admin")).toEqual(adminRootPath());
  });

  it("after sign out path defaults to the root path", () => {
    expect(controller.afterSignOutPathFor("admin")).toEqual(rootPath());
    expect(controller.afterSignOutPathFor("user")).toEqual(rootPath());
  });

  it("sign in and redirect uses the stored location", async () => {
    const user = new User();
    await controller.session.set("user_return_to", "/foo.bar");
    const { user: wardenUser, setUser } = expects({ user: null, setUser: true });
    const redirectTo = expectsRedirectTo();
    await controller.signInAndRedirect(user);
    expect(wardenUser).toHaveBeenCalledWith("user");
    expect(setUser).toHaveBeenCalledWith(user, { scope: "user" });
    expect(redirectTo).toHaveBeenCalledWith("/foo.bar");
  });

  it("sign in and redirect uses the configured after sign in path", async () => {
    const admin = new Admin();
    const { user: wardenUser, setUser } = expects({ user: null, setUser: true });
    const redirectTo = expectsRedirectTo();
    await controller.signInAndRedirect(admin);
    expect(wardenUser).toHaveBeenCalledWith("admin");
    expect(setUser).toHaveBeenCalledWith(admin, { scope: "admin" });
    expect(redirectTo).toHaveBeenCalledWith(adminRootPath());
  });

  it("sign in and redirect does not sign in again if user is already signed", async () => {
    const admin = new Admin();
    const { user: wardenUser, setUser } = expects({ user: admin, setUser: null });
    const redirectTo = expectsRedirectTo();
    await controller.signInAndRedirect(admin);
    expect(wardenUser).toHaveBeenCalledWith("admin");
    expect(setUser).not.toHaveBeenCalled();
    expect(redirectTo).toHaveBeenCalledWith(adminRootPath());
  });

  it("sign out and redirect uses the configured after sign out path when signing out only the current scope", async () => {
    await swap(Devise, { signOutAllScopes: false }, async () => {
      const {
        user: wardenUser,
        logout,
        clearStrategiesCacheBang,
      } = expects({ user: true, logout: true, clearStrategiesCacheBang: true });
      const redirectTo = expectsRedirectTo();
      Object.defineProperty(controller, "afterSignOutPathFor", { value: () => adminRootPath() });
      await controller.signOutAndRedirect("admin");
      expect(wardenUser).toHaveBeenCalledWith({ scope: "admin", runCallbacks: false });
      expect(logout).toHaveBeenCalledWith("admin");
      expect(clearStrategiesCacheBang).toHaveBeenCalledWith({ scope: "admin" });
      expect(redirectTo).toHaveBeenCalledWith(adminRootPath());
    });
  });

  it("sign out and redirect uses the configured after sign out path when signing out all scopes", async () => {
    await swap(Devise, { signOutAllScopes: true }, async () => {
      const {
        user: wardenUser,
        logout,
        clearStrategiesCacheBang,
      } = expects({ user: null, logout: true, clearStrategiesCacheBang: true });
      const redirectTo = expectsRedirectTo();
      Object.defineProperty(controller, "afterSignOutPathFor", { value: () => adminRootPath() });
      await controller.signOutAndRedirect("admin");
      expect(wardenUser).toHaveBeenCalledTimes(Object.keys(Devise.mappings).length);
      expect(logout).toHaveBeenCalledWith();
      expect(clearStrategiesCacheBang).toHaveBeenCalledWith();
      expect(redirectTo).toHaveBeenCalledWith(adminRootPath());
    });
  });

  it("is_flashing_format? depends on is_navigation_format?", () => {
    const isNavigationalFormat = vi.fn(() => true);
    Object.defineProperty(controller, "isNavigationalFormat", { value: isNavigationalFormat });
    expect(controller.isFlashingFormat()).toBeTruthy();
    expect(isNavigationalFormat).toHaveBeenCalledOnce();
  });

  it("is_flashing_format? is guarded against flash (middleware) not being loaded", () => {
    const isRespondTo = vi.fn(() => false);
    Object.defineProperty(controller.request, "isRespondTo", { value: isRespondTo });
    expect(controller.isFlashingFormat()).toBeFalsy();
    expect(isRespondTo).toHaveBeenCalledWith("flash");
  });

  it("is not a devise controller", () => {
    expect(controller.isDeviseController()).toBeFalsy();
  });
});
