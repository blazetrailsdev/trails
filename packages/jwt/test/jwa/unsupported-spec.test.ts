import { describe, expect, it } from "vitest";
import { EncodeError, VerificationKeyError } from "../../lib/error.js";
import { Unsupported } from "../../lib/jwa/unsupported.js";

describe("JWT::JWA::Unsupported", () => {
  describe(".sign", () => {
    it("raises an error for unsupported signing method", () => {
      expect(() => Unsupported.sign("data", "key")).toThrow(
        new EncodeError("Unsupported signing method"),
      );
    });
  });

  describe(".verify", () => {
    it("raises an error for unsupported algorithm", () => {
      expect(() => Unsupported.verify("data", "signature", "key")).toThrow(
        new VerificationKeyError("Algorithm not supported"),
      );
    });
  });
});
