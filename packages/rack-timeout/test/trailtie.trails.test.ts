import "@blazetrails/actionpack";
import type { MiddlewareStack } from "@blazetrails/actionpack/action-dispatch";
import { Application, Trails } from "@blazetrails/trailties";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import "../lib/rack-timeout.js";

describe("Rack::Timeout::Trailtie", () => {
  const env = String(Trails.env);

  beforeAll(async () => {
    Trails.env = "development";
    class App extends Application {}
    Application.register(App, import.meta.dirname);
    const config = Trails.application!.config;
    config.eagerLoad = false;
    config.secretKeyBase = "secret";
    await Trails.initializeBang();
  });

  afterAll(() => {
    Trails.env = env;
  });

  const names = () =>
    (Trails.application!.config.middleware as MiddlewareStack).middlewares.map((m) => m.name);

  it("inserts the middleware after ActionDispatch::RequestId", () => {
    const at = names().indexOf("ActionDispatch::RequestId");
    expect(at).not.toBe(-1);
    expect(names()[at + 1]).toBe("Rack::Timeout");
  });

  it("does not insert it in the test environment", async () => {
    Trails.env = "test";
    const { Trailtie } = await import("../lib/timeout/trails.js");
    const before = names();
    const initializer = Trailtie.initializers.find((i) => i.name === "rack-timeout.prepend")!;
    await initializer.bind(Trails.application!).run(Trails.application);
    expect(names()).toEqual(before);
  });
});
