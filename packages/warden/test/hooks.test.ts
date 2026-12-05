import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { MockRequest } from "@blazetrails/rack";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Manager } from "../lib/manager.js";
import type { Proxy } from "../lib/proxy.js";
import { loadStrategies } from "./helpers/load-strategies.js";
import { envWithParams, setupRack, validResponse } from "./helpers/request-helper.js";

type Env = Record<string, unknown>;
type Opts = Record<string, unknown>;

const RAM = Manager;

function fail(): never {
  throw new Error("fail");
}

beforeEach(() => loadStrategies());

describe("standard authentication hooks", () => {
  describe("after_set_user", () => {
    beforeEach(() => {
      RAM._afterSetUser().length = 0;
    });

    afterEach(() => {
      RAM._afterSetUser().length = 0;
    });

    it("should allow me to add an after_set_user hook", () => {
      RAM.afterSetUser((_user: unknown, _auth: Proxy, _opts: Opts) => "boo");
      expect(RAM._afterSetUser().length).toBe(1);
    });

    it("should allow me to add multiple after_set_user hooks", () => {
      RAM.afterSetUser((_user: unknown, _auth: Proxy, _opts: Opts) => "foo");
      RAM.afterSetUser((_u: unknown, _a: Proxy) => "bar");
      expect(RAM._afterSetUser().length).toBe(2);
    });

    it("should run each after_set_user hook after the user is set", async () => {
      RAM.afterSetUser((_u: unknown, a: Proxy, _o: Opts) => {
        a.env["warden.spec.hook.foo"] = "run foo";
      });
      RAM.afterSetUser((_u: unknown, a: Proxy, _o: Opts) => {
        a.env["warden.spec.hook.bar"] = "run bar";
      });
      RAM.afterSetUser((_u: unknown, a: Proxy, _o: Opts) => a.logout());
      const app = async (e: Env) => {
        await (e["warden"] as Proxy).setUser("foo");
        return validResponse();
      };
      const env = envWithParams();
      await setupRack(app).call(env);
      expect(await (env["warden"] as Proxy).user()).toBeNull();
      expect(env["warden.spec.hook.foo"]).toBe("run foo");
      expect(env["warden.spec.hook.bar"]).toBe("run bar");
    });

    it("should not run the event specified with except", async () => {
      RAM.afterSetUser({ except: "setUser" }, (_u: unknown, _a: Proxy, _o: Opts) => fail());
      const app = async (e: Env) => {
        await (e["warden"] as Proxy).setUser("foo");
        return validResponse();
      };
      const env = envWithParams();
      await setupRack(app).call(env);
    });

    it("should only run the event specified with only", async () => {
      RAM.afterSetUser({ only: "setUser" }, (_u: unknown, _a: Proxy, _o: Opts) => fail());
      const app = async (e: Env) => {
        await (e["warden"] as Proxy).authenticate("pass");
        return validResponse();
      };
      const env = envWithParams();
      await setupRack(app).call(env);
    });

    it("should run filters in the given order", async () => {
      RAM.afterSetUser((_u: unknown, a: Proxy, _o: Opts) =>
        (a.env["warden.spec.order"] as number[]).push(2),
      );
      RAM.afterSetUser((_u: unknown, a: Proxy, _o: Opts) =>
        (a.env["warden.spec.order"] as number[]).push(3),
      );
      RAM.prependAfterSetUser((_u: unknown, a: Proxy, _o: Opts) =>
        (a.env["warden.spec.order"] as number[]).push(1),
      );
      const app = async (e: Env) => {
        e["warden.spec.order"] = [];
        await (e["warden"] as Proxy).setUser("foo");
        return validResponse();
      };
      const env = envWithParams();
      await setupRack(app).call(env);
      expect(env["warden.spec.order"]).toEqual([1, 2, 3]);
    });

    describe("after_authentication", () => {
      it("should be a wrapper to after_set_user behavior", async () => {
        RAM.afterAuthentication((_u: unknown, a: Proxy, _o: Opts) => {
          a.env["warden.spec.hook.baz"] = "run baz";
        });
        RAM.afterAuthentication((_u: unknown, a: Proxy, _o: Opts) => {
          a.env["warden.spec.hook.paz"] = "run paz";
        });
        RAM.afterAuthentication((_u: unknown, _a: Proxy, o: Opts) => {
          expect(o.event).toBe("authentication");
        });
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).authenticate("pass");
          return validResponse();
        };
        const env = envWithParams();
        await setupRack(app).call(env);
        expect(env["warden.spec.hook.baz"]).toBe("run baz");
        expect(env["warden.spec.hook.paz"]).toBe("run paz");
      });

      it("should not be invoked on default after_set_user scenario", async () => {
        RAM.afterAuthentication((_u: unknown, _a: Proxy, _o: Opts) => fail());
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).setUser("foo");
          return validResponse();
        };
        const env = envWithParams();
        await setupRack(app).call(env);
      });

      it("should run filters in the given order", async () => {
        RAM.afterAuthentication((_u: unknown, a: Proxy, _o: Opts) =>
          (a.env["warden.spec.order"] as number[]).push(2),
        );
        RAM.afterAuthentication((_u: unknown, a: Proxy, _o: Opts) =>
          (a.env["warden.spec.order"] as number[]).push(3),
        );
        RAM.prependAfterAuthentication((_u: unknown, a: Proxy, _o: Opts) =>
          (a.env["warden.spec.order"] as number[]).push(1),
        );
        const app = async (e: Env) => {
          e["warden.spec.order"] = [];
          await (e["warden"] as Proxy).authenticate("pass");
          return validResponse();
        };
        const env = envWithParams();
        await setupRack(app).call(env);
        expect(env["warden.spec.order"]).toEqual([1, 2, 3]);
      });

      it("should allow me to log out a user in an after_set_user block", async () => {
        RAM.afterSetUser((_u: unknown, a: Proxy, _o: Opts) => a.logout());

        const app = async (e: Env) => {
          await (e["warden"] as Proxy).authenticate("pass");
          return validResponse();
        };
        const env = envWithParams();
        await setupRack(app).call(env);
        expect(await (env["warden"] as Proxy).isAuthenticated()).toBeFalsy();
      });
    });

    describe("after_fetch", () => {
      it("should be a wrapper to after_set_user behavior", async () => {
        RAM.afterFetch((_u: unknown, a: Proxy, _o: Opts) => {
          a.env["warden.spec.hook.baz"] = "run baz";
        });
        RAM.afterFetch((_u: unknown, a: Proxy, _o: Opts) => {
          a.env["warden.spec.hook.paz"] = "run paz";
        });
        RAM.afterFetch((_u: unknown, _a: Proxy, o: Opts) => {
          expect(o.event).toBe("fetch");
        });
        const env = envWithParams();
        await setupRack((_e: Env) => validResponse()).call(env);
        (env["rack.session"] as Env)["warden.user.default.key"] = "Foo";
        expect(await (env["warden"] as Proxy).user()).toBe("Foo");
        expect(env["warden.spec.hook.baz"]).toBe("run baz");
        expect(env["warden.spec.hook.paz"]).toBe("run paz");
      });

      it("should not be invoked on default after_set_user scenario", async () => {
        RAM.afterFetch((_u: unknown, _a: Proxy, _o: Opts) => fail());
        const app = async (e: Env) => {
          await (e["warden"] as Proxy).setUser("foo");
          return validResponse();
        };
        const env = envWithParams();
        await setupRack(app).call(env);
      });

      it("should not be invoked if fetched user is nil", async () => {
        RAM.afterFetch((_u: unknown, _a: Proxy, _o: Opts) => fail());
        const env = envWithParams();
        await setupRack((_e: Env) => validResponse()).call(env);
        (env["rack.session"] as Env)["warden.user.default.key"] = null;
        expect(await (env["warden"] as Proxy).user()).toBeNull();
      });

      it("should run filters in the given order", async () => {
        RAM.afterFetch((_u: unknown, a: Proxy, _o: Opts) =>
          (a.env["warden.spec.order"] as number[]).push(2),
        );
        RAM.afterFetch((_u: unknown, a: Proxy, _o: Opts) =>
          (a.env["warden.spec.order"] as number[]).push(3),
        );
        RAM.prependAfterFetch((_u: unknown, a: Proxy, _o: Opts) =>
          (a.env["warden.spec.order"] as number[]).push(1),
        );
        const app = async (e: Env) => {
          e["warden.spec.order"] = [];
          (e["rack.session"] as Env)["warden.user.default.key"] = "Foo";
          await (e["warden"] as Proxy).user();
          return validResponse();
        };
        const env = envWithParams();
        await setupRack(app).call(env);
        expect(env["warden.spec.order"]).toEqual([1, 2, 3]);
      });
    });
  });

  describe("after_failed_fetch", () => {
    beforeEach(() => {
      RAM._afterFailedFetch().length = 0;
    });

    afterEach(() => {
      RAM._afterFailedFetch().length = 0;
    });

    it("should not be called when user is fetched", async () => {
      RAM.afterFailedFetch((_u: unknown, _a: Proxy, _o: Opts) => fail());
      const env = envWithParams();
      await setupRack((_e: Env) => validResponse()).call(env);
      (env["rack.session"] as Env)["warden.user.default.key"] = "Foo";
      expect(await (env["warden"] as Proxy).user()).toBe("Foo");
    });

    it("should be called if fetched user is nil", async () => {
      let calls = 0;
      RAM.afterFailedFetch((_u: unknown, _a: Proxy, _o: Opts) => (calls += 1));
      const env = envWithParams();
      await setupRack((_e: Env) => validResponse()).call(env);
      expect(await (env["warden"] as Proxy).user()).toBeNull();
      expect(calls).toBe(1);
    });
  });

  describe("before_failure", () => {
    beforeEach(() => {
      RAM._beforeFailure().length = 0;
    });

    afterEach(() => {
      RAM._beforeFailure().length = 0;
    });

    it("should allow me to add a before_failure hook", () => {
      RAM.beforeFailure((_env: Env, _opts: Opts) => "foo");
      expect(RAM._beforeFailure().length).toBe(1);
    });

    it("should allow me to add multiple before_failure hooks", () => {
      RAM.beforeFailure((_env: Env, _opts: Opts) => "foo");
      RAM.beforeFailure((_env: Env, _opts: Opts) => "bar");
      expect(RAM._beforeFailure().length).toBe(2);
    });

    it("should run each before_failure hooks before failing", async () => {
      RAM.beforeFailure((e: Env, _o: Opts) => {
        e["warden.spec.before_failure.foo"] = "foo";
      });
      RAM.beforeFailure((e: Env, _o: Opts) => {
        e["warden.spec.before_failure.bar"] = "bar";
      });
      const app = async (e: Env) => {
        await (e["warden"] as Proxy).authenticateBang("failz");
        return validResponse();
      };
      const env = envWithParams();
      await setupRack(app).call(env);
      expect(env["warden.spec.before_failure.foo"]).toBe("foo");
      expect(env["warden.spec.before_failure.bar"]).toBe("bar");
    });

    it("should run filters in the given order", async () => {
      RAM.beforeFailure((e: Env, _o: Opts) => (e["warden.spec.order"] as number[]).push(2));
      RAM.beforeFailure((e: Env, _o: Opts) => (e["warden.spec.order"] as number[]).push(3));
      RAM.prependBeforeFailure((e: Env, _o: Opts) => (e["warden.spec.order"] as number[]).push(1));
      const app = async (e: Env) => {
        e["warden.spec.order"] = [];
        await (e["warden"] as Proxy).authenticateBang("failz");
        return validResponse();
      };
      const env = envWithParams();
      await setupRack(app).call(env);
      expect(env["warden.spec.order"]).toEqual([1, 2, 3]);
    });
  });

  describe("before_logout", () => {
    beforeEach(() => {
      RAM._beforeLogout().length = 0;
    });

    afterEach(() => {
      RAM._beforeLogout().length = 0;
    });

    it("should allow me to add an before_logout hook", () => {
      RAM.beforeLogout((_user: unknown, _auth: Proxy, _scopes: Opts) => "foo");
      expect(RAM._beforeLogout().length).toBe(1);
    });

    it("should allow me to add multiple after_authentication hooks", () => {
      RAM.beforeLogout((_u: unknown, _a: Proxy, _o: Opts) => "bar");
      RAM.beforeLogout((_u: unknown, _a: Proxy, _o: Opts) => "baz");
      expect(RAM._beforeLogout().length).toBe(2);
    });

    it("should run each before_logout hook before logout is run", async () => {
      RAM.beforeLogout((_u: unknown, a: Proxy, _o: Opts) => {
        a.env["warden.spec.hook.lorem"] = "run lorem";
      });
      RAM.beforeLogout((_u: unknown, a: Proxy, _o: Opts) => {
        a.env["warden.spec.hook.ipsum"] = "run ipsum";
      });
      const app = async (e: Env) => {
        await (e["warden"] as Proxy).authenticate("pass");
        return validResponse();
      };
      const env = envWithParams();
      await setupRack(app).call(env);
      await (env["warden"] as Proxy).logout();
      expect(env["warden.spec.hook.lorem"]).toBe("run lorem");
      expect(env["warden.spec.hook.ipsum"]).toBe("run ipsum");
    });

    it("should run before_logout hook for a specified scope", async () => {
      RAM.beforeLogout({ scope: "scope1" }, (_u: unknown, a: Proxy, _o: Opts) =>
        (a.env["warden.spec.hook.a"] as string[]).push("scope1"),
      );
      RAM.beforeLogout({ scope: ["scope2"] }, (_u: unknown, a: Proxy, _o: Opts) =>
        (a.env["warden.spec.hook.b"] as string[]).push("scope2"),
      );

      const app = async (e: Env) => {
        await (e["warden"] as Proxy).authenticate("pass", { scope: "scope1" });
        await (e["warden"] as Proxy).authenticate("pass", { scope: "scope2" });
        return validResponse();
      };
      const env = envWithParams();
      env["warden.spec.hook.a"] ??= [];
      env["warden.spec.hook.b"] ??= [];
      await setupRack(app).call(env);

      await (env["warden"] as Proxy).logout("scope1");
      expect(env["warden.spec.hook.a"]).toEqual(["scope1"]);
      expect(env["warden.spec.hook.b"]).toEqual([]);

      await (env["warden"] as Proxy).logout("scope2");
      expect(env["warden.spec.hook.a"]).toEqual(["scope1"]);
      expect(env["warden.spec.hook.b"]).toEqual(["scope2"]);
    });

    it("should run filters in the given order", async () => {
      RAM.beforeLogout((_u: unknown, a: Proxy, _o: Opts) =>
        (a.env["warden.spec.order"] as number[]).push(2),
      );
      RAM.beforeLogout((_u: unknown, a: Proxy, _o: Opts) =>
        (a.env["warden.spec.order"] as number[]).push(3),
      );
      RAM.prependBeforeLogout((_u: unknown, a: Proxy, _o: Opts) =>
        (a.env["warden.spec.order"] as number[]).push(1),
      );
      const app = async (e: Env) => {
        e["warden.spec.order"] = [];
        await (e["warden"] as Proxy).authenticate("pass");
        await (e["warden"] as Proxy).logout();
        return validResponse();
      };
      const env = envWithParams();
      await setupRack(app).call(env);
      expect(env["warden.spec.order"]).toEqual([1, 2, 3]);
    });
  });

  describe("on_request", () => {
    let oldOnRequest: ReturnType<typeof RAM._onRequest>;

    beforeEach(() => {
      oldOnRequest = [...RAM._onRequest()];
      RAM._onRequest().length = 0;
    });

    afterEach(() => {
      RAM._onRequest().length = 0;
      RAM._onRequest().push(...oldOnRequest);
    });

    it("should allow me to add an on_request hook", () => {
      RAM.onRequest((_proxy: Proxy) => "foo");
      expect(RAM._onRequest().length).toBe(1);
    });

    it("should allow me to add multiple on_request hooks", () => {
      RAM.onRequest((_proxy: Proxy) => "foo");
      RAM.onRequest((_proxy: Proxy) => "bar");
      expect(RAM._onRequest().length).toBe(2);
    });

    it("should run each on_request hooks when initializing", async () => {
      RAM.onRequest((proxy: Proxy) => {
        proxy.env["warden.spec.on_request.foo"] = "foo";
      });
      RAM.onRequest((proxy: Proxy) => {
        proxy.env["warden.spec.on_request.bar"] = "bar";
      });
      const app = (_e: Env) => validResponse();
      const env = envWithParams();
      await setupRack(app).call(env);
      expect(env["warden.spec.on_request.foo"]).toBe("foo");
      expect(env["warden.spec.on_request.bar"]).toBe("bar");
    });

    it("should run filters in the given order", async () => {
      RAM.onRequest((proxy: Proxy) => (proxy.env["warden.spec.order"] as number[]).push(2));
      RAM.onRequest((proxy: Proxy) => (proxy.env["warden.spec.order"] as number[]).push(3));
      RAM.prependOnRequest((proxy: Proxy) => (proxy.env["warden.spec.order"] as number[]).push(1));
      const app = (_e: Env) => validResponse();
      const env = MockRequest.envFor("/", { "warden.spec.order": [] });
      await setupRack(app).call(env);
      expect(env["warden.spec.order"]).toEqual([1, 2, 3]);
    });

    it("should have the proxy on env in on_request", async () => {
      let warden: unknown = null;
      RAM.onRequest((proxy: Proxy) => (warden = proxy.env["warden"]));
      const app = (_e: Env) => validResponse();
      const env = envWithParams();
      await setupRack(app).call(env);
      expect(warden).toBe(env["warden"]);
    });

    it("should be able to throw in on_request", async () => {
      RAM.onRequest((_proxy: Proxy) => kernelThrow("warden"));
      const app = (_e: Env) => validResponse();
      const env = envWithParams();
      const result = (await setupRack(app).call(env)) as unknown[];
      expect(result[0]).toBe(401);
    });
  });
});
