import { Manager, Proxy, StrategiesBase as Base } from "@blazetrails/warden";
import { describe, expectTypeOf, it } from "vitest";

declare const warden: Proxy;

describe("Proxy", () => {
  it("answers the user it authenticates", () => {
    expectTypeOf(warden.isAuthenticated("user")).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(warden.logout("user")).toEqualTypeOf<Promise<void>>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 0, expected 1..2)
    warden.setUser();
  });
});

describe("Manager", () => {
  it("wraps an app", () => {
    new Manager(
      () => [200, {}, []],
      (config) => {
        config.failureApp = () => [401, {}, []];
      },
    );
    expectTypeOf(Base.prototype.isValid).returns.toEqualTypeOf<boolean | Promise<boolean>>();
  });
});

describe("hooks", () => {
  it("type the user, the proxy and the options", () => {
    Manager.afterSetUser((user, auth, opts) => {
      expectTypeOf(user).toEqualTypeOf<unknown>();
      expectTypeOf(auth).toEqualTypeOf<Proxy>();
      expectTypeOf(opts.scope).toEqualTypeOf<string>();
      // @ts-expect-error Ruby raises NoMethodError: undefined method 'logOut' for a Proxy
      auth.logOut();
    });
    Manager.beforeLogout({ scope: "user" }, (_user, auth) => auth.logout("admin"));
    Manager.beforeFailure((env) => expectTypeOf(env).toEqualTypeOf<Record<string, unknown>>());
    Manager.onRequest((auth) => expectTypeOf(auth).toEqualTypeOf<Proxy>());
  });

  it("take a user annotated with the app's class", () => {
    Manager.afterAuthentication((user: { id: number }, auth) => auth.setUser(user));
    Manager.serializeIntoSession((user: { id: number }) => user.id);
    Manager.serializeFromSession((key) => expectTypeOf(key).toEqualTypeOf<unknown>());
  });
});
