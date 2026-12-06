import { describe, expect, it } from "vitest";
import { Issuer } from "../../lib/claims/issuer.js";
import { InvalidIssuerError } from "../../lib/error.js";

describe("JWT::Claims::Issuer", () => {
  const verifyBang = (issuers: unknown, payload: unknown = { iss: "ruby-jwt-gem" }) =>
    new Issuer({ issuers }).verifyBang({ context: { payload } });

  describe("when expected issuer is a string that matches the payload", () => {
    it("passes validation", () => {
      expect(() => verifyBang("ruby-jwt-gem")).not.toThrow();
    });
  });

  describe("when expected issuer is a string that does not match the payload", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang("ruby-jwt-gem", { iss: "mismatched-issuer" })).toThrow(
        new InvalidIssuerError(
          'Invalid issuer. Expected ["ruby-jwt-gem"], received mismatched-issuer',
        ),
      );
    });
  });

  describe("when payload does not contain any issuer", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang("ruby-jwt-gem", {})).toThrow(
        new InvalidIssuerError('Invalid issuer. Expected ["ruby-jwt-gem"], received <none>'),
      );
    });
  });

  describe("when expected issuer is an array that matches the payload", () => {
    it("passes validation", () => {
      expect(() => verifyBang(["first", "ruby-jwt-gem", "third"])).not.toThrow();
    });
  });

  describe("when expected issuer is an array that does not match the payload", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang(["first", "second"])).toThrow(
        new InvalidIssuerError(
          'Invalid issuer. Expected ["first", "second"], received ruby-jwt-gem',
        ),
      );
    });
  });

  describe("when expected issuer is an array and payload does not have any issuer", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang(["first", "second"], {})).toThrow(
        new InvalidIssuerError('Invalid issuer. Expected ["first", "second"], received <none>'),
      );
    });
  });

  describe("when issuer is given as a RegExp", () => {
    it("passes validation", () => {
      expect(() => verifyBang(/^(first|ruby-jwt-gem|third)$/)).not.toThrow();
    });
  });

  describe("when issuer is given as a RegExp and does not match the payload", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang(/^(first|second)$/, { iss: "mismatched-issuer" })).toThrow(
        new InvalidIssuerError(
          "Invalid issuer. Expected [/^(first|second)$/], received mismatched-issuer",
        ),
      );
    });
  });

  describe("when issuer is given as a RegExp and payload does not have any issuer", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang(/^(first|second)$/, {})).toThrow(
        new InvalidIssuerError("Invalid issuer. Expected [/^(first|second)$/], received <none>"),
      );
    });
  });

  describe("when issuer is given as a Proc", () => {
    it("passes validation", () => {
      expect(() => verifyBang((iss: string) => iss.startsWith("ruby"))).not.toThrow();
    });
  });

  describe("when issuer is given as a Proc and does not match the payload", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() =>
        verifyBang((iss: string) => iss.startsWith("ruby"), { iss: "mismatched-issuer" }),
      ).toThrow(/received mismatched-issuer/);
    });
  });

  describe("when issuer is given as a Proc and payload does not have any issuer", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang((iss?: string) => iss?.startsWith("ruby"), {})).toThrow(
        /received <none>/,
      );
    });
  });

  describe("when issuer is given as a Method instance", () => {
    function issuerStartWithRuby(issuer?: string) {
      return issuer?.startsWith("ruby");
    }

    it("passes validation", () => {
      expect(() => verifyBang(issuerStartWithRuby)).not.toThrow();
    });
  });
});
