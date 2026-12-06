import { describe, expect, it } from "vitest";
import { Audience } from "../../lib/claims/audience.js";
import { InvalidAudError } from "../../lib/error.js";

describe("JWT::Claims::Audience", () => {
  const scalarAud = "ruby-jwt-aud";
  const arrayAud = ["ruby-jwt-aud", "test-aud", "ruby-ruby-ruby"];
  const verifyBang = (expectedAudience: unknown, payload: unknown) =>
    new Audience({ expectedAudience }).verifyBang({ context: { payload } });

  describe("#verify!", () => {
    describe("when the singular audience does not match", () => {
      it("raises JWT::InvalidAudError", () => {
        expect(() => verifyBang("no-match", { aud: scalarAud })).toThrow(InvalidAudError);
      });
    });

    describe("when the payload has an array and none match the supplied value", () => {
      it("raises JWT::InvalidAudError", () => {
        expect(() => verifyBang("no-match", { aud: arrayAud })).toThrow(InvalidAudError);
      });
    });

    describe("when single audience is required", () => {
      it("passes validation", () => {
        expect(() => verifyBang(scalarAud, { aud: scalarAud })).not.toThrow();
      });
    });

    describe("when any value in payload matches a single expected", () => {
      it("passes validation", () => {
        expect(() => verifyBang(arrayAud[0], { aud: arrayAud })).not.toThrow();
      });
    });

    describe("when an array with any value matching the one in the options", () => {
      it("passes validation", () => {
        expect(() => verifyBang(arrayAud[0], { aud: arrayAud })).not.toThrow();
      });
    });

    describe("when an array with any value matching all in the options", () => {
      it("passes validation", () => {
        expect(() => verifyBang(arrayAud, { aud: arrayAud })).not.toThrow();
      });
    });

    describe("when a singular audience payload matching any value in the options array", () => {
      it("passes validation", () => {
        expect(() => verifyBang(arrayAud, { aud: scalarAud })).not.toThrow();
      });
    });
  });
});
