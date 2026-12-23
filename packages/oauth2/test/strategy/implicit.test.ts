import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { describe, expect, it } from "vitest";
import { OAuth2 } from "../../lib/oauth2.js";

describe("OAuth2::Strategy::Implicit", () => {
  const client = new OAuth2.Client("abc", "def", { site: "http://api.example.com" });
  const subject = client.implicit();

  describe("#authorize_url", () => {
    it("includes the client_id", () => {
      expect(subject.authorizeUrl()).toContain("client_id=abc");
    });

    it("includes the type", () => {
      expect(subject.authorizeUrl()).toContain("response_type=token");
    });

    it("does not include the client_secret", () => {
      expect(subject.authorizeUrl()).not.toContain("client_secret=def");
    });

    it("raises an error if the client_secret is passed in", () => {
      expect(() => subject.authorizeUrl({ clientSecret: "def" })).toThrow(ArgumentError);
    });

    it("raises an error if the client_secret is passed in with string keys", () => {
      expect(() => subject.authorizeUrl({ client_secret: "def" })).toThrow(ArgumentError);
    });

    it("includes passed in options", () => {
      const cb = "http://myserver.local/oauth/callback";
      expect(subject.authorizeUrl({ redirect_uri: cb })).toContain(
        `redirect_uri=${encodeURIComponent(cb)}`,
      );
    });
  });

  describe("#get_token", () => {
    it("raises NotImplementedError", () => {
      expect(() => subject.getToken()).toThrow(NotImplementedError);
    });
  });
});
