import { beforeAll, describe, expect, it, vi } from "vitest";
import { RouteSet } from "@blazetrails/actionpack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { Trails } from "@blazetrails/trailties";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { swap } from "../support/helpers.js";

beforeAll(() => Devise.mappings);

interface Constraints {
  constraints: unknown[];
  matches(req: unknown): boolean | Promise<boolean>;
}

interface Route {
  verb: string;
  path: { spec: unknown };
  defaults: Record<string, unknown>;
  constraints: Record<string, unknown>;
  app: Constraints;
}

function routes(): RouteSet {
  return Trails.application!.routes();
}

function named(name: string): Route {
  return routes().namedRoutes.get(name) as unknown as Route;
}

function line(name: string): string {
  const route = named(name);
  return `${route.verb} ${String(route.path.spec)} ${route.defaults.controller}#${route.defaults.action}`;
}

function verbs(path: string): string[] {
  return (routes().routes().routes as unknown as Route[])
    .filter((route) => String(route.path.spec) === path)
    .map((route) => `${route.verb} ${route.defaults.action}`);
}

function warden(answers: Record<string, unknown>) {
  const calls: unknown[][] = [];
  return {
    calls,
    env: {
      warden: {
        async authenticateBang(opts: unknown) {
          calls.push(["authenticateBang", opts]);
          return answers.authenticateBang;
        },
        async isAuthenticate(opts: unknown) {
          calls.push(["isAuthenticate", opts]);
          return answers.isAuthenticate;
        },
        async user(scope: unknown) {
          calls.push(["user", scope]);
          return answers.user;
        },
      },
    } as Record<string, unknown>,
  };
}

function matches(name: string, env: Record<string, unknown>): boolean | Promise<boolean> {
  return named(name).app.matches({ env, pathParameters: {} });
}

