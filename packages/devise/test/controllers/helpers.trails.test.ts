import { beforeAll, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import { extend, include } from "@blazetrails/ruby-compat/include";
import { rbModRemoveMethod } from "@blazetrails/ruby-compat/object";
import "../test-helper.js";
import { Devise, Helpers, MissingWarden } from "../../lib/index.js";
import { ClassMethods } from "../../lib/controllers/helpers.js";
import { swap } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";

type Call = unknown[];
type Controller = Record<string, (...args: unknown[]) => unknown> & {
  request: { env: Record<string, unknown>; format(): unknown };
  session: Map<string, unknown>;
  redirected: unknown[];
  warden: unknown;
  _currentUser?: unknown;
  _currentAdmin?: unknown;
};

function mockWarden(answers: Record<string, unknown> = {}) {
  const calls: Call[] = [];
  const answer = (name: string, ...args: unknown[]) => {
    calls.push([name, ...args]);
    const value = answers[name];
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown)(...args) : value;
  };
  return {
    calls,
    warden: {
      authenticate: async (opts: unknown) => answer("authenticate", { ...(opts as object) }),
      authenticateBang: async (opts: unknown) =>
        answer("authenticateBang", { ...(opts as object) }),
      isAuthenticate: async (opts: unknown) => answer("isAuthenticate", opts),
      session: async (scope: unknown) => answer("session", scope),
      user: async (opts: unknown) => answer("user", opts),
      setUser: async (resource: unknown, opts: unknown) => answer("setUser", resource, opts),
      logout: async (...scopes: unknown[]) => answer("logout", ...scopes),
      clearStrategiesCacheBang: (opts?: unknown) => answer("clearStrategiesCacheBang", opts),
      lockBang: () => answer("lockBang"),
    },
  };
}

function build(
  answers: Record<string, unknown> = {},
  { devise = false, format = ":html", members = {} } = {},
) {
  const { warden, calls } = mockWarden(answers);
  const helperMethods: string[] = [];
  class Parent {
    static helperMethod(...methods: string[]): void {
      helperMethods.push(...methods);
    }
    async handleUnverifiedRequest(): Promise<void> {
      calls.push(["super handleUnverifiedRequest"]);
    }
  }
  class ApplicationController extends Parent {
    request = {
      env: { warden } as Record<string, unknown>,
      format: () => (format == null ? null : { ref: () => format }),
    };
    redirected: unknown[] = [];
    store = new Map<string, unknown>();
    session = {
      keys: async () => [...this.store.keys()],
      get: async (key: string) => this.store.get(key) ?? null,
      set: async (key: string, value: unknown) => void this.store.set(key, value),
      delete: async (key: string) => {
        const value = this.store.get(key) ?? null;
        this.store.delete(key);
        return value;
      },
    };
    isDeviseController(): boolean {
      return devise;
    }
    async redirectTo(options: unknown): Promise<unknown> {
      this.redirected.push(options);
      return options;
    }
  }
  Object.assign(ApplicationController.prototype, members);
  include(ApplicationController, Helpers);
  extend(ApplicationController, ClassMethods);
  return {
    calls,
    helperMethods,
    klass: ApplicationController as unknown as {
      deviseGroup(name: string, opts: { contains: string[] }): void;
    },
    controller: new ApplicationController() as unknown as Controller & {
      store: Map<string, unknown>;
    },
  };
}

