import { describe, expect, it } from "vitest";
import { Verifier } from "../../lib/claims/verifier.js";

describe("JWT::Claims::Verifier", () => {
  describe(".verify!", () => {
    describe("when all claims are given", () => {
      const options = [
        "exp",
        "nbf",
        { iss: "issuer" },
        "iat",
        "jti",
        { aud: "aud" },
        { sub: "subject" },
        "crit",
        { required: [] },
        "numeric",
      ];

      it("verifies all claims", () => {
        const token = {
          payload: { iss: "issuer", jti: 1, aud: "aud", sub: "subject" },
          header: { crit: [] },
        };
        expect(Verifier.verifyBang(token, ...options)).toBe(null);
      });
    });
  });
});
