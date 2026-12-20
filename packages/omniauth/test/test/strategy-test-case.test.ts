import { MockRequest } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { describe, expect, it, vi } from "vitest";
import { Developer } from "../../lib/strategies/developer.js";
import { StrategyTestCase } from "../../lib/test/strategy-test-case.js";
import "../helper.js";

type Env = Record<string, unknown>;

describe("OmniAuth::Test::StrategyTestCase", () => {
  class Counter {
    constructor(
      readonly app: unknown,
      readonly key = "count",
    ) {}

    call(env: Env): unknown {
      const session = env["rack.session"] as Record<string, number>;
      session[this.key] = (Object.hasOwn(session, this.key) ? session[this.key] : 0) + 1;
      return rbProcCall(this.app, env);
    }
  }

  function testCase(overrides: Record<string, unknown> = {}) {
    let rackSession: Session | null = null;
    const host = {
      ...StrategyTestCase,
      strategy: (): unknown[] => [Developer],
      lastRequest: () => rackSession!.lastRequest(),
      get: (path: string) => (rackSession ??= new Session(host.app() as never)).get(path),
      ...overrides,
    };
    return host;
  }

  const textResponse = (body: string) => [404, { "Content-Type": "text/plain" }, [body]];

  describe("#strategy", () => {
    it("must be defined by the including spec", () => {
      const testCase = { ...StrategyTestCase };
      expect(() => testCase.strategy.call(testCase as never)).toThrow(
        expect.objectContaining({
          constructor: NotImplementedError,
          message: "Including specs must define #strategy",
        }),
      );
    });
  });

  describe("#app_response", () => {
    it("is nil by default", () => {
      const testCase = { ...StrategyTestCase };
      expect(testCase.appResponse.call(testCase as never)).toBeNull();
    });
  });

  describe("#app", () => {
    it("responds with true when the strategy set an auth hash", async () => {
      const params = { name: "Ada", email: "ada@example.com" };
      const env = MockRequest.envFor("/auth/developer/callback", {
        ":method": "POST",
        ":params": params,
      });
      expect(await rbProcCall(testCase().app(), env)).toEqual(textResponse("true"));
    });

    it("responds with false when the strategy did not set an auth hash", async () => {
      expect(await rbProcCall(testCase().app(), MockRequest.envFor("/"))).toEqual(
        textResponse("false"),
      );
    });

    it("builds the app with Rack alone", async () => {
      vi.resetModules();
      vi.doMock("../../lib/builder.js", () => {
        throw new Error("OmniAuth::Builder is hidden");
      });
      try {
        const hidden = await import("../../lib/test/strategy-test-case.js");
        const host = testCase({ app: hidden.StrategyTestCase.app });
        expect(await rbProcCall(host.app(), MockRequest.envFor("/"))).toEqual(
          textResponse("false"),
        );
      } finally {
        vi.doUnmock("../../lib/builder.js");
      }
    });

    describe("with an app_response", () => {
      it("responds with the app_response", async () => {
        const host = testCase({ appResponse: () => "custom body" });
        expect(await rbProcCall(host.app(), MockRequest.envFor("/"))).toEqual(
          textResponse("custom body"),
        );
      });
    });

    describe("with strategy arguments", () => {
      it("passes them to the strategy", async () => {
        const host = testCase({ strategy: () => [Counter, "visits"] });
        await host.get("/");
        expect(host.session()).toEqual({ visits: 1 });
      });
    });

    describe("with a strategy that uses the session", () => {
      it("keeps the session between requests", async () => {
        const host = testCase({ strategy: () => [Counter] });
        await host.get("/");
        await host.get("/");
        expect(host.session()).toEqual({ count: 2 });
      });
    });
  });

  describe("#session", () => {
    it("returns the session of the last request", async () => {
      const host = testCase({ strategy: () => [Counter] });
      await host.get("/");
      expect(host.session()).toBe(host.lastRequest().env["rack.session"]);
      expect(host.session()).toEqual({ count: 1 });
    });

    describe("with an app that has no session", () => {
      it("returns nil", async () => {
        const host = testCase({ app: () => (_env: Env) => [200, {}, []] });
        await host.get("/");
        expect(host.session()).toBeNull();
      });
    });
  });
});
