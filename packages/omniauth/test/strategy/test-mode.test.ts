import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OmniAuth } from "../../lib/omniauth.js";
import { ExampleStrategy } from "../helper.js";

describe("test mode", () => {
  const app = (env: Record<string, unknown>) => [200, {}, [String("omniauth.auth" in env)]];

  beforeEach(() => {
    OmniAuth.config().testMode = true;
  });

  afterEach(() => {
    OmniAuth.config().testMode = false;
    delete OmniAuth.config().mockAuth["test"];
  });

  const rackEnv = (path: string, props: Record<string, unknown> = {}) => ({
    REQUEST_METHOD: "GET",
    PATH_INFO: path,
    "rack.session": {},
    "rack.input": "",
    ...props,
  });

  it("passes requests outside of authentication to the app without mocking a callback", async () => {
    expect(await new ExampleStrategy(app).call(rackEnv("/elsewhere"))).toEqual([
      200,
      {},
      ["false"],
    ]);
  });

  describe("on the callback path", () => {
    it("runs the setup phase", async () => {
      const strategy = new ExampleStrategy(app, {
        setup: (env: Record<string, unknown>) => (env["setup.ran"] = true),
      });
      await strategy.call(rackEnv("/auth/test/callback"));
      expect(strategy.env["setup.ran"]).toBe(true);
    });

    it("sets omniauth.params to an empty hash when the session has none", async () => {
      const strategy = new ExampleStrategy(app);
      await strategy.call(rackEnv("/auth/test/callback"));
      expect(strategy.env["omniauth.params"]).toEqual({});
    });

    it("does not set omniauth.auth when a failure is mocked", async () => {
      (OmniAuth.config().mockAuth as Record<string, unknown>)["test"] = "invalid-credentials";
      const strategy = new ExampleStrategy(app);
      await strategy.call(rackEnv("/auth/test/callback"));
      expect(strategy.env).not.toHaveKey("omniauth.auth");
      expect(strategy.env["omniauth.error.type"]).toBe("invalid-credentials");
    });
  });
});