describe("Devise::Controllers::Helpers", () => {
  beforeAll(() => Devise.mappings);

  it("registers warden, signed_in? and devise_controller? as helper methods when included", () => {
    expect(build().helperMethods).toEqual(["warden", "isSignedIn", "isDeviseController"]);
  });

  it("provides access to the warden instance and raises without one", () => {
    const { controller } = build();
    expect(controller.warden).toBe(controller.request.env.warden);
    delete controller.request.env.warden;
    expect(() => controller.warden).toThrow(MissingWarden);
    expect(() => controller.warden).toThrow(
      /^Devise could not find the `Warden::Proxy` instance on your request environment\.\n/,
    );
  });

  it("defines the four helpers of every mapping", () => {
    for (const name of [
      "authenticateUserBang",
      "isUserSignedIn",
      "currentUser",
      "userSession",
      "authenticatePublisherAccountBang",
      "isPublisherAccountSignedIn",
      "currentPublisherAccount",
      "publisherAccountSession",
    ]) {
      expect(typeof (Helpers.prototype as unknown as Record<string, unknown>)[name]).toBe(
        "function",
      );
    }
  });

  it("proxies authenticate_user! to authenticate! with the scope and locale", async () => {
    const { controller, calls } = build();
    await controller.authenticateUserBang();
    await controller.authenticateAdminBang({ recall: "foo" });
    await controller.authenticatePublisherAccountBang();
    expect(calls).toEqual([
      ["authenticateBang", { scope: "user", locale: I18n.locale() }],
      ["authenticateBang", { scope: "admin", recall: "foo", locale: I18n.locale() }],
      ["authenticateBang", { scope: "publisher_account", locale: I18n.locale() }],
    ]);
  });

  it("skips authenticate_user! on a devise controller unless forced", async () => {
    const { controller, calls } = build({}, { devise: true });
    await controller.authenticateUserBang();
    expect(calls).toEqual([]);
    await controller.authenticateUserBang({ force: true });
    expect(calls).toEqual([["authenticateBang", { scope: "user", locale: I18n.locale() }]]);
  });

  it("memoizes current_user and answers user_signed_in? from it", async () => {
    const { controller, calls } = build({ authenticate: "user" });
    expect(await controller.currentUser()).toBe("user");
    expect(await controller.currentUser()).toBe("user");
    expect(await controller.isUserSignedIn()).toBe(true);
    expect(controller._currentUser).toBe("user");
    expect(calls).toEqual([["authenticate", { scope: "user" }]]);
  });

  it("answers admin_signed_in? false without a current admin", async () => {
    const { controller, calls } = build({ authenticate: null });
    expect(await controller.isAdminSignedIn()).toBe(false);
    expect(calls).toEqual([["authenticate", { scope: "admin" }]]);
  });

  it("proxies user_session to the warden session of a signed in scope only", async () => {
    const session = {};
    const signedIn = build({ authenticate: true, session });
    expect(await signedIn.controller.userSession()).toBe(session);
    expect(signedIn.calls).toEqual([
      ["authenticate", { scope: "user" }],
      ["session", "user"],
    ]);
    const signedOut = build({ authenticate: null });
    expect(await signedOut.controller.adminSession()).toBeNull();
    expect(signedOut.calls).toEqual([["authenticate", { scope: "admin" }]]);
  });

  it("define_helpers defines a mapping's helpers on the module and its includers", async () => {
    const { controller, calls } = build({ authenticate: "blogger", session: {} });
    const names = [
      "authenticateBloggerBang",
      "isBloggerSignedIn",
      "currentBlogger",
      "bloggerSession",
    ];
    try {
      Helpers.defineHelpers({ name: "blogger" } as never);
      expect(await controller.currentBlogger()).toBe("blogger");
      expect(await controller.isBloggerSignedIn()).toBe(true);
      expect(await controller.bloggerSession()).toEqual({});
      expect(calls).toEqual([
        ["authenticate", { scope: "blogger" }],
        ["session", "blogger"],
      ]);
    } finally {
      rbModRemoveMethod(Helpers, ...names);
    }
    expect(controller.currentBlogger).toBeUndefined();
  });

  it("allow_params_authentication! flags the request env", () => {
    const { controller } = build();
    expect(controller.allowParamsAuthenticationBang()).toBe(true);
    expect(controller.request.env["devise.allow_params_authentication"]).toBe(true);
  });

  it("reads the request format ref once and tests it against the navigational formats", async () => {
    expect(build({}, { format: ":html" }).controller.isNavigationalFormat()).toBe(true);
    expect(build({}, { format: ":xml" }).controller.isNavigationalFormat()).toBe(false);
    const { controller } = build({}, { format: ":json" });
    expect(controller.requestFormat()).toBe(":json");
    controller.request.format = () => ({ ref: () => ":html" });
    expect(controller.requestFormat()).toBe(":json");
    await swap(Devise, { navigationalFormats: [":json"] }, () => {
      expect(controller.isNavigationalFormat()).toBe(true);
    });
  });

  it("is_flashing_format? needs a flash on the request and a navigational format", () => {
    const { controller } = build();
    expect(controller.isFlashingFormat()).toBe(false);
    (controller.request as unknown as { flash: unknown }).flash = {};
    expect(controller.isFlashingFormat()).toBe(true);
    const xml = build({}, { format: ":xml" }).controller;
    (xml.request as unknown as { flash: unknown }).flash = {};
    expect(xml.isFlashingFormat()).toBe(false);
  });
});

