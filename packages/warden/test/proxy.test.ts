import { Pool } from "@blazetrails/rack-session";
import { Hash, block, hashAref, hashAset } from "@blazetrails/ruby-compat/hash";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { Builder, Request, Response } from "@blazetrails/rack";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Manager, SessionSerializer, Strategies, type Config, type Proxy } from "../lib/index.js";
import { Warden } from "../lib/namespaces.js";
import { testModeBang } from "../lib/warden.js";
import type { Base } from "../lib/strategies/base.js";
import { loadStrategies } from "./helpers/load-strategies.js";
import {
  FAILURE_APP,
  Session,
  envWithParams,
  setupRack,
  successApp,
  validResponse,
} from "./helpers/request-helper.js";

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
    authdApp = async (e) => {
      await (e["warden"] as Proxy).authenticate();
      if (await (e["warden"] as Proxy).isAuthenticated()) {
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
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate();
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["password"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should allow me to select which strategies I use in my application", async () => {
      const env = envWithParams("/", { foo: "bar" });
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("failz");
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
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
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("failWithUser");
        expect(await (env["warden"] as Proxy).user()).toBeNull();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not raise error on missing strategies if silencing", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate();
        return validResponse();
      };
      await expect(
        setupRack(app, {
          silenceMissingStrategies: true,
          defaultStrategies: ["unknown"],
        }).call(env),
      ).resolves.not.toThrow();
    });

    it("should allow me to get access to the user at warden.user.", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("pass");
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should run strategies when authenticate? is asked", async () => {
      const app = async (env: Env) => {
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        await (env["warden"] as Proxy).isAuthenticate("pass");
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should properly send the scope to the strategy", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("pass", { scope: "failz" });
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        expect(env["warden.spec.strategies"]).toEqual(["pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should try multiple authentication strategies", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("password", "pass");
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should look for an active user in the session with authenticate", async () => {
      const app = async (env: Env) => {
        (env["rack.session"] as Env)["warden.user.default.key"] = "foo as a user";
        await (env["warden"] as Proxy).authenticate("pass");
        return validResponse();
      };
      await setupRack(app).call(env);
      expect(await (env["warden"] as Proxy).user()).toBe("foo as a user");
    });

    it("should look for an active user in the session with authenticate?", async () => {
      const app = async (env: Env) => {
        (env["rack.session"] as Env)["warden.user.foo_scope.key"] = "a foo user";
        await (env["warden"] as Proxy).isAuthenticate("pass", { scope: "foo_scope" });
        return validResponse();
      };
      await setupRack(app).call(env);
      expect(await (env["warden"] as Proxy).user("foo_scope")).toBe("a foo user");
    });

    it("should look for an active user in the session with authenticate!", async () => {
      const app = async (env: Env) => {
        (env["rack.session"] as Env)["warden.user.foo_scope.key"] = "a foo user";
        await (env["warden"] as Proxy).authenticateBang("pass", { scope: "foo_scope" });
        return validResponse();
      };
      await setupRack(app).call(env);
      expect(await (env["warden"] as Proxy).user("foo_scope")).toBe("a foo user");
    });

    it("should throw an error when authenticate!", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticateBang("pass", { scope: "failz" });
        throw new RuntimeError("OMG");
      };
      await setupRack(app).call(env);
    });

    it("should login 2 different users from the session", async () => {
      const app = async (env: Env) => {
        (env["rack.session"] as Env)["warden.user.foo.key"] = "foo user";
        (env["rack.session"] as Env)["warden.user.bar.key"] = "bar user";
        expect(await (env["warden"] as Proxy).isAuthenticated("foo")).toBeTruthy();
        expect(await (env["warden"] as Proxy).isAuthenticated("bar")).toBeTruthy();
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        return validResponse();
      };
      await setupRack(app).call(env);
      expect(await (env["warden"] as Proxy).user("foo")).toBe("foo user");
      expect(await (env["warden"] as Proxy).user("bar")).toBe("bar user");
      expect(await (env["warden"] as Proxy).user()).toBeNull();
    });

    it("should not authenticate other scopes just because the first is authenticated", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("pass", { scope: "foo" });
        await (env["warden"] as Proxy).authenticate("invalid", { scope: "bar" });
        expect(await (env["warden"] as Proxy).isAuthenticated("foo")).toBeTruthy();
        expect(await (env["warden"] as Proxy).isAuthenticated("bar")).toBeFalsy();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should renew session when user is set", async () => {
      const inner = async (env: Env) => {
        const session = env["rack.session"] as object;
        if (hashAref(session, "counter") == null) hashAset(session, "counter", 0);
        hashAset(session, "counter", (hashAref(session, "counter") as number) + 1);
        if (env["warden.on"]) {
          await (env["warden"] as Proxy).authenticateBang("pass");
        }
        expect(
          !env["warden.on"] || (await (env["warden"] as Proxy).isAuthenticated()),
        ).toBeTruthy();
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
      const inner = async (env: Env) => {
        const session = env["rack.session"] as object;
        if (hashAref(session, "counter") == null) hashAset(session, "counter", 0);
        hashAset(session, "counter", (hashAref(session, "counter") as number) + 1);
        await (env["warden"] as Proxy).authenticateBang("pass");
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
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
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect(await (env["warden"] as Proxy).isAuthenticated("failz")).toBeFalsy();
        await (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect(await (env["warden"] as Proxy).isAuthenticated("failz")).toBeFalsy();
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should run strategies for a given scope several times if cache is cleaned", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        (env["warden"] as Proxy).clearStrategiesCacheBang({ scope: "failz" });
        await (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass", "password", "pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should clear the cache for a specified strategy", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        (env["warden"] as Proxy).clearStrategiesCacheBang("password", { scope: "failz" });
        await (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass", "password"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should run the strategies several times for different scopes", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("password", "pass", { scope: "failz" });
        expect(await (env["warden"] as Proxy).isAuthenticated("failz")).toBeFalsy();
        await (env["warden"] as Proxy).authenticate("password", "pass");
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(env["warden.spec.strategies"]).toEqual(["password", "pass", "password", "pass"]);
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not run strategies until cache is cleaned if latest winning strategy halted", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("failz");
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        await (env["warden"] as Proxy).authenticate("pass");
        expect(((env["warden"] as Proxy).winningStrategy as Base).message).toBe(
          "The Fails Strategy Has Failed You",
        );
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not store user if strategy isn't meant for permanent login", async () => {
      const session = new SessionSerializer(env);
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("single");
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(await (env["warden"] as Proxy).user()).toBe("Valid User");
        expect(await session.isStored("default")).toBeFalsy();
        return validResponse();
      };
      await setupRack(app).call(env);
    });
  });

  describe("set user", () => {
    it("should store the user into the session", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("pass");
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(await (env["warden"] as Proxy).user()).toBe("Valid User");
        expect((env["rack.session"] as Env)["warden.user.default.key"]).toBe("Valid User");
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not store the user if the :store option is set to false", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("pass", { store: false });
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(await (env["warden"] as Proxy).user()).toBe("Valid User");
        expect((env["rack.session"] as Env)["warden.user.default.key"] ?? null).toBeNull();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not throw error when no session is configured and store is false", async () => {
      const app = async (env: Env) => {
        env["rack.session"] = null;
        await (env["warden"] as Proxy).authenticate("pass", { store: false });
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        expect(await (env["warden"] as Proxy).user()).toBe("Valid User");
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not run the callbacks when :run_callbacks is false", async () => {
      const app = async (env: Env) => {
        const spy = vi
          .spyOn((env["warden"] as Proxy).manager, "_runCallbacks")
          .mockResolvedValue(undefined);
        await (env["warden"] as Proxy).authenticate({ runCallbacks: false, scope: "pass" });
        expect(spy).not.toHaveBeenCalled();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should run the callbacks when :run_callbacks is true", async () => {
      const app = async (env: Env) => {
        const spy = vi
          .spyOn((env["warden"] as Proxy).manager, "_runCallbacks")
          .mockResolvedValue(undefined);
        await (env["warden"] as Proxy).authenticate("pass");
        expect(spy).toHaveBeenCalled();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should run the callbacks by default", async () => {
      const app = async (env: Env) => {
        const spy = vi
          .spyOn((env["warden"] as Proxy).manager, "_runCallbacks")
          .mockResolvedValue(undefined);
        await (env["warden"] as Proxy).authenticate("pass");
        expect(spy).toHaveBeenCalled();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should set renew on rack.session.options", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("pass");
        return validResponse();
      };

      env["rack.session.options"] = {};

      await setupRack(app).call(env);

      expect(env["rack.session.options"]).toInclude({ renew: true });
      expect(Object.isFrozen(env["rack.session.options"])).toBeFalsy();
    });

    it("should not modify attempt to modify a frozen rack.session.options", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("pass");
        return validResponse();
      };

      const originalOptions = Object.freeze({});
      env["rack.session.options"] = originalOptions;

      await setupRack(app).call(env);

      expect(originalOptions).toBeEmpty();
      expect(env["rack.session.options"]).toInclude({ renew: true });
      expect(Object.isFrozen(env["rack.session.options"])).toBeTruthy();
    });
  });

  describe("lock", () => {
    it("should not run any strategy", async () => {
      const app = async (env: Env) => {
        (env["warden"] as Proxy).lockBang();
        await (env["warden"] as Proxy).authenticate("pass");
        expect(await (env["warden"] as Proxy).user()).toBeNull();
        return validResponse();
      };

      await setupRack(app).call(env);
    });

    it("should keep already authenticated users", async () => {
      const app = async (env: Env) => {
        await (env["warden"] as Proxy).authenticate("pass");
        (env["warden"] as Proxy).lockBang();
        expect(await (env["warden"] as Proxy).user()).not.toBeNull();
        return validResponse();
      };

      await setupRack(app).call(env);
    });
  });

  describe("get user", () => {
    beforeEach(() => {
      env["rack.session"] ??= {};
      delete (env["rack.session"] as Env)["warden.user.default.key"];
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("should return nil when not logged in", async () => {
      const app = async (env: Env) => {
        expect(await (env["warden"] as Proxy).user()).toBeNull();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should not run strategies when not logged in", async () => {
      const app = async (env: Env) => {
        expect(await (env["warden"] as Proxy).user()).toBeNull();
        expect(env["warden.spec.strategies"] ?? null).toBeNull();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should cache unfound user", async () => {
      const spy = vi.spyOn(SessionSerializer.prototype, "fetch").mockResolvedValue(null);
      const app = async (env: Env) => {
        expect(await (env["warden"] as Proxy).user()).toBeNull();
        expect(await (env["warden"] as Proxy).user()).toBeNull();
        return validResponse();
      };
      await setupRack(app).call(env);
      expect(spy).toHaveBeenCalledTimes(1);
    });

    describe("previously logged in", () => {
      beforeEach(() => {
        (env["rack.session"] as Env)["warden.user.default.key"] = "A Previous User";
        env["warden.spec.strategies"] = [];
      });

      it("should take the user from the session when logged in", async () => {
        const app = async (env: Env) => {
          expect(await (env["warden"] as Proxy).user()).toBe("A Previous User");
          return validResponse();
        };
        await setupRack(app).call(env);
      });

      it("should cache found user", async () => {
        const spy = vi
          .spyOn(SessionSerializer.prototype, "fetch")
          .mockResolvedValue("A Previous User");
        const app = async (env: Env) => {
          expect(await (env["warden"] as Proxy).user()).toBe("A Previous User");
          expect(await (env["warden"] as Proxy).user()).toBe("A Previous User");
          return validResponse();
        };
        await setupRack(app).call(env);
        expect(spy).toHaveBeenCalledTimes(1);
      });

      it("should not run strategies when the user exists in the session", async () => {
        const app = async (env: Env) => {
          await (env["warden"] as Proxy).authenticateBang("pass");
          return validResponse();
        };
        await setupRack(app).call(env);
        expect(env["warden.spec.strategies"]).not.toContain("pass");
      });

      describe("run callback option", () => {
        it("should not call run_callbacks when we pass a :run_callback => false", async () => {
          const app = async (env: Env) => {
            const spy = vi
              .spyOn((env["warden"] as Proxy).manager, "_runCallbacks")
              .mockResolvedValue(undefined);
            await (env["warden"] as Proxy).user({ runCallbacks: false });
            expect(spy).not.toHaveBeenCalled();
            return validResponse();
          };
          await setupRack(app).call(env);
        });

        it("should call run_callbacks when we pass a :run_callback => true", async () => {
          const app = async (env: Env) => {
            const spy = vi
              .spyOn((env["warden"] as Proxy).manager, "_runCallbacks")
              .mockResolvedValue(undefined);
            await (env["warden"] as Proxy).user({ runCallbacks: true });
            expect(spy).toHaveBeenCalled();
            return validResponse();
          };
          await setupRack(app).call(env);
        });

        it("should call run_callbacks by default", async () => {
          const app = async (env: Env) => {
            const spy = vi
              .spyOn((env["warden"] as Proxy).manager, "_runCallbacks")
              .mockResolvedValue(undefined);
            await (env["warden"] as Proxy).user();
            expect(spy).toHaveBeenCalled();
            return validResponse();
          };
          await setupRack(app).call(env);
        });
      });
    });
  });

  describe("logout", () => {
    let app: unknown;

    beforeEach(() => {
      env["rack.session"] = {
        "warden.user.default.key": "default key",
        "warden.user.foo.key": "foo key",
        foo: "bar",
      };
      app = async (e: Env) => {
        await (e["warden"] as Proxy).logout(e["warden.spec.which_logout"] as string);
        return validResponse();
      };
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("should logout only the scoped foo user", async () => {
      app = setupRack(app as (e: Env) => unknown);
      env["warden.spec.which_logout"] = "foo";
      await (app as Rack).call(env);
      expect((env["rack.session"] as Env)["warden.user.default.key"]).toBe("default key");
      expect((env["rack.session"] as Env)["warden.user.foo.key"] ?? null).toBeNull();
      expect((env["rack.session"] as Env)["foo"]).toBe("bar");
    });

    it("should logout only the scoped default user", async () => {
      app = setupRack(app as (e: Env) => unknown);
      env["warden.spec.which_logout"] = "default";
      await (app as Rack).call(env);
      expect((env["rack.session"] as Env)["warden.user.default.key"] ?? null).toBeNull();
      expect((env["rack.session"] as Env)["warden.user.foo.key"]).toBe("foo key");
      expect((env["rack.session"] as Env)["foo"]).toBe("bar");
    });

    it("should clear the session when no argument is given to logout", async () => {
      expect(env["rack.session"]).not.toBeNull();
      const app = async (e: Env) => {
        await (e["warden"] as Proxy).logout();
        return validResponse();
      };
      await setupRack(app).call(env);
      expect(env["rack.session"]).toBeEmpty();
    });

    it("should not raise exception if raw_session is nil", async () => {
      app = setupRack(app as (e: Env) => unknown, { nilSession: true });
      env["rack.session"] = null;
      env["warden.spec.which_logout"] = "foo";
      await expect((app as Rack).call(env)).resolves.not.toThrow();
    });

    it("should clear the user when logging out", async () => {
      expect(env["rack.session"]).not.toBeNull();
      const app = async (e: Env) => {
        expect(await (e["warden"] as Proxy).user()).not.toBeNull();
        await (e["warden"] as Proxy).logout();
        expect(await (e["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        expect(await (e["warden"] as Proxy).user()).toBeNull();
        return validResponse();
      };
      await setupRack(app).call(env);
      expect(await (env["warden"] as Proxy).user()).toBeNull();
    });

    it("should clear the session data when logging out", async () => {
      expect(env["rack.session"]).not.toBeNull();
      const app = async (e: Env) => {
        expect(await (e["warden"] as Proxy).user()).not.toBeNull();
        (await (e["warden"] as Proxy).session())["foo"] = "bar";
        await (e["warden"] as Proxy).logout();
        return validResponse();
      };
      await setupRack(app).call(env);
    });

    it("should clear out the session by calling reset_session! so that plugins can setup their own session clearing", async () => {
      expect(env["rack.session"]).not.toBeNull();
      const app = async (e: Env) => {
        expect(await (e["warden"] as Proxy).user()).not.toBeNull();
        const spy = vi.spyOn(e["warden"] as Proxy, "resetSessionBang").mockResolvedValue(undefined);
        await (e["warden"] as Proxy).logout();
        expect(spy).toHaveBeenCalled();
        return validResponse();
      };
      await setupRack(app).call(env);
    });
  });

  describe("messages", () => {
    it("should allow access to the failure message", async () => {
      const failure = (e: Env) => [
        401,
        { "Content-Type": "text/plain" },
        [(e["warden"] as Proxy).message()],
      ];
      const app = (e: Env) => (e["warden"] as Proxy).authenticateBang("failz");
      const result = await call(setupRack(app, { failureApp: failure }), env);
      expect(result.at(-1)).toEqual(["The Fails Strategy Has Failed You"]);
    });

    it("should allow access to the success message", async () => {
      const success = (e: Env) => [
        200,
        { "Content-Type": "text/plain" },
        [(e["warden"] as Proxy).message()],
      ];
      const app = async (e: Env) => {
        await (e["warden"] as Proxy).authenticateBang("passWithMessage");
        return success(e);
      };
      const result = await call(setupRack(app), env);
      expect(result.at(-1)).toEqual(["The Success Strategy Has Accepted You"]);
    });

    it("should not die when accessing a message from a source where no authentication has occurred", async () => {
      const app = (e: Env) => [
        200,
        { "Content-Type": "text/plain" },
        [(e["warden"] as Proxy).message()],
      ];
      const result = await call(setupRack(app), env);
      expect(result[2]).toEqual([null]);
    });
  });

  describe("when all strategies are not valid?", () => {
    it("should return false for authenticated? when there are no valid? strategies", async () => {
      env["rack.session"] = {};
      const app = async (e: Env) => {
        expect(await (e["warden"] as Proxy).authenticate("invalid")).toBeNull();
        expect(await (e["warden"] as Proxy).isAuthenticated()).toBeFalsy();
      };
      await setupRack(app).call(env);
    });

    it("should return nil for authenticate when there are no valid strategies", async () => {
      env["rack.session"] = {};
      const app = async (e: Env) => {
        expect(await (e["warden"] as Proxy).authenticate("invalid")).toBeNull();
      };
      await setupRack(app).call(env);
    });

    it("should return false for authenticate? when there are no valid strategies", async () => {
      env["rack.session"] = {};
      const app = async (e: Env) => {
        expect(await (e["warden"] as Proxy).isAuthenticate("invalid")).toBe(false);
      };
      await setupRack(app).call(env);
    });

    it("should respond with a 401 when authenticate! cannot find any valid strategies", async () => {
      env["rack.session"] = {};
      const app = async (e: Env) => {
        await (e["warden"] as Proxy).authenticateBang("invalid");
      };
      const result = await call(setupRack(app), env);
      expect(result[0]).toBe(401);
    });
  });

  describe("authenticated?", () => {
    let captures: string[];

    describe("positive authentication", () => {
      beforeEach(() => {
        env["rack.session"] = { "warden.user.default.key": "defult_key" };
        captures = [];
      });

      it("should return true when authenticated in the session", async () => {
        const app = async (e: Env) => {
          expect(await (e["warden"] as Proxy).isAuthenticated()).toBeTruthy();
        };
        await setupRack(app).call(env);
      });

      it("should yield to a block when the block is passed and authenticated", async () => {
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).isAuthenticated(undefined, () => {
            captures.push("in_the_block");
          });
        };
        await setupRack(app).call(env);
        expect(captures).toEqual(["in_the_block"]);
      });

      it("should authenticate for a user in a different scope", async () => {
        env["rack.session"] = { "warden.user.foo.key": "foo_key" };
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).isAuthenticated("foo", () => {
            captures.push("in_the_foo_block");
          });
        };
        await setupRack(app).call(env);
        expect(captures).toEqual(["in_the_foo_block"]);
      });
    });

    describe("negative authentication", () => {
      beforeEach(() => {
        env["rack.session"] = { "warden.foo.default.key": "foo_key" };
        captures = [];
      });

      it("should return false when authenticated in the session", async () => {
        const app = async (e: Env) => {
          expect(await (e["warden"] as Proxy).isAuthenticated()).toBeFalsy();
        };
        await setupRack(app).call(env);
      });

      it("should return false if scope cannot be retrieved from session", async () => {
        try {
          Manager.serializeFromSession((_k: unknown) => null);
          const app = async (env: Env) => {
            (env["rack.session"] as Env)["warden.user.foo_scope.key"] = "a foo user";
            await (env["warden"] as Proxy).isAuthenticated("foo_scope");
            return validResponse();
          };
          await setupRack(app).call(env);
          expect(await (env["warden"] as Proxy).user("foo_scope")).toBeNull();
        } finally {
          Manager.serializeFromSession((k: unknown) => k);
        }
      });

      it("should not yield to a block when the block is passed and authenticated", async () => {
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).isAuthenticated(undefined, () => {
            captures.push("in_the_block");
          });
        };
        await setupRack(app).call(env);
        expect(captures).toEqual([]);
      });

      it("should not yield for a user in a different scope", async () => {
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).isAuthenticated("bar", () => {
            captures.push("in_the_bar_block");
          });
        };
        await setupRack(app).call(env);
        expect(captures).toEqual([]);
      });
    });
  });

  describe("unauthenticated?", () => {
    let captures: string[];

    describe("negative unauthentication", () => {
      beforeEach(() => {
        env["rack.session"] = { "warden.user.default.key": "defult_key" };
        captures = [];
      });

      it("should return false when authenticated in the session", async () => {
        const app = async (e: Env) => {
          expect(await (e["warden"] as Proxy).isUnauthenticated()).toBeFalsy();
        };
        const _result = await setupRack(app).call(env);
      });

      it("should not yield to a block when the block is passed and authenticated", async () => {
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).isUnauthenticated(undefined, () => {
            captures.push("in_the_block");
          });
        };
        await setupRack(app).call(env);
        expect(captures).toEqual([]);
      });

      it("should not yield to the block for a user in a different scope", async () => {
        env["rack.session"] = { "warden.user.foo.key": "foo_key" };
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).isUnauthenticated("foo", () => {
            captures.push("in_the_foo_block");
          });
        };
        await setupRack(app).call(env);
        expect(captures).toEqual([]);
      });
    });

    describe("positive unauthentication", () => {
      beforeEach(() => {
        env["rack.session"] = { "warden.foo.default.key": "foo_key" };
        captures = [];
      });

      it("should return false when unauthenticated in the session", async () => {
        const app = async (e: Env) => {
          expect(await (e["warden"] as Proxy).isUnauthenticated()).toBeTruthy();
        };
        await setupRack(app).call(env);
      });

      it("should yield to a block when the block is passed and authenticated", async () => {
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).isUnauthenticated(undefined, () => {
            captures.push("in_the_block");
          });
        };
        await setupRack(app).call(env);
        expect(captures).toEqual(["in_the_block"]);
      });

      it("should yield for a user in a different scope", async () => {
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).isUnauthenticated("bar", () => {
            captures.push("in_the_bar_block");
          });
        };
        await setupRack(app).call(env);
        expect(captures).toEqual(["in_the_bar_block"]);
      });
    });
  });

  describe("attributes", () => {
    const defApp = (blk: (e: Env) => unknown) => setupRack(blk);

    it("should have a config attribute", async () => {
      const app = defApp((e) => {
        expect((e["warden"] as Proxy).config).toBeInstanceOf(Hash);
        return validResponse();
      });
      await app.call(env);
    });
  });
});

