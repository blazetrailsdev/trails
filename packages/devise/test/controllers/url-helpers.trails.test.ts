import { describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import "../test-helper.js";
import { Devise, UrlHelpers } from "../../lib/index.js";
import { User } from "../trails-app/app/active-record/user.js";

type Helper = (resourceOrScope: unknown, ...args: unknown[]) => unknown;

function context(calls: unknown[][], label: string): object {
  const routes: Record<string, Helper> = {};
  for (const name of [
    "newUserSessionPath",
    "userSessionPath",
    "adminSessionUrl",
    "editManagerPasswordPath",
    "userConfirmationPath",
    "newAdminPasswordPath",
    "newUserOnEngineSessionPath",
    "newUserUnlockPath",
  ]) {
    routes[name] = (...args) => {
      calls.push([label, name, ...args]);
      return `${label}:${name}`;
    };
  }
  return routes;
}

function host() {
  const calls: unknown[][] = [];
  let lookups = 0;
  class Host {
    mainApp() {
      lookups += 1;
      return context(calls, "main");
    }
    fakeEngine() {
      return context(calls, "engine");
    }
  }
  include(Host, UrlHelpers);
  return {
    calls,
    lookups: () => lookups,
    helpers: new Host() as unknown as Record<string, Helper>,
  };
}

describe("Devise::Controllers::UrlHelpers", () => {
  it("generates a path and a url helper for every used route", () => {
    const names = Object.getOwnPropertyNames(UrlHelpers.prototype).filter((m) =>
      /(Url|Path)$/.test(m),
    );
    expect(names).toEqual(
      expect.arrayContaining([
        "sessionPath",
        "newSessionPath",
        "destroySessionPath",
        "passwordUrl",
        "newPasswordUrl",
        "editPasswordUrl",
        "registrationPath",
        "newRegistrationPath",
        "editRegistrationPath",
        "cancelRegistrationPath",
        "confirmationUrl",
        "newConfirmationUrl",
        "unlockPath",
        "newUnlockPath",
      ]),
    );
    expect(names.length % 2).toBe(0);
  });

  it("dispatches to the scoped route helper of the main app with its arguments", () => {
    const { helpers, calls } = host();
    expect(helpers.newSessionPath("user")).toBe("main:newUserSessionPath");
    expect(helpers.sessionUrl("admin", { host: "example.com" })).toBe("main:adminSessionUrl");
    expect(helpers.editPasswordPath("manager", 1, 2)).toBe("main:editManagerPasswordPath");
    expect(calls).toEqual([
      ["main", "newUserSessionPath"],
      ["main", "adminSessionUrl", { host: "example.com" }],
      ["main", "editManagerPasswordPath", 1, 2],
    ]);
  });

  it("finds the scope of a resource", () => {
    const { helpers } = host();
    expect(helpers.confirmationPath(new User())).toBe("main:userConfirmationPath");
  });

  it("memoizes the main app route context", () => {
    const { helpers, lookups } = host();
    helpers.newSessionPath("user");
    helpers.newPasswordPath("admin");
    expect(lookups()).toBe(1);
  });

  it("dispatches through the mapping's router name", () => {
    const { helpers, calls, lookups } = host();
    expect(helpers.newSessionPath("user_on_engine")).toBe("engine:newUserOnEngineSessionPath");
    expect(calls).toEqual([["engine", "newUserOnEngineSessionPath"]]);
    expect(lookups()).toBe(0);
  });

  it("remove_helpers! removes every generated helper and generate_helpers! restores them", () => {
    const { helpers } = host();
    try {
      UrlHelpers.removeHelpersBang();
      expect(
        Object.getOwnPropertyNames(UrlHelpers.prototype).filter((m) => /(Url|Path)$/.test(m)),
      ).toEqual([]);
      expect(helpers.newSessionPath).toBeUndefined();
      UrlHelpers.generateHelpersBang({ session: ["new", null] });
      expect(
        Object.getOwnPropertyNames(UrlHelpers.prototype).filter((m) => /(Url|Path)$/.test(m)),
      ).toEqual(["newSessionPath", "sessionPath", "newSessionUrl", "sessionUrl"]);
      expect(helpers.sessionPath("user")).toBe("main:userSessionPath");
    } finally {
      Devise.regenerateHelpersBang();
    }
    expect(helpers.newUnlockPath("user")).toBe("main:newUserUnlockPath");
  });
});
