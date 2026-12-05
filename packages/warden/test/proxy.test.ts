import { Pool } from "@blazetrails/rack-session";
import { hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SessionSerializer, type Proxy } from "../lib/index.js";
import type { Base } from "../lib/strategies/base.js";
import { loadStrategies } from "./helpers/load-strategies.js";
import { envWithParams, setupRack, validResponse } from "./helpers/request-helper.js";

type Env = Record<string, unknown>;
type Triplet = [number, Record<string, string>, unknown];
type Rack = { call(env: Env): Promise<unknown> };

const SID_REGEXP = /rack\.session=([^;]*);/;

describe("Warden::Proxy", () => {
  let basicApp: (env: Env) => unknown;
  let authdApp: (env: Env) => unknown;
  let env: Env;

  beforeAll(() => {
    loadStrategies();
  });

  beforeEach(() => {
    basicApp = (_env) => [200, { "Content-Type": "text/plain" }, "OK"];
    authdApp = (e) => {
      (e["warden"] as Proxy).authenticate();
      if ((e["warden"] as Proxy).isAuthenticated()) {
        return [200, { "Content-Type": "text/plain" }, "OK"];
      } else {
        return [401, { "Content-Type": "text/plain" }, "You Fail"];
      }
    };
    env = envWithParams("/");
  });

  const call = async (app: Rack, e: Env) => (await app.call(e)) as Triplet;

  describe("authentication", () => {
    it("should not check the authentication if it is not checked", async () => {
      const app = setupRack(basicApp);
      expect((await call(app, env))[0]).toBe(200);
    });

    it("should check the authentication if it is explicitly checked", async () => {
      const app = setupRack(authdApp);
      expect((await call(app, env))[0]).toBe(401);
    });

    it("should not allow the request if incorrect conditions are supplied", async () => {
      const env = envWithParams("/", { foo: "bar" });
      const app = setupRack(authdApp);
      const response = await call(app, env);
      expect(response[0]).toBe(401);
    });

    it("should allow the request if the correct conditions are supplied", async () => {
      const env = envWithParams("/", { username: "fred", password: "sekrit" });
      const app = setupRack(authdApp);
      const resp = await call(app, env);
      expect(resp[0]).toBe(200);
    });

    it("should allow authentication in my application", async () => {
      const env = envWithParams("/", { username: "fred", password: "sekrit" });
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate();
        expect((env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["password"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should allow me to select which strategies I use in my application", async () => {
      const env = envWithParams("/", { foo: "bar" });
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("failz");
        expect((env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        expect(env["warden.spec.strategies"]).toEqual(["failz"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should raise error on missing strategies", async () => {
      const app = (env: Env) => (env["warden"] as Proxy).authenticate("unknown");
      const result = setupRack(app).call(env);
      await expect(result).rejects.toThrowError(new RuntimeError("Invalid strategy unknown"));
    });

    it("should raise error if the strategy failed", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("failWithUser");
        expect((env["warden"] as Proxy).user()).toBeNull();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not raise error on missing strategies if silencing", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate();
        return validResponse();
      };
      await expect(
        setupRack(app, { silenceMissingStrategies: true, defaultStrategies: ["unknown"] }).call(
          env,
        ),
      ).resolves.not.toThrow();
    });

    it("should allow me to get access to the user at warden.user.", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("pass");
        expect((env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should run strategies when authenticate? is asked", async () => {
      const app = (env: Env) => {
        expect((env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        (env["warden"] as Proxy).isAuthenticate("pass");
        expect((env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should properly send the scope to the strategy", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("pass", { scope: "failz" });
        expect((env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        expect(env["warden.spec.strategies"]).toEqual(["pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should try multiple authentication strategies", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("password", "pass");
        expect((env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should look for an active user in the session with authenticate", async () => {
      const app = (env: Env) => {
        (env["rack.session"] as Env)["warden.user.default.key"] = "foo as a user";
        (env["warden"] as Proxy).authenticate("pass");
        return validResponse();
      };
      await setupRack(app).call(env);
      expect((env["warden"] as Proxy).user()).toBe("foo as a user");
    });

    it("should look for an active user in the session with authenticate?", async () => {
      const app = (env: Env) => {
        (env["rack.session"] as Env)["warden.user.foo_scope.key"] = "a foo user";
        (env["warden"] as Proxy).isAuthenticate("pass", { scope: "foo_scope" });
        return validResponse();
      };
      await setupRack(app).call(env);
      expect((env["warden"] as Proxy).user("foo_scope")).toBe("a foo user");
    });

    it("should look for an active user in the session with authenticate!", async () => {
      const app = (env: Env) => {
        (env["rack.session"] as Env)["warden.user.foo_scope.key"] = "a foo user";
        (env["warden"] as Proxy).authenticateBang("pass", { scope: "foo_scope" });
        return validResponse();
      };
      await setupRack(app).call(env);
      expect((env["warden"] as Proxy).user("foo_scope")).toBe("a foo user");
    });

    it("should throw an error when authenticate!", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticateBang("pass", { scope: "failz" });
        throw new RuntimeError("OMG");
      };
      await setupRack(app).call(env);
    });

    it("should login 2 different users from the session", async () => {
      const app = (env: Env) => {
        (env["rack.session"] as Env)["warden.user.foo.key"] = "foo user";
        (env["rack.session"] as Env)["warden.user.bar.key"] = "bar user";
        expect((env["warden"] as Proxy).isAuthenticated("foo")).toBeTruthy();
        expect((env["warden"] as Proxy).isAuthenticated("bar")).toBeTruthy();
        expect((env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        return validResponse();
      };
      await setupRack(app).call(env);
      expect((env["warden"] as Proxy).user("foo")).toBe("foo user");
      expect((env["warden"] as Proxy).user("bar")).toBe("bar user");
      expect((env["warden"] as Proxy).user()).toBeNull();
    });

    it("should not authenticate other scopes just because the first is authenticated", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("pass", { scope: "foo" });
        (env["warden"] as Proxy).authenticate("invalid", { scope: "bar" });
        expect((env["warden"] as Proxy).isAuthenticated("foo")).toBeTruthy();
        expect((env["warden"] as Proxy).isAuthenticated("bar")).toBeFalsy();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should renew session when user is set", async () => {
      const inner = (env: Env) => {
        const session = env["rack.session"] as object;
        if (hashAref(session, "counter") == null) hashAset(session, "counter", 0);
        hashAset(session, "counter", (hashAref(session, "counter") as number) + 1);
        if (env["warden.on"]) {
          (env["warden"] as Proxy).authenticateBang("pass");
        }
        expect(!env["warden.on"] || (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        return validResponse();
      };

      const toApp = setupRack(inner, { session: Pool }).toApp();
      const app = (e: Env) => rbProcCall(toApp, e);
      let response = (await app(env)) as Triplet;
      expect(hashAref(env["rack.session"] as object, "counter")).toBe(1);

      const cookie = response[1]["set-cookie"];
      expect(cookie ?? null).not.toBeNull();

      const sid = cookie.match(SID_REGEXP)![1];
      expect(sid).not.toBeNull();

      const env2 = envWithParams(
        "/",
        {},
        { "rack.session": env["rack.session"], HTTP_COOKIE: cookie, "warden.on": true },
      );
      response = (await app(env2)) as Triplet;
      expect(hashAref(env2["rack.session"] as object, "counter")).toBe(2);

      const newCookie = response[1]["set-cookie"];
      expect(newCookie ?? null).not.toBeNull();

      const newSid = newCookie.match(SID_REGEXP)![1];
      expect(newSid).not.toBeNull();
      expect(newSid).not.toEqual(sid);
    });

    it("should not renew session when user is fetch", async () => {
      const inner = (env: Env) => {
        const session = env["rack.session"] as object;
        if (hashAref(session, "counter") == null) hashAset(session, "counter", 0);
        hashAset(session, "counter", (hashAref(session, "counter") as number) + 1);
        (env["warden"] as Proxy).authenticateBang("pass");
        expect((env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        return validResponse();
      };

      const toApp = setupRack(inner, { session: Pool }).toApp();
      const app = (e: Env) => rbProcCall(toApp, e);
      let response = (await app(env)) as Triplet;
      expect(hashAref(env["rack.session"] as object, "counter")).toBe(1);

      const cookie = response[1]["set-cookie"];
      expect(cookie ?? null).not.toBeNull();

      const sid = cookie.match(SID_REGEXP)![1];
      expect(sid).not.toBeNull();

      const env2: Env = envWithParams("/", {}, { HTTP_COOKIE: cookie });
      response = (await app(env2)) as Triplet;
      expect(hashAref(env2["rack.session"] as object, "counter")).toBe(2);

      const newCookie = response[1]["set-cookie"];
      const raise = () => {
        throw new RuntimeError("Expected a cookie to not be sent or session id to match");
      };
      [newCookie?.match(SID_REGEXP)![1]].filter((s) => s != null && s !== sid).forEach(raise);
    });
  });

  describe("authentication cache", () => {
    it("should run strategies just once for a given scope", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect((env["warden"] as Proxy).isAuthenticated("failz")).toBeFalsy();
        (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect((env["warden"] as Proxy).isAuthenticated("failz")).toBeFalsy();
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should run strategies for a given scope several times if cache is cleaned", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        (env["warden"] as Proxy).clearStrategiesCacheBang({ scope: "failz" });
        (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass", "password", "pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should clear the cache for a specified strategy", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        (env["warden"] as Proxy).clearStrategiesCacheBang("password", { scope: "failz" });
        (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass", "password"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should run the strategies several times for different scopes", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect((env["warden"] as Proxy).isAuthenticated("failz")).toBeFalsy();
        (env["warden"] as Proxy).authenticate("password", "pass");
        expect((env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass", "password", "pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not run strategies until cache is cleaned if latest winning strategy halted", async () => {
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("failz");
        expect((env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        (env["warden"] as Proxy).authenticate("pass");
        expect(((env["warden"] as Proxy).winningStrategy as Base).message).toBe(
          "The Fails Strategy Has Failed You",
        );
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not store user if strategy isn't meant for permanent login", async () => {
      const session = new SessionSerializer(env);
      const app = (env: Env) => {
        (env["warden"] as Proxy).authenticate("single");
        expect((env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect((env["warden"] as Proxy).user()).toBe("Valid User");
        expect(session.isStored("default")).toBeFalsy();
        return validResponse();
      };
      await setupRack(app).call(env);
    });
  });
});