describe("dynamic default_strategies", () => {
  let captures: string[];
  let app: (e: Env) => unknown;
  let env: Env;

  class DynamicDefaultStrategies {
    app: (e: Env) => unknown;
    blk: (e: Env) => unknown;

    constructor(app: (e: Env) => unknown, blk: (e: Env) => unknown) {
      [this.app, this.blk] = [app, blk];
    }

    async call(env: Env) {
      await rbProcCall(this.blk, env);
      return rbProcCall(this.app, env);
    }
  }

  beforeAll(() => {
    loadStrategies();
    Strategies.add("one", null, function () {
      rbModDefineMethod(this, "authenticateBang", function (this: Base) {
        captures.push("one");
        this.successBang("User");
      });
    });

    Strategies.add("two", null, function () {
      rbModDefineMethod(this, "authenticateBang", function (this: Base) {
        captures.push("two");
        this.fail("User not found");
      });
    });
  });

  beforeEach(() => {
    app = (e) => (e["warden"] as Proxy).authenticateBang();
    env = envWithParams("/");
    captures = [];
  });

  const wrapApp = (app: (e: Env) => unknown, blk: (e: Env) => unknown) => {
    const builder = new Builder(null, {}, (b) => {
      b.use(DynamicDefaultStrategies, block(blk));
      b.run(app as never);
    });
    return builder.toApp();
  };

  it("should allow me to change the default strategies on the fly", async () => {
    const wrapped = wrapApp(app, async (e) => {
      expect((e["warden"] as Proxy).defaultStrategies()).toEqual(["password"]);
      expect((e["warden"] as Proxy).config.defaultStrategies()).toEqual(["password"]);
      (e["warden"] as Proxy).defaultStrategies("one");
      await (e["warden"] as Proxy).authenticateBang();
      return new Response("OK").finish();
    });
    await setupRack(wrapped as never).call(env);

    expect(captures).toEqual(["one"]);
  });

  it("should allow me to append to the default strategies on the fly", async () => {
    const wrapped = wrapApp(app, async (e) => {
      (e["warden"] as Proxy).defaultStrategies().push("one");
      expect((e["warden"] as Proxy).defaultStrategies()).toEqual(["password", "one"]);
      await (e["warden"] as Proxy).authenticateBang();
      return new Response("OK").finish();
    });
    await setupRack(wrapped as never).call(env);

    expect(captures).toEqual(["one"]);
  });

  it("should allow me to set the default strategies on a per scope basis", async () => {
    const wrapped = wrapApp(app, async (e) => {
      const w = e["warden"] as Proxy;
      w.defaultStrategies("two", "one", { scope: "foo" });
      w.defaultStrategies("two", { scope: "default" });
      expect(w.defaultStrategies({ scope: "foo" })).toEqual(["two", "one"]);
      await w.authenticate({ scope: "foo" });
      expect(captures).toEqual(["two", "one"]);
      captures.length = 0;
      await w.authenticate();
      expect(captures).toEqual(["two"]);
    });
    await setupRack(wrapped as never).call(env);
    expect(captures).toEqual(["two"]);
  });

  it("should allow me to setup default strategies for each scope on the manager", async () => {
    const builder = new Builder(null, {}, (b) => {
      b.use(Session);
      b.use(
        Manager,
        block((config: Config) => {
          config.defaultStrategies("one");
          config.defaultStrategies("two", "one", { scope: "foo" });
          config.failureApp = FAILURE_APP;
        }),
      );
      b.run((async (e: Env) => {
        const w = e["warden"] as Proxy;
        await w.authenticate();
        await w.authenticate({ scope: "foo" });
        captures.push("complete");
      }) as never);
    });
    await rbProcCall(builder.toApp(), env);
    expect(captures).toEqual(["one", "two", "one", "complete"]);
  });

  it("should not change the master configurations strategies when I change them", async () => {
    const wrapped = wrapApp(app, async (e) => {
      (e["warden"] as Proxy).defaultStrategies().push("one");
      expect((e["warden"] as Proxy).defaultStrategies()).toEqual(["password", "one"]);
      expect((e["warden"] as Proxy).manager.config.defaultStrategies()).toEqual(["password"]);
      await (e["warden"] as Proxy).authenticateBang();
      return new Response("OK").finish();
    });
    await setupRack(wrapped as never).call(env);

    expect(captures).toEqual(["one"]);
  });

  describe("default scope options", () => {
    it("should allow me to set a default action for a given scope", async () => {
      captures = [];
      const builder = new Builder(null, {}, (b) => {
        b.use(
          Manager,
          block((config: Config) => {
            config.scopeDefaults("foo", { strategies: ["two"], action: "some_bad_action" });
            config.failureApp = FAILURE_APP;
          }),
        );

        b.run(((e: Env) => (e["warden"] as Proxy).authenticateBang({ scope: "foo" })) as never);
      });

      const env = envWithParams("/foo");
      env["rack.session"] = {};
      await rbProcCall(builder.toApp(), env);
      const request = new Request(env);
      expect(request.path).toBe("/some_bad_action");
    });

    it("should allow me to set store, false on a given scope", async () => {
      captures = [];
      const warden: Proxy[] = [];
      const builder = new Builder(null, {}, (b) => {
        b.use(
          Manager,
          block((config: Config) => {
            config.defaultStrategies("one");
            config.defaultStrategies("two", "one", { scope: "foo" });
            config.defaultStrategies("two", "one", { scope: "bar" });

            config.scopeDefaults("bar", { store: false });
            config.scopeDefaults("baz", { store: false });
            config.failureApp = FAILURE_APP;
          }),
        );
        b.run((async (e: Env) => {
          const w = e["warden"] as Proxy;
          await w.authenticate();
          await w.authenticate({ scope: "foo" });
          await w.authenticate("one", { scope: "bar" });
          await w.authenticate("one", { scope: "baz", store: true });
          warden.push(w);
          captures.push("complete");
          return new Response("OK").finish();
        }) as never);
      });
      const session: Env = (env["rack.session"] = {});
      await rbProcCall(builder.toApp(), env);
      expect(captures).toContain("complete");
      const w = warden[0];
      expect(await w.user()).toBe("User");
      expect(await w.user("foo")).toBe("User");
      expect(await w.user("bar")).toBe("User");
      expect(await w.user("baz")).toBe("User");
      expect(session["warden.user.default.key"]).toBe("User");
      expect(session["warden.user.foo.key"]).toBe("User");
      expect("warden.user.bar.key" in session).toBe(false);
      expect(session["warden.user.bar.key"] ?? null).toBeNull();
      expect(session["warden.user.baz.key"]).toBe("User");
    });
  });

  describe("#asset_request?", () => {
    let assetRegex: RegExp;

    beforeEach(() => {
      assetRegex = /^\/assets\//;
      testModeBang();
      Warden.setAssetPaths!(assetRegex);
    });

    it("should return true if PATH_INFO is in asset list", async () => {
      const env = envWithParams("/assets/fun.gif");
      await setupRack(successApp()).call(env);
      const proxy = env["warden"] as Proxy;

      expect(proxy.env["PATH_INFO"]).toMatch(assetRegex);
      expect(proxy.isAssetRequest()).toBeTruthy();
    });

    it("should return false if PATH_INFO is not in asset list", async () => {
      const env = envWithParams("/home");
      await setupRack(successApp()).call(env);
      const proxy = env["warden"] as Proxy;

      expect(proxy.env["PATH_INFO"]).not.toMatch(assetRegex);
      expect(proxy.isAssetRequest()).toBeFalsy();
    });
  });
});