describe("Devise::Controllers::Helpers paths and redirects", () => {
  it("signed_in_root_path prefers the scope's root, then the context's, then '/'", () => {
    expect(build().controller.signedInRootPath("user")).toBe("/");
    expect(
      build({}, { members: { rootPath: () => "/root" } }).controller.signedInRootPath("user"),
    ).toBe("/root");
    expect(
      build(
        {},
        { members: { rootPath: () => "/root", adminRootPath: () => "/admin_root" } },
      ).controller.signedInRootPath("admin"),
    ).toBe("/admin_root");
    expect(
      build({}, { members: { rootPath: () => "/root" } }).controller.signedInRootPath(new User()),
    ).toBe("/root");
  });

  it("signed_in_root_path and after_sign_out_path_for go through the mapping's router", () => {
    const fakeEngine = { rootPath: () => "/engine", userOnEngineRootPath: () => "/engine/home" };
    const members = { rootPath: () => "/root", fakeEngine: () => fakeEngine };
    expect(build({}, { members }).controller.signedInRootPath("user_on_engine")).toBe(
      "/engine/home",
    );
    expect(build({}, { members }).controller.afterSignOutPathFor("user_on_engine")).toBe("/engine");
    const bare = { fakeEngine: () => ({}), rootPath: () => "/root" };
    expect(build({}, { members: bare }).controller.signedInRootPath("user_on_engine")).toBe(
      "/root",
    );
    expect(build({}, { members: bare }).controller.afterSignOutPathFor("user_on_engine")).toBe("/");
  });

  it("after_sign_in_path_for prefers the stored location", async () => {
    const { controller } = build({}, { members: { rootPath: () => "/root" } });
    expect(await controller.afterSignInPathFor("user")).toBe("/root");
    controller.store.set("user_return_to", "/foo.bar");
    expect(await controller.afterSignInPathFor("user")).toBe("/foo.bar");
    expect(controller.store.size).toBe(0);
  });

  it("after_sign_out_path_for answers the root path or '/'", () => {
    expect(build().controller.afterSignOutPathFor("user")).toBe("/");
    expect(
      build({}, { members: { rootPath: () => "/root" } }).controller.afterSignOutPathFor("user"),
    ).toBe("/root");
  });

  it("sign_in_and_redirect signs the resource in and redirects to its after sign in path", async () => {
    const user = new User();
    const { controller, calls } = build({ user: null, setUser: true });
    controller.store.set("user_return_to", "/back");
    await controller.signInAndRedirect("admin", user, { bypass: true });
    expect(calls).toEqual([
      ["user", "admin"],
      ["setUser", user, { bypass: true, scope: "admin" }],
    ]);
    expect(controller.redirected).toEqual(["/back"]);
  });

  it("sign_out_and_redirect signs out every scope by default", async () => {
    const { controller, calls } = build({ user: null }, { members: { rootPath: () => "/root" } });
    controller._currentUser = "user";
    await controller.signOutAndRedirect("user");
    expect(calls.filter(([name]) => name === "logout")).toEqual([["logout"]]);
    expect(calls.at(-1)).toEqual(["lockBang"]);
    expect(controller._currentUser).toBeNull();
    expect(controller._currentAdmin).toBeNull();
    expect(controller.redirected).toEqual(["/root"]);
  });

  it("sign_out_and_redirect signs out only the scope without sign_out_all_scopes", async () => {
    await swap(Devise, { signOutAllScopes: false }, async () => {
      const { controller, calls } = build({ user: "user" });
      await controller.signOutAndRedirect("admin");
      expect(calls).toEqual([
        ["user", { scope: "admin", runCallbacks: false }],
        ["logout", "admin"],
        ["clearStrategiesCacheBang", { scope: "admin" }],
      ]);
      expect(controller.redirected).toEqual(["/"]);
    });
  });

  it("handle_unverified_request calls super, skips storage and signs every scope out unlocked", async () => {
    const { controller, calls } = build({ user: null });
    await controller.handleUnverifiedRequest();
    expect(calls[0]).toEqual(["super handleUnverifiedRequest"]);
    expect(controller.request.env["devise.skip_storage"]).toBe(true);
    expect(calls.map(([name]) => name)).toContain("logout");
    expect(calls.map(([name]) => name)).not.toContain("lockBang");
  });

  it("expire_data_after_sign_out! clears the memoized users and the devise session keys", async () => {
    const { controller } = build();
    controller._currentUser = "user";
    controller.store.set("devise.failure", 1);
    controller.store.set("other", 2);
    await controller.expireDataAfterSignOutBang();
    expect(controller._currentUser).toBeNull();
    expect([...controller.store.keys()]).toEqual(["other"]);
  });
});

