import { Builder, Response } from "@blazetrails/rack";
import { block } from "@blazetrails/ruby-compat/hash";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import type { Config } from "../lib/config.js";
import { Manager } from "../lib/manager.js";
import { Proxy } from "../lib/proxy.js";
import { Strategies } from "../lib/strategies.js";
import type { Base } from "../lib/strategies/base.js";
import { loadStrategies } from "./helpers/load-strategies.js";
import { envWithParams, setupRack, successApp } from "./helpers/request-helper.js";

type Env = Record<string, unknown>;

let count = 0;
let throwCount = 0;

class ResubmittingMiddleware {
  static app: unknown = null;

  constructor(app: unknown) {
    ResubmittingMiddleware.app = app;
  }

  static call(env: Env): unknown {
    if (count > 1) {
      return new Response("Bad", 401);
    } else {
      count += 1;
      return rbProcCall(ResubmittingMiddleware.app, env);
    }
  }

  call(env: Env): unknown {
    count += 1;
    return rbProcCall(ResubmittingMiddleware.app, env);
  }
}

beforeEach(() => loadStrategies());

describe("Warden::Manager", () => {
  it("should insert a Proxy object into the rack env", async () => {
    const env = envWithParams();
    await setupRack(successApp()).call(env);
    expect(env["warden"]).toBeInstanceOf(Proxy);
  });

  describe("thrown auth", () => {
    describe("Failure", () => {
      it("should respond with a 401 response if the strategy fails authentication", async () => {
        const env = envWithParams("/", { foo: "bar" });
        const app = async (_env: Env) => {
          await (_env["warden"] as Proxy).authenticate("failz");
          kernelThrow("warden", { action: "unauthenticated" });
        };
        const result = (await setupRack(app).call(env)) as unknown[];
        expect(result[0]).toBe(401);
      });

      it("should use the failure message given to the failure method", async () => {
        const env = envWithParams("/", {});
        const app = async (_env: Env) => {
          await (_env["warden"] as Proxy).authenticate("failz");
          kernelThrow("warden");
        };
        const failApp = (_env: Env) => [401, { "Content-Type": "text/plain" }, ["You Fail!"]];
        const result = (await setupRack(app, { failureApp: failApp }).call(env)) as unknown[];
        expect(result.at(-1)).toEqual(["You Fail!"]);
      });

      it("should set the message from the winning strategy in warden.options hash", async () => {
        const env = envWithParams("/", {});
        const app = async (_env: Env) => {
          await (_env["warden"] as Proxy).authenticate("failz");
          kernelThrow("warden");
        };
        await setupRack(app).call(env);
        expect((env["warden.options"] as Env).message).toBe("The Fails Strategy Has Failed You");
      });

      it("should render the failure app when there's a failure", async () => {
        const app = async (e: Env) => {
          if (!(await (e["warden"] as Proxy).isAuthenticated("failz"))) {
            kernelThrow("warden", { action: "unauthenticated" });
          }
        };
        const failApp = (_e: Env) => [401, { "Content-Type": "text/plain" }, ["Failure App"]];
        const result = (await setupRack(app, { failureApp: failApp }).call(
          envWithParams(),
        )) as unknown[];
        expect(result.at(-1)).toEqual(["Failure App"]);
      });

      it("should call failure app if warden is thrown even after successful authentication", async () => {
        const env = envWithParams("/", {});
        const app = async (_env: Env) => {
          await (_env["warden"] as Proxy).authenticate("pass");
          kernelThrow("warden");
        };
        const failApp = (_env: Env) => [401, { "Content-Type": "text/plain" }, ["You Fail!"]];
        const result = (await setupRack(app, { failureApp: failApp }).call(env)) as unknown[];
        expect(result[0]).toBe(401);
        expect(result.at(-1)).toEqual(["You Fail!"]);
      });

      it("should set the attempted url in warden.options hash", async () => {
        const env = envWithParams("/access/path", {});
        const app = async (_env: Env) => {
          await (_env["warden"] as Proxy).authenticate("pass");
          kernelThrow("warden");
        };
        const result = (await setupRack(app).call(env)) as unknown[];
        expect(result[0]).toBe(401);
        expect((env["warden.options"] as Env).attemptedPath).toBe("/access/path");
      });

      it("should set action in warden.options if overridden", async () => {
        const env = envWithParams("/access/path", {});
        const app = async (_env: Env) => {
          await (_env["warden"] as Proxy).authenticate("pass");
          kernelThrow("warden", { action: "differentAction" });
        };
        const result = (await setupRack(app).call(env)) as unknown[];
        expect(result[0]).toBe(401);
        expect((env["warden.options"] as Env).action).toBe("differentAction");
      });

      it("should catch a resubmitted request", async () => {
        count = 0;
        throwCount = 0;
        const env = envWithParams("/foo");

        const app = (_e: Env) => {
          throwCount += 1;
          kernelThrow("warden");
        };

        const builder = new Builder(null, {}, (b) => {
          b.use(ResubmittingMiddleware);
          b.use(
            Manager,
            block((config: Config) => {
              config.failureApp = ResubmittingMiddleware;
            }),
          );
          b.run(app as never);
        });

        const result = (await rbProcCall(builder.toApp(), env)) as unknown[];
        expect(result[0]).toBe(401);
        expect(result[2]).toEqual(["Bad"]);
        expect(throwCount).toBe(2);
      });

      it("should use the default scopes action when a bare throw is used", async () => {
        const env = envWithParams("/", { foo: "bar" });
        let action: unknown = null;

        const failure = (_env: Env) => {
          action = _env["PATH_INFO"];
          return [401, {}, ["fail"]];
        };

        const app = (_env: Env) => {
          kernelThrow("warden");
        };
        const result = (await setupRack(app, {
          failureApp: failure,
          configurator: (c: Config) =>
            c.scopeDefaults("default", { action: "my_action", strategies: ["password"] }),
        }).call(env)) as unknown[];

        expect(action).toBe("/my_action");
        expect(result[0]).toBe(401);
      });
    });
  });

  describe("integrated strategies", () => {
    const RAS = Strategies;
    let app: Builder;

    beforeEach(() => {
      Strategies.clearBang();
      app = setupRack(null, {}, async (env: Env) => {
        await (env["warden"] as Proxy).authenticateBang("foobar");
        return [200, { "Content-Type": "text/plain" }, ["Foo Is A Winna"]];
      });
    });

    describe("redirecting", () => {
      it("should redirect with a message", async () => {
        RAS.add("foobar", null, function () {
          rbModDefineMethod(this, "authenticateBang", function (this: Base) {
            return this.redirectBang(
              "/foo/bar",
              { foo: "bar" },
              { message: "custom redirection message" },
            );
          });
        });
        const result = (await app.call(envWithParams())) as [number, Env, unknown];
        expect(result[0]).toBe(302);
        expect(result[1]["Location"]).toBe("/foo/bar?foo=bar");
        expect(result[2]).toEqual(["custom redirection message"]);
      });

      it("should redirect with a default message", async () => {
        RAS.add("foobar", null, function () {
          rbModDefineMethod(this, "authenticateBang", function (this: Base) {
            return this.redirectBang("/foo/bar", { foo: "bar" });
          });
        });
        const result = (await app.call(envWithParams())) as [number, Env, unknown];
        expect(result[0]).toBe(302);
        expect(result[1]["Location"]).toBe("/foo/bar?foo=bar");
        expect(result[2]).toEqual(["You are being redirected to /foo/bar?foo=bar"]);
      });

      it("should redirect with a permanent redirect", async () => {
        RAS.add("foobar", null, function () {
          rbModDefineMethod(this, "authenticateBang", function (this: Base) {
            return this.redirectBang("/foo/bar", {}, { permanent: true });
          });
        });
        const result = (await app.call(envWithParams())) as [number, Env, unknown];
        expect(result[0]).toBe(301);
      });

      it("should redirect with a content type", async () => {
        RAS.add("foobar", null, function () {
          rbModDefineMethod(this, "authenticateBang", function (this: Base) {
            return this.redirectBang("/foo/bar", { foo: "bar" }, { contentType: "text/xml" });
          });
        });
        const result = (await app.call(envWithParams())) as [number, Env, unknown];
        expect(result[0]).toBe(302);
        expect(result[1]["Location"]).toBe("/foo/bar?foo=bar");
        expect(result[1]["Content-Type"]).toBe("text/xml");
      });

      it("should redirect with a default content type", async () => {
        RAS.add("foobar", null, function () {
          rbModDefineMethod(this, "authenticateBang", function (this: Base) {
            return this.redirectBang("/foo/bar", { foo: "bar" });
          });
        });
        const result = (await app.call(envWithParams())) as [number, Env, unknown];
        expect(result[0]).toBe(302);
        expect(result[1]["Location"]).toBe("/foo/bar?foo=bar");
        expect(result[1]["Content-Type"]).toBe("text/plain");
      });
    });

    describe("failing", () => {
      it("should fail according to the failure app", async () => {
        RAS.add("foobar", null, function () {
          rbModDefineMethod(this, "authenticateBang", function (this: Base) {
            return this.failBang();
          });
        });
        const env = envWithParams();
        const result = (await app.call(env)) as unknown[];
        expect(result[0]).toBe(401);
        expect(result[2]).toEqual(["You Fail!"]);
        expect(env["PATH_INFO"]).toBe("/unauthenticated");
      });

      it("should allow you to customize the response", async () => {
        const app = (e: Env) => {
          (e["warden"] as Proxy).customFailureBang();
          return [401, { "Content-Type": "text/plain" }, ["Fail From The App"]];
        };
        const env = envWithParams();
        const result = (await setupRack(app).call(env)) as unknown[];
        expect(result[0]).toBe(401);
        expect(result[2]).toEqual(["Fail From The App"]);
      });

      it("should allow you to customize the response without the explicit call to custom_failure! if not intercepting 401", async () => {
        const app = (_e: Env) => [401, { "Content-Type": "text/plain" }, ["Fail From The App"]];
        const env = envWithParams();
        const result = (await setupRack(app, { intercept401: false }).call(env)) as unknown[];
        expect(result[0]).toBe(401);
        expect(result[2]).toEqual(["Fail From The App"]);
      });

      it("should render the failure application for a 401 if no custom_failure flag is set", async () => {
        const app = (_e: Env) => [401, { "Content-Type": "text/plain" }, ["Fail From The App"]];
        const result = (await setupRack(app).call(envWithParams())) as unknown[];
        expect(result[0]).toBe(401);
        expect(result[2]).toEqual(["You Fail!"]);
      });
    });

    describe("custom rack response", () => {
      it("should return a custom rack response", async () => {
        RAS.add("foobar", null, function () {
          rbModDefineMethod(this, "authenticateBang", function (this: Base) {
            return this.customBang([
              523,
              { "Content-Type": "text/plain", "Custom-Header": "foo" },
              ["Custom Stuff"],
            ]);
          });
        });
        const result = (await app.call(envWithParams())) as [number, Env, unknown];
        expect(result[0]).toBe(523);
        expect(result[1]["Custom-Header"]).toBe("foo");
        expect(result[2]).toEqual(["Custom Stuff"]);
      });
    });

    describe("app returns Rack::Response", () => {
      it("should return it", async () => {
        RAS.add("foobar", null, function () {
          rbModDefineMethod(this, "authenticateBang", function (this: Base) {
            return this.customBang(new Response(["body"], 201, { "Content-Type": "text/plain" }));
          });
        });
        const result = (await app.call(envWithParams())) as Response;
        expect(result.status).toBe(201);
        expect(result.body).toEqual(["body"]);
        expect(result.headers["content-type"]).toBe("text/plain");
      });
    });

    describe("success", () => {
      it("should pass through to the application when there is success", async () => {
        RAS.add("foobar", null, function () {
          rbModDefineMethod(this, "authenticateBang", function (this: Base) {
            return this.successBang("A User");
          });
        });
        const env = envWithParams();
        const result = (await app.call(env)) as unknown[];
        expect(result[0]).toBe(200);
        expect(result[2]).toEqual(["Foo Is A Winna"]);
      });
    });
  });

  it("should allow me to set a different default scope for warden", () => {
    new Builder(null, {}, (b) => {
      b.use(
        Manager,
        { defaultScope: "default" },
        block((manager: Config) => {
          expect(manager.defaultScope).toBe("default");
          manager.defaultScope = "other";
          expect(manager.defaultScope).toBe("other");
        }),
      );
    });
  });

  it("should allow me to access strategies through manager", () => {
    new Builder(null, {}, (b) => {
      b.use(
        Manager,
        block((manager: Config) => {
          expect(manager.strategies()).toBe(Strategies);
        }),
      );
    });
  });
});
