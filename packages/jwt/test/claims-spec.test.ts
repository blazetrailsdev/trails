import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Claims } from "../lib/claims.js";
import {
  ExpiredSignature,
  InvalidIatError,
  InvalidIssuerError,
  MissingRequiredClaim,
} from "../lib/error.js";

const now = () => Math.floor(Date.now() / 1000);

describe("JWT::Claims", () => {
  const payload = { pay: "load" };

  describe(".verify_payload!", () => {
    describe("when required_claims is passed", () => {
      it("raises error", () => {
        expect(() => Claims.verifyPayloadBang(payload, { required: ["exp"] })).toThrow(
          new MissingRequiredClaim("Missing required claim exp"),
        );
      });
    });

    describe("iat claim", () => {
      it("verifies the iat", () => {
        const payload = { iat: now() + 10, pay: "load" };
        expect(() => Claims.verifyPayloadBang(payload, { iat: {} })).toThrow(
          new InvalidIatError("Invalid iat"),
        );
        Claims.verifyPayloadBang(payload, { iat: { leeway: 1000 } });
      });
    });

    describe("exp claim", () => {
      const payload = () => ({ exp: now() - 10, pay: "load" });

      it("verifies the exp", () => {
        Claims.verifyPayloadBang(payload(), { required: ["exp"] });
        expect(() => Claims.verifyPayloadBang(payload(), { exp: {} })).toThrow(
          new ExpiredSignature("Signature has expired"),
        );
        Claims.verifyPayloadBang(payload(), { exp: { leeway: 1000 } });
      });

      describe("when claims given as symbol", () => {
        it("validates the claim", () => {
          expect(() => Claims.verifyPayloadBang(payload(), "exp")).toThrow(
            new ExpiredSignature("Signature has expired"),
          );
        });
      });

      describe("when claims given as a list of symbols", () => {
        it("validates the claim", () => {
          expect(() => Claims.verifyPayloadBang(payload(), "exp", "nbf")).toThrow(
            new ExpiredSignature("Signature has expired"),
          );
        });
      });

      describe("when claims given as a list of symbols and hashes", () => {
        it("validates the claim", () => {
          expect(() =>
            Claims.verifyPayloadBang(payload(), { exp: { leeway: 1000 }, nbf: {} }, "exp", "nbf"),
          ).toThrow(new ExpiredSignature("Signature has expired"));
        });
      });
    });
  });

  describe(".valid_payload?", () => {
    describe("exp claim", () => {
      const payload = () => ({ exp: now() - 10, pay: "load" });

      describe("when claim is valid", () => {
        it("returns true", () => {
          expect(Claims.isValidPayload(payload(), { exp: { leeway: 1000 } })).toBe(true);
        });
      });

      describe("when claim is invalid", () => {
        it("returns false", () => {
          expect(Claims.isValidPayload(payload(), "exp")).toBe(false);
        });
      });
    });

    describe("various types of params", () => {
      describe("when payload is missing most of the claims", () => {
        it("raises an error", () => {
          expect(() =>
            Claims.verifyPayloadBang(payload, "nbf", {
              iss: Object.freeze(["www.host.com", "https://other.host.com"]),
              aud: "aud",
              exp: { leeway: 10 },
            }),
          ).toThrow(InvalidIssuerError);
        });
      });

      describe("when payload has everything that is expected of it", () => {
        beforeEach(() => {
          vi.useFakeTimers({ toFake: ["Date"] });
        });

        afterEach(() => {
          vi.useRealTimers();
        });

        it("does not raise", () => {
          const payload = { iss: "www.host.com", aud: "audience", exp: now() - 10, pay: "load" };
          expect(() =>
            Claims.verifyPayloadBang(payload, "nbf", {
              iss: Object.freeze(["www.host.com", "https://other.host.com"]),
              aud: "audience",
              exp: { leeway: 11 },
            }),
          ).not.toThrow();
        });
      });
    });
  });

  describe(".payload_errors", () => {
    describe("exp claim", () => {
      const payload = () => ({ exp: now() - 10, pay: "load" });

      describe("when claim is valid", () => {
        it("returns empty array", () => {
          expect(Claims.payloadErrors(payload(), { exp: { leeway: 1000 } })).toBeEmpty();
        });
      });

      describe("when claim is invalid", () => {
        it("returns array with error objects", () => {
          expect(Claims.payloadErrors(payload(), "exp").map((e) => e.message)).toEqual([
            "Signature has expired",
          ]);
        });
      });
    });

    describe("various types of params", () => {
      describe("when payload is most of the claims", () => {
        it("raises an error", () => {
          const messages = Claims.payloadErrors({ exp: now() - 10, pay: "load" }, "nbf", {
            iss: Object.freeze(["www.host.com", "https://other.host.com"]),
            aud: "aud",
            exp: { leeway: 10 },
          }).map((e) => e.message);
          expect(messages).toEqual([
            'Invalid issuer. Expected ["www.host.com", "https://other.host.com"], received <none>',
            "Invalid audience. Expected aud, received <none>",
            "Signature has expired",
          ]);
        });
      });
    });
  });
});
