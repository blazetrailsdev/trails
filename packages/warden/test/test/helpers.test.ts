import { include } from "@blazetrails/ruby-compat/include";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Helpers, Warden, type Proxy } from "../../lib/index.js";
import { loadStrategies } from "../helpers/load-strategies.js";
import { envWithParams, setupRack, validResponse } from "../helpers/request-helper.js";

type Env = Record<string, unknown>;

class Example {}
include(Example, Helpers);
const { loginAs } = Example.prototype as unknown as typeof Helpers;

describe("Warden::Test::Helpers", () => {
  let captures: unknown[];

  beforeEach(() => {
    loadStrategies();
    captures = [];
  });
  afterEach(() => {
    Warden.testResetBang!();
  });

  it("should log me in as a user", async () => {
    const user = "A User";
    loginAs(user);
    const app = async (e: Env) => {
      captures.push("run");
      expect(await (e["warden"] as Proxy).isAuthenticated()).toBeTruthy();
      expect(await (e["warden"] as Proxy).user()).toBe("A User");
      return validResponse();
    };
    await setupRack(app).call(envWithParams());
    expect(captures).toEqual(["run"]);
  });

  it("should log me in as a user of a given scope", async () => {
    const user = { some: "user" };
    loginAs(user, { scope: "foo_scope" });
    const app = async (e: Env) => {
      captures.push("run");
      const w = e["warden"] as Proxy;
      expect(await w.isAuthenticated("foo_scope")).toBeTruthy();
      expect(await w.user("foo_scope")).toEqual({ some: "user" });
    };
    await setupRack(app).call(envWithParams());
    expect(captures).toEqual(["run"]);
  });

  it("should login multiple users with different scopes", async () => {
    const user = "A user";
    const fooUser = "A foo user";
    loginAs(user);
    loginAs(fooUser, { scope: "foo" });
    const app = async (e: Env) => {
      captures.push("run");
      const w = e["warden"] as Proxy;
      expect(await w.user()).toBe("A user");
      expect(await w.user("foo")).toBe("A foo user");
      expect(await w.isAuthenticated()).toBeTruthy();
      expect(await w.isAuthenticated("foo")).toBeTruthy();
    };
    await setupRack(app).call(envWithParams());
    expect(captures).toEqual(["run"]);
  });

  it("should log out all users", async () => {
    const user = "A user";
    const foo = "Foo";
    loginAs(user);
    loginAs(foo, { scope: "foo" });
    const app = async (e: Env) => {
      captures.push("run");
      const w = e["warden"] as Proxy;
      expect(await w.user()).toBe("A user");
      expect(await w.user("foo")).toBe("Foo");
      await w.logout();
      expect(await w.user()).toBeNull();
      expect(await w.user("foo")).toBeNull();
      expect(await w.isAuthenticated()).toBeFalsy();
      expect(await w.isAuthenticated("foo")).toBeFalsy();
    };
    await setupRack(app).call(envWithParams());
    expect(captures).toEqual(["run"]);
  });

  it("should logout a specific user", async () => {
    const user = "A User";
    const foo = "Foo";
    loginAs(user);
    loginAs(foo, { scope: "foo" });
    const app = async (e: Env) => {
      captures.push("run");
      const w = e["warden"] as Proxy;
      await w.logout("foo");
      expect(await w.user()).toBe("A User");
      expect(await w.user("foo")).toBeNull();
      expect(await w.isAuthenticated("foo")).toBeFalsy();
    };
    await setupRack(app).call(envWithParams());
    expect(captures).toEqual(["run"]);
  });

  describe("#asset_paths", () => {
    it("should default asset_paths to anything asset path regex", () => {
      expect(Warden.assetPaths!()).toEqual([/^\/assets\//]);
    });
  });
});