describe("devise_for", () => {
  it("draws each used route of a mapping under its path", () => {
    expect(line("new_user_session")).toBe("GET /users/sign-in(.:format) devise/sessions#new");
    expect(line("user_session")).toBe("POST /users/sign-in(.:format) devise/sessions#create");
    expect(line("destroy_user_session")).toBe(
      "DELETE /users/sign-out(.:format) devise/sessions#destroy",
    );
    expect(line("new_user_password")).toBe(
      "GET /users/password/new(.:format) devise/passwords#new",
    );
    expect(line("edit_user_password")).toBe(
      "GET /users/password/edit(.:format) devise/passwords#edit",
    );
    expect(line("cancel_user_registration")).toBe(
      "GET /users/cancel(.:format) devise/registrations#cancel",
    );
    expect(line("new_user_registration")).toBe(
      "GET /users/sign-up(.:format) devise/registrations#new",
    );
    expect(line("edit_user_registration")).toBe(
      "GET /users/edit(.:format) devise/registrations#edit",
    );
    expect(line("new_user_confirmation")).toBe(
      "GET /users/confirmation/new(.:format) devise/confirmations#new",
    );
    expect(line("user_confirmation")).toBe(
      "GET /users/confirmation(.:format) devise/confirmations#show",
    );
    expect(line("new_user_unlock")).toBe("GET /users/unlock/new(.:format) devise/unlocks#new");
    expect(line("user_unlock")).toBe("GET /users/unlock(.:format) devise/unlocks#show");
  });

  it("draws every verb of a resource route", () => {
    expect(verbs("/users/password(.:format)")).toEqual([
      "PATCH update",
      "PUT update",
      "POST create",
    ]);
    expect(verbs("/users(.:format)")).toEqual([
      "GET index",
      "PATCH update",
      "PUT update",
      "DELETE destroy",
      "POST create",
    ]);
    expect(verbs("/users/confirmation(.:format)")).toEqual(["GET show", "POST create"]);
    expect(verbs("/users/unlock(.:format)")).toEqual(["GET show", "POST create"]);
  });

  it("honors path, as, controllers, only and skip", () => {
    expect(line("new_custom_user_registration")).toBe(
      "GET /custom/sign-up(.:format) custom/registrations#new",
    );
    expect(named("new_custom_user_session")).toBeUndefined();
    expect(line("new_admin_session")).toBe("GET /admin_area/sign-in(.:format) admins/sessions#new");
    expect(line("new_admin_password")).toBe("GET /anywhere(.:format) foo#bar");
    expect(line("new_reader_password")).toBe(
      "GET /reader/password/new(.:format) devise/passwords#new",
    );
    expect(named("new_reader_session")).toBeUndefined();
    expect(named("new_skip_admin_session")).toBeUndefined();
    expect(Devise.mappings.skip_admin.usedRoutes).toEqual([]);
  });

  it("drops the format segment under format: false", () => {
    expect(line("new_htmlonly_admin_session")).toBe(
      "GET /htmlonly_admin/sign-in devise/sessions#new",
    );
    expect(line("htmlonly_user_confirmation")).toBe(
      "GET /htmlonly_users/confirmation devise/confirmations#show",
    );
    expect(named("new_htmlonly_admin_confirmation")).toBeUndefined();
  });

  it("reads path, module and path names from the enclosing scope", () => {
    expect(line("new_publisher_account_session")).toBe(
      "GET /publisher/accounts/get_in(.:format) publisher/sessions#new",
    );
    expect(line("destroy_publisher_account_session")).toBe(
      "DELETE /publisher/accounts/get_out(.:format) publisher/sessions#destroy",
    );
    expect(line("new_manager_session")).toBe(
      "GET /:locale/accounts/login(.:format) devise/sessions#new",
    );
    expect(line("edit_manager_registration")).toBe(
      "GET /:locale/accounts/management/edit/profile(.:format) devise/registrations#edit",
    );
    expect(line("cancel_manager_registration")).toBe(
      "GET /:locale/accounts/management/giveup(.:format) devise/registrations#cancel",
    );
    expect(line("new_manager_confirmation")).toBe(
      "GET /:locale/accounts/verification/new(.:format) devise/confirmations#new",
    );
  });

  it("draws sign out with the mapping's sign_out_via", () => {
    expect(verbs("/sign_out_via/deletes/sign-out(.:format)")).toEqual(["DELETE destroy"]);
    expect(verbs("/sign_out_via/posts/sign-out(.:format)")).toEqual(["POST destroy"]);
    expect(verbs("/sign_out_via/gets/sign-out(.:format)")).toEqual(["GET destroy"]);
    expect(verbs("/sign_out_via/delete_or_posts/sign-out(.:format)")).toEqual([
      "DELETE|POST destroy",
    ]);
  });

  it("sets the devise mapping from a route's scope", () => {
    for (const [name, scope] of [
      ["new_user_session", "user"],
      ["new_admin_session", "admin"],
      ["as_sign_in", "user"],
      ["new_manager_session", "manager"],
    ]) {
      const env: Record<string, unknown> = {};
      expect(matches(name, env)).toBe(true);
      expect(env["devise.mapping"]).toBe(Devise.mappings[scope]);
    }
    expect(named("sign_in").app.constraints).toBeUndefined();
  });

  it("merges the mapping's and the scope's constraints and defaults", () => {
    expect(named("new_headquarters_admin_session").constraints.host).toEqual(/192\.168\.1\.\d\d\d/);
    expect(named("new_homebase_admin_session").constraints.host).toEqual(/192\.168\.1\.\d\d\d/);
    expect(named("new_sub_admin_session").defaults.host).toBe("sub.example.com");
    expect(named("new_subdomain_user_session").defaults.subdomain).toBe("sub");
    expect(named("new_user_session").constraints).toEqual({});
  });

  it("raises without a secret key", async () => {
    await swap(Devise, { secretKey: null }, () => {
      const set = new RouteSet();
      expect(() =>
        set.draw(function () {
          this.deviseFor("users");
        }),
      ).toThrow(
        "Devise.secret_key was not set. Please add the following to your Devise initializer:",
      );
    });
  });

  it("warns and skips a resource whose model is not defined", async () => {
    const mapping = {
      className: "Ghost",
      get to(): never {
        throw new NameError("uninitialized constant Ghost", "Ghost");
      },
    };
    const warned = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      await swap(Devise, { addMapping: () => mapping }, () => {
        new RouteSet().draw(function () {
          this.deviseFor("ghosts");
        });
      });
      expect(warned.mock.calls.flat().join("")).toContain(
        "[WARNING] You provided devise_for :ghosts but there is no model Ghost defined in your application",
      );
    } finally {
      warned.mockRestore();
    }
  });

  it("re-raises a NameError for a class name the resource does not classify to", async () => {
    const error = new NoMethodError("undefined method 'devise' for nil", "devise");
    const mapping = {
      className: "Phantom",
      get to(): never {
        throw error;
      },
    };
    await swap(Devise, { addMapping: () => mapping }, () => {
      expect(() =>
        new RouteSet().draw(function () {
          this.deviseFor("ghosts");
        }),
      ).toThrow(error);
    });
  });

  it("raises when omniauth callbacks are mapped on a resource that is not omniauthable", () => {
    const set = new RouteSet();
    expect(() =>
      set.draw(function () {
        this.deviseFor("admin", { controllers: { omniauthCallbacks: "admins/callbacks" } });
      }),
    ).toThrow(
      new ArgumentError(
        "Mapping omniauth_callbacks on a resource that is not omniauthable\n" +
          "Please add `devise :omniauthable` to the `Admin` model",
      ),
    );
  });
});

