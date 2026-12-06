import { describe, expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Expiration } from "../../lib/claims/expiration.js";
import { ExpiredSignature, InvalidPayload } from "../../lib/error.js";

const now = () => Math.floor(Date.now() / 1000);

describe("JWT::Claims::Expiration", () => {
  const verifyBang = (payload: unknown, leeway = 0) =>
    new Expiration({ leeway }).verifyBang({ context: { payload } });

  describe("when token is expired", () => {
    it("must raise JWT::ExpiredSignature when the token has expired", () => {
      expect(() => verifyBang({ exp: now() - 5 })).toThrow(ExpiredSignature);
    });
  });

  describe("when token is expired but some leeway is defined", () => {
    it("passes validation", () => {
      expect(() => verifyBang({ exp: now() - 5 }, 10)).not.toThrow();
    });
  });

  describe("when token exp is set to current time", () => {
    it("fails validation", () => {
      expect(() => verifyBang({ exp: now() })).toThrow(ExpiredSignature);
    });
  });

  describe("when token is not a Hash", () => {
    it("passes validation", () => {
      expect(() => verifyBang("beautyexperts_nbf_iat")).not.toThrow();
    });
  });

  for (const value of [
    "never",
    "",
    " ",
    "NaN",
    "9999999999",
    "9999999999abc",
    null,
    true,
    false,
    [],
    {},
    Infinity,
    -Infinity,
    NaN,
  ]) {
    describe(`when exp is ${rbInspect(value)}`, () => {
      it("raises JWT::InvalidPayload", () => {
        expect(() => verifyBang({ exp: value })).toThrow(
          new InvalidPayload("exp claim must be a finite Numeric value"),
        );
      });
    });
  }
});
