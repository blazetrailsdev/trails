import { beforeEach, describe, expect, it } from "vitest";
import type { Proxy } from "../lib/proxy.js";
import { NotAuthenticated } from "../lib/warden.js";
import { loadStrategies } from "./helpers/load-strategies.js";
import { envWithParams, setupRack, validResponse } from "./helpers/request-helper.js";

type Env = Record<string, unknown>;

describe("authenticated data store", () => {
  let env: Env;
  const session = () => env["rack.session"] as Env;

  beforeEach(() => {
    loadStrategies();
    env = envWithParams();
    env["rack.session"] = {
      "warden.user.foo.key": "foo user",
      "warden.user.default.key": "default user",
      foo: "bar",
    };
  });

  it("should store data for the default scope", async () => {
    const app = (e: Env) => {
      const warden = e["warden"] as Proxy;
      warden.authenticate("pass");
      warden.authenticate("pass", { scope: "foo" });
      expect(warden.isAuthenticated()).toBeTruthy();
      expect(warden.isAuthenticated("foo")).toBeTruthy();

      warden.session()["key"] = "value";
      return validResponse();
    };
    await setupRack(app).call(env);
    expect(session()["warden.user.default.session"]).toEqual({ key: "value" });
    expect(session()["warden.user.foo.session"]).toBeUndefined();
  });

  it("should store data for the foo user", async () => {
    const app = (e: Env) => {
      (e["warden"] as Proxy).session("foo")["key"] = "value";
      return validResponse();
    };
    await setupRack(app).call(env);
    expect(session()["warden.user.foo.session"]).toEqual({ key: "value" });
  });

  it("should store the data separately", async () => {
    const app = (e: Env) => {
      (e["warden"] as Proxy).session()["key"] = "value";
      (e["warden"] as Proxy).session("foo")["key"] = "another value";
      return validResponse();
    };
    await setupRack(app).call(env);
    expect(session()["warden.user.default.session"]).toEqual({ key: "value" });
    expect(session()["warden.user.foo.session"]).toEqual({ key: "another value" });
  });

  it("should clear the foo scoped data when foo logs out", async () => {
    const app = (e: Env) => {
      (e["warden"] as Proxy).session()["key"] = "value";
      (e["warden"] as Proxy).session("foo")["key"] = "another value";
      (e["warden"] as Proxy).logout("foo");
      return validResponse();
    };
    await setupRack(app).call(env);
    expect(session()["warden.user.default.session"]).toEqual({ key: "value" });
    expect(session()["warden.user.foo.session"]).toBeUndefined();
  });

  it("should clear out the default data when :default logs out", async () => {
    const app = (e: Env) => {
      (e["warden"] as Proxy).session()["key"] = "value";
      (e["warden"] as Proxy).session("foo")["key"] = "another value";
      (e["warden"] as Proxy).logout("default");
      return validResponse();
    };
    await setupRack(app).call(env);
    expect(session()["warden.user.default.session"]).toBeUndefined();
    expect(session()["warden.user.foo.session"]).toEqual({ key: "another value" });
  });

  it("should clear out all data when a general logout is performed", async () => {
    const app = (e: Env) => {
      (e["warden"] as Proxy).session()["key"] = "value";
      (e["warden"] as Proxy).session("foo")["key"] = "another value";
      (e["warden"] as Proxy).logout();
      return validResponse();
    };
    await setupRack(app).call(env);
    expect(session()["warden.user.default.session"]).toBeUndefined();
    expect(session()["warden.user.foo.session"]).toBeUndefined();
  });

  it("should logout multiple persons at once", async () => {
    session()["warden.user.bar.key"] = "bar user";

    const app = (e: Env) => {
      (e["warden"] as Proxy).session()["key"] = "value";
      (e["warden"] as Proxy).session("foo")["key"] = "another value";
      (e["warden"] as Proxy).session("bar")["key"] = "yet another";
      (e["warden"] as Proxy).logout("bar", "default");
      return validResponse();
    };
    await setupRack(app).call(env);
    expect(session()["warden.user.default.session"]).toBeUndefined();
    expect(session()["warden.user.foo.session"]).toEqual({ key: "another value" });
    expect(session()["warden.user.bar.session"]).toBeUndefined();
  });

  it("should not store data for a user who is not logged in", async () => {
    const app = (e: Env) => {
      (e["warden"] as Proxy).session("notHere")["key"] = "value";
      return validResponse();
    };

    await expect(setupRack(app).call(env)).rejects.toThrow(NotAuthenticated);
  });
});
