import { describe, expect, it } from "vitest";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { NotBefore } from "../../lib/claims/not-before.js";
import { ImmatureSignature, InvalidPayload } from "../../lib/error.js";
import { JWT } from "../../lib/jwt.js";
import { Token } from "../../lib/token.js";

const now = () => Math.floor(Date.now() / 1000);

describe("JWT::Claims::NotBefore", () => {
  const payload = () => ({ nbf: now() + 5 });

  describe("#verify!", () => {
    describe("when nbf is in the future", () => {
      it("raises JWT::ImmatureSignature", () => {
        expect(() =>
          new NotBefore({ leeway: 0 }).verifyBang({ context: { payload: payload() } }),
        ).toThrow(ImmatureSignature);
      });
    });

    describe("when nbf is in the past", () => {
      it("does not raise error", () => {
        expect(() =>
          new NotBefore({ leeway: 0 }).verifyBang({ context: { payload: { nbf: now() - 5 } } }),
        ).not.toThrow();
      });
    });

    describe("when leeway is given", () => {
      it("does not raise error", () => {
        expect(() =>
          new NotBefore({ leeway: 10 }).verifyBang({ context: { payload: payload() } }),
        ).not.toThrow();
      });
    });

    for (const value of [
      "never",
      "",
      " ",
      "NaN",
      "1000",
      null,
      true,
      false,
      [],
      {},
      Infinity,
      -Infinity,
      NaN,
    ]) {
      describe(`when nbf is ${rbInspect(value)}`, () => {
        it("raises JWT::InvalidPayload", () => {
          expect(() =>
            new NotBefore({ leeway: 0 }).verifyBang({ context: { payload: { nbf: value } } }),
          ).toThrow(new InvalidPayload("nbf claim must be a finite Numeric value"));
        });
      });
    }
    describe("when decoding a signed token with a non-numeric nbf", () => {
      const key = "a".repeat(32);
      const token = () => {
        const t = new Token({ payload: { nbf: "never" } });
        t.signBang({ algorithm: "HS256", key });
        return t.jwt();
      };

      it("rejects the token", () => {
        expect(() => JWT.decode(token(), key, true, { algorithm: "HS256" })).toThrow(
          InvalidPayload,
        );
      });

      it("accepts the token when nbf verification is disabled", () => {
        expect(() =>
          JWT.decode(token(), key, true, { algorithm: "HS256", verifyNotBefore: false }),
        ).not.toThrow();
      });
    });
  });
});
