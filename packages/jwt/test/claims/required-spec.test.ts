import { describe, expect, it } from "vitest";
import { Required } from "../../lib/claims/required.js";
import { MissingRequiredClaim } from "../../lib/error.js";

describe("JWT::Claims::Required", () => {
  const verifyBang = (requiredClaims: string[], payload: unknown = { data: "value" }) =>
    new Required({ requiredClaims }).verifyBang({ context: { payload } });

  describe("when payload is missing the required claim", () => {
    it("raises JWT::MissingRequiredClaim", () => {
      expect(() => verifyBang(["exp"])).toThrow(
        new MissingRequiredClaim("Missing required claim exp"),
      );
    });
  });

  describe("when payload is not a Hash", () => {
    it("raises JWT::MissingRequiredClaim", () => {
      expect(() => verifyBang(["exp"], "beautyexperts_nbf_iat")).toThrow(
        new MissingRequiredClaim("Missing required claim exp"),
      );
    });
  });

  describe("when payload has the required claims", () => {
    it("passes validation", () => {
      expect(() =>
        verifyBang(["exp", "custom_claim"], { exp: "exp", custom_claim: true }),
      ).not.toThrow();
    });
  });
});
