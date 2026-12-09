import { describe, expect, it } from "vitest";

import { Base } from "../lib/index.js";

describe("Rack::Protection::Base", () => {
  const subject = () => new Base(() => {});

  describe("#random_string", () => {
    it("outputs a string of 32 characters", () => {
      expect(subject().randomString().length).toBe(32);
    });
  });

  describe("#referrer", () => {
    it("Reads referrer from Referer header", () => {
      const env = { HTTP_HOST: "foo.com", HTTP_REFERER: "http://bar.com/valid" };
      expect(subject().referrer(env)).toBe("bar.com");
    });

    it("Reads referrer from Host header when Referer header is relative", () => {
      const env = { HTTP_HOST: "foo.com", HTTP_REFERER: "/valid" };
      expect(subject().referrer(env)).toBe("foo.com");
    });

    it("Reads referrer from Host header when Referer header is missing", () => {
      const env = { HTTP_HOST: "foo.com" };
      expect(subject().referrer(env)).toBe("foo.com");
    });

    it("Returns nil when Referer header is missing and allow_empty_referrer is false", () => {
      const env = { HTTP_HOST: "foo.com" };
      const base = subject();
      base.options.allowEmptyReferrer = false;
      expect(base.referrer(env)).toBeNull();
    });

    it("Returns nil when Referer header is invalid", () => {
      const env = { HTTP_HOST: "foo.com", HTTP_REFERER: "http://bar.com/bad|uri" };
      expect(subject().referrer(env)).toBeNull();
    });
  });
});