describe("Devise::Controllers::Helpers::ClassMethods", () => {
  function group(answers: Record<string, unknown> = {}, options = {}) {
    const built = build(answers, options);
    built.klass.deviseGroup("commenter", { contains: ["user", "admin"] });
    return built;
  }

  it("devise_group registers its helpers as helper methods", () => {
    expect(group().helperMethods.slice(3)).toEqual([
      "currentCommenter",
      "currentCommenters",
      "isCommenterSignedIn",
    ]);
  });

  it("proxies [group]_signed_in? to authenticate? with each scope", async () => {
    const { controller, calls } = group({ isAuthenticate: false });
    expect(await controller.isCommenterSignedIn()).toBe(false);
    expect(calls).toEqual([
      ["isAuthenticate", { scope: "user" }],
      ["isAuthenticate", { scope: "admin" }],
    ]);
    const signedIn = group({ isAuthenticate: true });
    expect(await signedIn.controller.isCommenterSignedIn()).toBe(true);
    expect(signedIn.calls).toEqual([["isAuthenticate", { scope: "user" }]]);
  });

  it("proxies current_[group] to authenticate with each scope, favorite first", async () => {
    const { controller, calls } = group({
      authenticate: ({ scope }: { scope: string }) => (scope === "user" ? "user" : null),
    });
    expect(await controller.currentCommenter()).toBe("user");
    expect(await controller.currentCommenter("admin")).toBe("user");
    expect(calls).toEqual([
      ["authenticate", { scope: "user" }],
      ["authenticate", { scope: "admin" }],
      ["authenticate", { scope: "user" }],
    ]);
    expect(await group({ authenticate: null }).controller.currentCommenter()).toBeNull();
  });

  it("current_[group] puts nil first for a favorite outside the group", async () => {
    const { controller, calls } = group({ authenticate: null });
    expect(await controller.currentCommenter("publisher")).toBeNull();
    expect(calls).toEqual([
      ["authenticate", { scope: null }],
      ["authenticate", { scope: "user" }],
      ["authenticate", { scope: "admin" }],
    ]);
  });

  it("proxies current_[plural_group] to authenticate with each scope and compacts", async () => {
    const { controller, calls } = group({
      authenticate: ({ scope }: { scope: string }) => (scope === "admin" ? "admin" : null),
    });
    expect(await controller.currentCommenters()).toEqual(["admin"]);
    expect(calls).toEqual([
      ["authenticate", { scope: "user" }],
      ["authenticate", { scope: "admin" }],
    ]);
  });

  it("proxies authenticate_[group]! to authenticate! with each scope unless signed in", async () => {
    const { controller, calls } = group({ isAuthenticate: false });
    await controller.authenticateCommenterBang("admin", { recall: "foo" });
    expect(calls.slice(2)).toEqual([
      ["authenticateBang", { scope: "admin", recall: "foo", locale: I18n.locale() }],
      ["authenticateBang", { scope: "user", recall: "foo", locale: I18n.locale() }],
    ]);
    const signedIn = group({ isAuthenticate: true });
    await signedIn.controller.authenticateCommenterBang();
    expect(signedIn.calls).toEqual([["isAuthenticate", { scope: "user" }]]);
  });

  it("log_process_action defaults the status to 401 unless an exception was raised", () => {
    const seen: unknown[] = [];
    class Parent {
      static logProcessAction(payload: unknown): unknown {
        seen.push({ ...(payload as object) });
        return ["super"];
      }
    }
    class Child extends Parent {}
    extend(Child, ClassMethods);
    const logProcessAction = (payload: Record<string, unknown>) => Child.logProcessAction(payload);
    expect(logProcessAction({})).toEqual(["super"]);
    logProcessAction({ status: 200 });
    logProcessAction({ exception: ["E", "m"] });
    expect(seen).toEqual([{ status: 401 }, { status: 200 }, { exception: ["E", "m"] }]);
  });
});
