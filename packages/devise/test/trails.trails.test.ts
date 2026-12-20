import { beforeAll, describe, expect, it } from "vitest";
import { Trails } from "@blazetrails/trailties";
import { Manager, Proxy as WardenProxy } from "@blazetrails/warden";
import "./test-helper.js";
import { Devise, Engine, Helpers, TokenGenerator, UrlHelpers } from "../lib/index.js";

describe("Devise::Engine", () => {
  beforeAll(() => Devise.mappings);

  it("is a railtie of the booted application and seats config.devise", () => {
    expect(Devise.Engine).toBe(Engine);
    expect(Trails.application!.config.devise).toBe(Devise);
    expect([...Engine.initializers].map((i) => i.name)).toEqual([
      "devise.deprecator",
      "devise.require_omniauth",
      "devise.url_helpers",
      "devise.omniauth",
      "devise.failure_app",
      "devise.secret_key",
      "devise.configure_zeitwerk",
    ]);
  });

  it("mounts Warden::Manager and stores its config", () => {
    const stack = Trails.application!.middleware as unknown as Iterable<{ klass: unknown }>;
    const middlewares = [...stack].map((m) => m.klass);
    expect(middlewares).toContain(Manager);
    expect(Devise.wardenConfig).not.toBeNull();
    expect(Devise.wardenConfig!.get("intercept401")).toBe(false);
  });

  it("puts a warden proxy on the env of every request", async () => {
    const env: Record<string, unknown> = {
      REQUEST_METHOD: "GET",
      PATH_INFO: "/no/such/route",
      SCRIPT_NAME: "",
      QUERY_STRING: "",
      SERVER_NAME: "example.org",
      SERVER_PORT: "80",
      HTTP_HOST: "example.org",
      "rack.url_scheme": "http",
      "rack.input": null,
    };
    await Promise.resolve(Trails.application!.call(env)).catch(() => null);
    expect(env.warden).toBeInstanceOf(WardenProxy);
  });

  it("builds the token generator from the secret key", () => {
    expect(Devise.secretKey).toBe(Trails.application!.config.devise.secretKey);
    expect(Devise.tokenGenerator).toBeInstanceOf(TokenGenerator);
  });

  it("seats the controller helper modules", () => {
    expect(Devise.helpers.has(Helpers)).toBe(true);
    expect(Devise.Controllers.Helpers).toBe(Helpers);
    expect(Devise.Controllers.UrlHelpers).toBe(UrlHelpers);
  });
});
