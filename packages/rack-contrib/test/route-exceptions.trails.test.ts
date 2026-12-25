import { MockRequest, type RackApp, type RackEnv } from "@blazetrails/rack";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { kernelThrow, kernelCatch } from "@blazetrails/ruby-compat/kernel-catch";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { afterEach, describe, expect, it } from "vitest";
import { RouteExceptions } from "../lib/contrib/route-exceptions.js";
import { toA } from "./support/to-a.js";

describe("Rack::RouteExceptions", () => {
  const defaults = [...RouteExceptions.ROUTES];
  afterEach(() => {
    RouteExceptions.ROUTES.splice(0, RouteExceptions.ROUTES.length, ...defaults);
  });

  const app: RackApp = async (env) => {
    if (env["PATH_INFO"] === "/boom") throw new ArgumentError("boom");
    return [200, {}, [env["PATH_INFO"] as string]];
  };

  it("sends any exception to /error/internal by default", async () => {
    const env: RackEnv = MockRequest.envFor("/boom");
    const [, , body] = await new RouteExceptions(app).call(env);
    expect(await toA(body)).toEqual(["/error/internal"]);
    expect(env["rack.route_exceptions.path_info"]).toBe("/boom");
    expect(env["rack.route_exceptions.exception"]).toBeInstanceOf(ArgumentError);
    expect(env["rack.route_exceptions.returned"]).toBeNull();
  });

  it("sends a native error to the route of Exception, or of StandardError", async () => {
    const native: RackApp = async (env) => {
      if (env["PATH_INFO"] === "/boom") throw new TypeError("boom");
      return [200, {}, [env["PATH_INFO"] as string]];
    };
    const [, , body] = await new RouteExceptions(native).call(MockRequest.envFor("/boom"));
    expect(await toA(body)).toEqual(["/error/internal"]);

    RouteExceptions.ROUTES.length = 0;
    RouteExceptions.route(ArgumentError, "/argument");
    RouteExceptions.route(StandardError, "/standard");
    const [, , standard] = await new RouteExceptions(native).call(MockRequest.envFor("/boom"));
    expect(await toA(standard)).toEqual(["/standard"]);
  });

  it("sends a class to its own path, replacing an earlier route for it", async () => {
    RouteExceptions.ROUTES.length = 0;
    RouteExceptions.route(ArgumentError, "/first");
    RouteExceptions.set(ArgumentError, "/argument");
    expect(RouteExceptions.ROUTES).toEqual([[ArgumentError, "/argument"]]);
    const [, , body] = await new RouteExceptions(app).call(MockRequest.envFor("/boom"));
    expect(await toA(body)).toEqual(["/argument"]);
  });

  it("raises an exception the error path raises, and one no route names", async () => {
    const failing: RackApp = async () => {
      throw new ArgumentError("again");
    };
    await expect(new RouteExceptions(failing).call(MockRequest.envFor("/"))).rejects.toThrow(
      "again",
    );
    RouteExceptions.ROUTES.length = 0;
    await expect(new RouteExceptions(app).call(MockRequest.envFor("/boom"))).rejects.toThrow(
      ArgumentError,
    );
  });

  it("leaves a throw to its catch", async () => {
    const throwing: RackApp = async () => kernelThrow("done", "caught");
    const result = await kernelCatch("done", () =>
      new RouteExceptions(throwing).call(MockRequest.envFor("/")),
    );
    expect(result).toBe("caught");
  });
});
