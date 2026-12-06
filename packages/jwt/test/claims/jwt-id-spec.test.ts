import { describe, expect, it } from "vitest";
import { JwtId } from "../../lib/claims/jwt-id.js";
import { InvalidJtiError } from "../../lib/error.js";

describe("JWT::Claims::JwtId", () => {
  const jti = "some-random-uuid-or-whatever";
  const verifyBang = (payload: unknown = { jti }, validator: unknown = null) =>
    new JwtId({ validator }).verifyBang({ context: { payload } });

  describe("when payload contains a jti", () => {
    it("passes validation", () => {
      expect(() => verifyBang()).not.toThrow();
    });
  });

  describe("when payload is missing a jti", () => {
    it("raises JWT::InvalidJtiError", () => {
      expect(() => verifyBang({})).toThrow(new InvalidJtiError("Missing jti"));
    });
  });

  describe("when payload contains a jti that is an empty string", () => {
    it("raises JWT::InvalidJtiError", () => {
      expect(() => verifyBang({ jti: "" })).toThrow(new InvalidJtiError("Missing jti"));
    });
  });

  describe("when payload contains a jti that is a blank string", () => {
    it("raises JWT::InvalidJtiError", () => {
      expect(() => verifyBang({ jti: "   " })).toThrow(new InvalidJtiError("Missing jti"));
    });
  });

  describe("when jti validator is a proc returning false", () => {
    it("raises JWT::InvalidJtiError", () => {
      expect(() => verifyBang({ jti }, (_jti: unknown) => false)).toThrow(
        new InvalidJtiError("Invalid jti"),
      );
    });
  });

  describe("when jti validator is a proc returning true", () => {
    it("passes validation", () => {
      expect(() => verifyBang({ jti }, (_jti: unknown) => true)).not.toThrow();
    });
  });

  describe("when jti validator has 2 args", () => {
    it("passes validation", () => {
      expect(() => verifyBang({ jti }, (_jti: unknown, _pl: unknown) => true)).not.toThrow();
    });

    it("the second arg is the payload", () => {
      const payload = { jti };
      let seen: unknown;
      new JwtId({
        validator: (_jti: unknown, pl: unknown) => {
          seen = pl;
          return true;
        },
      }).verifyBang({ context: { payload } });
      expect(seen).toEqual(payload);
    });
  });
});
