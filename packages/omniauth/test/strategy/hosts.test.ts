import { MockRequest } from "@blazetrails/rack";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OmniAuth } from "../../lib/omniauth.js";
import { ExampleStrategy } from "../helper.js";

type Env = Record<string, unknown>;

describe("hosts", () => {
  const app = (_env: Env) => [200, {}, ["ok"]];
  let options: Record<string, unknown>;
  let memo: ExampleStrategy | null;
  const strategy = () => (memo ??= new ExampleStrategy(app, options));

  beforeEach(() => {
    options = {};
    memo = null;
  });

  afterEach(() => {
    OmniAuth.config().allowedHosts = null;
    OmniAuth.config().fullHost = null;
    vi.restoreAllMocks();
  });

  function envFor(path: string, headers: Env = {}): Env {
    return MockRequest.envFor(`http://app.example${path}`, {
      ":method": "POST",
      "rack.session": {},
      ...headers,
    });
  }

  function requestPhase(headers: Env = {}): Promise<unknown> {
    return strategy().call(envFor("/auth/test", headers));
  }

  function callbackPhase(headers: Env = {}): Promise<unknown> {
    return strategy().call(envFor("/auth/test/callback", headers));
  }

  const expectInvalidHost = (): void => {
    expect(strategy().lastEnv).toBeNull();
    expect(strategy().env["omniauth.error.type"]).toBe("invalid-host");
    expect(strategy().env["omniauth.error"]).toBeInstanceOf(OmniAuth.Error);
    expect((strategy().env["omniauth.error"] as Error).message).toBe(
      "The request host is not in OmniAuth.config.allowed_hosts",
    );
  };

  describe("with allowed hosts", () => {
    beforeEach(() => {
      OmniAuth.config().allowedHosts = ["app.example", /[a-z]+\.app\.example/];
    });

    it("runs the request phase for an allowed host, ignoring case", async () => {
      await requestPhase({ HTTP_HOST: "APP.example" });
      expect(strategy().lastEnv).not.toBeNull();
    });

    it("runs the request phase for a host a regexp matches", async () => {
      await requestPhase({ HTTP_HOST: "tenant.app.example" });
      expect(strategy().lastEnv).not.toBeNull();
    });

    it("fails the request phase with :invalid_host for a forged X-Forwarded-Host", async () => {
      const response = (await requestPhase({ HTTP_X_FORWARDED_HOST: "evil.example" })) as unknown[];
      expect(response[0]).toBe(302);
      expectInvalidHost();
    });

    it("fails the callback phase with :invalid_host for a forged Host", async () => {
      await callbackPhase({ HTTP_HOST: "evil.example" });
      expectInvalidHost();
    });

    it("runs the callback phase for an allowed host", async () => {
      await callbackPhase();
      expect(strategy().lastEnv).not.toBeNull();
    });

    it("requires a string or regexp to match the whole host", async () => {
      await requestPhase({ HTTP_HOST: "app.example.evil.example" });
      expectInvalidHost();
      await requestPhase({ HTTP_HOST: "evil.tenant.app.example.net" });
      expectInvalidHost();
    });

    it("fails when the request has no host", async () => {
      const env = envFor("/auth/test");
      delete env["HTTP_HOST"];
      delete env["SERVER_NAME"];
      await strategy().call(env);
      expectInvalidHost();
    });

    it("doesn't check the host when OmniAuth.config.full_host is set", async () => {
      OmniAuth.config().fullHost = "https://app.example";
      await requestPhase({ HTTP_HOST: "evil.example" });
      expect(strategy().lastEnv).not.toBeNull();
    });

    describe("and a nil full_host option", () => {
      beforeEach(() => {
        options = { fullHost: null };
      });

      it("still checks the host", async () => {
        await requestPhase({ HTTP_HOST: "evil.example" });
        expectInvalidHost();
      });
    });

    describe("and a full_host option", () => {
      beforeEach(() => {
        options = { fullHost: "https://app.example" };
      });

      it("doesn't check the host", async () => {
        await callbackPhase({ HTTP_HOST: "evil.example" });
        expect(strategy().lastEnv).not.toBeNull();
      });
    });
  });

  describe("without allowed hosts", () => {
    const log = () => vi.spyOn(strategy(), "log").mockReturnValue(null);

    it("runs the request phase for any host, warning that the host can be forged", async () => {
      const spy = log();
      await requestPhase({ HTTP_HOST: "evil.example" });
      expect(strategy().lastEnv).not.toBeNull();
      expect(spy).toHaveBeenCalledWith(
        "warn",
        expect.stringMatching(
          /X-Forwarded-Host[\s\S]*OmniAuth\.config\.allowed_hosts = \['example\.com'\]/,
        ),
      );
    });

    it("doesn't warn in the callback phase", async () => {
      const spy = log();
      await callbackPhase();
      expect(strategy().lastEnv).not.toBeNull();
      expect(spy).not.toHaveBeenCalledWith("warn", expect.anything());
    });

    it("doesn't warn when OmniAuth.config.allowed_hosts is set", async () => {
      const spy = log();
      OmniAuth.config().allowedHosts = ["app.example"];
      await requestPhase();
      expect(strategy().lastEnv).not.toBeNull();
      expect(spy).not.toHaveBeenCalledWith("warn", expect.anything());
    });

    describe("with a full_host option", () => {
      beforeEach(() => {
        options = { fullHost: "https://app.example" };
      });

      it("doesn't warn", async () => {
        const spy = log();
        await requestPhase();
        expect(strategy().lastEnv).not.toBeNull();
        expect(spy).not.toHaveBeenCalledWith("warn", expect.anything());
      });
    });
  });
});
