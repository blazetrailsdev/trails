import type {} from "@blazetrails/vitest-matchers";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FailureEndpoint } from "../lib/failure-endpoint.js";
import { OmniAuth } from "../lib/omniauth.js";

describe("OmniAuth::FailureEndpoint", () => {
  const subject = FailureEndpoint;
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
      expect(() => subject.call({ "omniauth.error": new StandardError("Blah") })).toThrow(
        new StandardError("Blah"),
      );
    });

    it("raises out an OmniAuth::Error if no omniauth.error is set", () => {
      expect(() => subject.call({ "omniauth.error.type": "example" })).toThrow(
        new OmniAuth.Error("example"),
      );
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

      expect(() => subject.call({ "omniauth.error.type": "example" })).toThrow(
        new OmniAuth.Error("example"),
      );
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
      const downcased = Object.fromEntries(
        Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
      );
      expect(Object.keys(downcased)).toEqual(["location"]);
      return downcased["location"];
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

    it("returns empty query params without a strategy or origin", () => {
      const endpoint = new subject({});

      expect(endpoint.strategyNameQueryParam()).toBe("");
      expect(endpoint.originQueryParam()).toBe("");
    });
  });
});
