import { describe, expect, it } from "vitest";
import { Claims } from "../../lib/claims.js";
import { Numeric } from "../../lib/claims/numeric.js";
import { VerificationContext } from "../../lib/claims/decode-verifier.js";
import { InvalidPayload } from "../../lib/error.js";

function aNumericDateClaim(claim: string, subject: (claims: unknown) => unknown) {
  describe(`when ${claim} payload is an integer`, () => {
    it("does not raise error", () => {
      expect(() => subject({ [claim]: 12_345 })).not.toThrow();
    });

    describe("and key is a string", () => {
      it("does not raise error", () => {
        expect(() => subject({ [claim]: 43.32 })).not.toThrow();
      });
    });
  });

  describe(`when ${claim} payload is a float`, () => {
    it("does not raise error", () => {
      expect(() => subject({ [claim]: 43.32 })).not.toThrow();
    });
  });

  describe(`when ${claim} payload is a string`, () => {
    it("raises error", () => {
      expect(() => subject({ [claim]: "1" })).toThrow(InvalidPayload);
    });

    describe("and key is a string", () => {
      it("raises error", () => {
        expect(() => subject({ [claim]: "1" })).toThrow(InvalidPayload);
      });
    });
  });

  describe(`when ${claim} payload is a Time object`, () => {
    it("raises error", () => {
      expect(() => subject({ [claim]: new Date() })).toThrow(InvalidPayload);
    });
  });

  describe(`when ${claim} payload is a string`, () => {
    it("raises error", () => {
      expect(() => subject({ [claim]: "1" })).toThrow(InvalidPayload);
    });
  });
}

describe("JWT::Claims::Numeric", () => {
  const validator = new Numeric();

  describe("#verify!", () => {
    const subject = (claims: unknown) =>
      validator.verifyBang({ context: new VerificationContext({ payload: claims }) });

    describe("exp claim", () => aNumericDateClaim("exp", subject));
    describe("iat claim", () => aNumericDateClaim("iat", subject));
    describe("nbf claim", () => aNumericDateClaim("nbf", subject));
  });

  describe("use via ::JWT::Claims.verify_payload!", () => {
    const subject = (claims: unknown) => Claims.verifyPayloadBang(claims, "numeric");

    describe("exp claim", () => aNumericDateClaim("exp", subject));
    describe("iat claim", () => aNumericDateClaim("iat", subject));
    describe("nbf claim", () => aNumericDateClaim("nbf", subject));
  });
});