describe("authenticate, authenticated and unauthenticated", () => {
  it("authenticate calls authenticate! with the scope", async () => {
    const { env, calls } = warden({ authenticateBang: {} });
    expect(await matches("private", env)).toBe(true);
    expect(calls).toEqual([["authenticateBang", { scope: "admin" }]]);
  });

  it("authenticate without a scope passes a nil scope", async () => {
    const { env, calls } = warden({ authenticateBang: {} });
    expect(await matches("exhibit_user", env)).toBe(true);
    expect(calls).toContainEqual(["authenticateBang", { scope: null }]);
  });

  it("authenticate with a block reads the user through it", async () => {
    for (const active of [true, false]) {
      const user = { isActive: () => active };
      const { env, calls } = warden({ authenticateBang: user, user });
      expect(await matches("private_active", env)).toBe(active);
      expect(calls).toEqual([
        ["authenticateBang", { scope: "admin" }],
        ["user", "admin"],
      ]);
    }
  });

  it("authenticated asks authenticate? and cascades when it is false", async () => {
    for (const answer of [true, false]) {
      const { env, calls } = warden({ isAuthenticate: answer });
      expect(await matches("dashboard", env)).toBe(answer);
      expect(calls).toEqual([["isAuthenticate", { scope: "admin" }]]);
    }
  });

  it("authenticated with a block skips the block when unauthenticated", async () => {
    const { env, calls } = warden({ isAuthenticate: false });
    expect(await matches("dashboard_active", env)).toBe(false);
    expect(calls).toEqual([["isAuthenticate", { scope: "admin" }]]);
  });

  it("unauthenticated is the negation of authenticate?", async () => {
    for (const answer of [true, false]) {
      const { env, calls } = warden({ isAuthenticate: answer });
      expect(await matches("join", env)).toBe(!answer);
      expect(calls).toEqual([["isAuthenticate", { scope: null }]]);
    }
  });
});

describe("RouteSet#finalize!", () => {
  it("configures warden and regenerates the helpers once per draw", () => {
    const set = routes() as unknown as { _deviseFinalized?: boolean };
    expect(set._deviseFinalized).toBe(true);
    expect(Devise._wardenConfigured).toBe(true);
    expect(Devise.wardenConfig!.get("defaultScope")).toBe("user");
    expect(Object.keys(Devise.mappings)).toEqual(
      expect.arrayContaining(["user", "admin", "manager", "sign_out_via_delete_or_post"]),
    );
  });
});
