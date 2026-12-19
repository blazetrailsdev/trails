import type {} from "@blazetrails/vitest-matchers";
import { include } from "@blazetrails/ruby-compat/include";
import { describe, expect, it, vi } from "vitest";
import { OmniAuth } from "../lib/omniauth.js";
import { Strategy } from "../lib/strategy.js";
import "./helper.js";

describe("OmniAuth", () => {
  describe(".strategies", () => {
    it("increases when a new strategy is made", () => {
      const before = OmniAuth.strategies().length;
      class ExampleStrategy {}
      include(ExampleStrategy, Strategy);
      expect(OmniAuth.strategies().length - before).toBe(1);
      expect(OmniAuth.strategies().at(-1)).toBe(ExampleStrategy);
    });

    it("starts as a memoized empty array", () => {
      const oldStrategies = OmniAuth._strategies;
      try {
        OmniAuth._strategies = null;
        const strategies = OmniAuth.strategies();
        expect(strategies).toEqual([]);
        expect(OmniAuth.strategies()).toBe(strategies);
      } finally {
        OmniAuth._strategies = oldStrategies;
      }
    });
  });

  describe(".config", () => {
    it("returns the configuration singleton", () => {
      expect(OmniAuth.config()).toBe(OmniAuth.Configuration.instance());
    });
  });

  describe(".configure", () => {
    it("yields the configuration", () => {
      let yielded: unknown = null;
      OmniAuth.configure((config) => {
        yielded = config;
      });
      expect(yielded).toBe(OmniAuth.config());
    });

    it("returns the block result", () => {
      expect(OmniAuth.configure(() => "configured")).toBe("configured");
    });
  });

  describe(".logger", () => {
    it("calls through to the configured logger", () => {
      const config = vi
        .spyOn(OmniAuth, "config")
        .mockReturnValue({ logger: "foo" } as unknown as ReturnType<typeof OmniAuth.config>);
      try {
        expect(OmniAuth.logger()).toBe("foo");
      } finally {
        config.mockRestore();
      }
    });
  });

  describe(".mock_auth_for", () => {
    let oldMockAuth: ReturnType<typeof OmniAuth.config>["mockAuth"];

    function withMockAuth(fn: () => void): void {
      oldMockAuth = OmniAuth.config().mockAuth;
      OmniAuth.config().mockAuth = { ...oldMockAuth };
      try {
        fn();
      } finally {
        OmniAuth.config().mockAuth = oldMockAuth;
      }
    }

    it("returns the mock for the provider", () => {
      withMockAuth(() => {
        (OmniAuth.config().mockAuth as Record<string, unknown>)["twitter"] = "invalid_credentials";
        expect(OmniAuth.mockAuthFor("twitter")).toBe("invalid_credentials");
      });
    });

    it("falls back to the default mock", () => {
      withMockAuth(() => {
        expect(OmniAuth.mockAuthFor("twitter")).toBe(OmniAuth.config().mockAuth["default"]);
      });
    });

    it("returns nil without a provider or default mock", () => {
      withMockAuth(() => {
        OmniAuth.config().mockAuth = {};
        expect(OmniAuth.mockAuthFor("twitter")).toBeNull();
      });
    });
  });
});
