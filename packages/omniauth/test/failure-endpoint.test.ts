import type {} from "@blazetrails/vitest-matchers";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FailureEndpoint } from "../lib/failure-endpoint.js";
import { OmniAuth } from "../lib/omniauth.js";
import { ExampleStrategy } from "./helper.js";

describe("OmniAuth::FailureEndpoint", () => {
  const subject = FailureEndpoint;
  const example = new OmniAuth.Error("example");
  const blah = new StandardError("Blah");
  let rackEnv: string | undefined;
  let defaultEnvironments: string[];

  describe("raise-out environment", () => {
    beforeEach(() => {
      rackEnv = ENV["RACK_ENV"];
      setEnv("RACK_ENV", "test");

      defaultEnvironments = OmniAuth.config().failureRaiseOutEnvironments;
      OmniAuth.config().failureRaiseOutEnvironments = ["test"];
    });

    it("raises out the error", () => {
      expect(() => subject.call({ "omniauth.error": new StandardError("Blah") })).toThrow(blah);
    });

    it("raises out an OmniAuth::Error if no omniauth.error is set", () => {
      expect(() => subject.call({ "omniauth.error.type": "example" })).toThrow(example);
    });

    it("raises out a bare OmniAuth::Error if no error type is set either", () => {
      expect(() => subject.call({})).toThrow(new OmniAuth.Error("OmniAuth::Error"));
    });

    afterEach(() => {
      setEnv("RACK_ENV", rackEnv);
      OmniAuth.config().failureRaiseOutEnvironments = defaultEnvironments;
    });
  });

  describe("with RACK_ENV unset", () => {
    beforeEach(() => {
      rackEnv = ENV["RACK_ENV"];
      setEnv("RACK_ENV", undefined);
      defaultEnvironments = OmniAuth.config().failureRaiseOutEnvironments;
    });

    afterEach(() => {
      setEnv("RACK_ENV", rackEnv);
      OmniAuth.config().failureRaiseOutEnvironments = defaultEnvironments;
    });

    it("raises out when the blank environment is a raise-out environment", () => {
      OmniAuth.config().failureRaiseOutEnvironments = [""];

      expect(() => subject.call({ "omniauth.error.type": "example" })).toThrow(example);
    });

    it("redirects otherwise", () => {
      OmniAuth.config().failureRaiseOutEnvironments = ["development"];

      expect(subject.call({ "omniauth.error.type": "example" })[0]).toBe(302);
    });
  });

  describe("non-raise-out environment", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    function location(response: unknown): string {
      expect(response).toBeInstanceOf(Array);
      const [status, headers, body] = response as [number, Record<string, string>, unknown];
      expect(status).toBe(302);
      expect([...(body as Iterable<string>)]).toEqual(["302 Moved"]);
      const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
      expect(Object.keys(h)).toEqual(["location"]);
      return h["location"];
    }

    it("redirects to the global failure path without a strategy", () => {
      expect(location(subject.call({ "omniauth.error.type": "invalid_request" }))).toBe(
        "/auth/failure?message=invalid_request",
      );
    });

    it("ignores a nil strategy and origin", () => {
      const response = subject.call({
        "omniauth.error.type": "invalid_request",
        "omniauth.error.strategy": null,
        "omniauth.origin": null,
      });

      expect(location(response)).toBe("/auth/failure?message=invalid_request");
    });

    it("uses the globally configured path prefix without a strategy", () => {
      vi.spyOn(OmniAuth.config(), "pathPrefix", "get").mockReturnValue("/boo");

      expect(location(subject.call({ "omniauth.error.type": "invalid_request" }))).toBe(
        "/boo/failure?message=invalid_request",
      );
    });

    it("redirects with an empty message if no error type is set", () => {
      expect(location(subject.call({}))).toBe("/auth/failure?message=");
    });

    it("redirects with the strategy, origin and SCRIPT_NAME", () => {
      const response = subject.call({
        ...env(),
        SCRIPT_NAME: "/app",
        "omniauth.origin": "/origin-example",
      });

      expect(location(response)).toBe(
        "/app/auth/failure?message=invalid_request&origin=%2Forigin-example&strategy=test",
      );
    });

    it("returns empty query params without a strategy or origin", () => {
      const endpoint = new subject({});

      expect(endpoint.strategyNameQueryParam()).toBe("");
      expect(endpoint.originQueryParam()).toBe("");
    });

    function env(): Record<string, unknown> {
      return {
        "omniauth.error.type": "invalid_request",
        "omniauth.error.strategy": new ExampleStrategy({}),
      };
    }

    it("is a redirect", () => {
      const [status] = subject.call(env());
      expect(status).toBe(302);
    });

    it("includes the SCRIPT_NAME", () => {
      const [, head] = subject.call({ ...env(), SCRIPT_NAME: "/random" });
      expect(head["location"]).toBe("/random/auth/failure?message=invalid_request&strategy=test");
    });

    it("respects the globally configured path prefix", () => {
      vi.spyOn(OmniAuth.config(), "pathPrefix", "get").mockReturnValue("/boo");
      const [, head] = subject.call(env());
      expect(head["location"]).toBe("/boo/failure?message=invalid_request&strategy=test");
    });

    it("respects the custom path prefix configured on the strategy", () => {
      const e = env();
      e["omniauth.error.strategy"] = new ExampleStrategy({}, { pathPrefix: "/some/custom/path" });
      const [, head] = subject.call(e);
      expect(head["location"]).toBe(
        "/some/custom/path/failure?message=invalid_request&strategy=test",
      );
    });

    it("includes the origin (escaped) if one is provided", () => {
      const e = env();
      e["omniauth.origin"] = "/origin-example";
      const [, head] = subject.call(e);
      expect(head["location"].includes("&origin=%2Forigin-example")).toBeTruthy();
    });

    it("escapes the message key", () => {
      const [, head] = subject.call({ ...env(), "omniauth.error.type": "Connection refused!" });
      expect(head["location"].includes("message=Connection+refused%21")).toBeTruthy();
    });
  });
});
