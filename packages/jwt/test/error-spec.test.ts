import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import * as JWTErrors from "../lib/error.js";
import { JWT } from "../lib/jwt.js";

type Klass = abstract new (...args: never[]) => unknown;

const lt = (a: Klass, b: Klass): boolean => a.prototype instanceof b;
const le = (a: Klass, b: Klass): boolean => a === b || lt(a, b);

const JWT_ERROR_CLASSES: readonly Klass[] = Object.freeze(
  Object.values(JWT as Record<string, unknown>).filter(
    (konst): konst is Klass => typeof konst === "function" && le(konst as Klass, StandardError),
  ),
);

const {
  Base64DecodeError,
  ClaimValidationError,
  DecodeError,
  EncodeError,
  Error,
  IncorrectAlgorithm,
  JWKError,
  MalformedTokenError,
  SignatureError,
  TokenError,
  UnsupportedEcdsaCurve,
  VerificationError,
  VerificationKeyError,
} = JWTErrors;

describe("JWT error hierarchy", () => {
  describe("base classes", () => {
    it("JWT::Error inherits from StandardError", () => {
      expect(Error.prototype).toBeInstanceOf(StandardError);
    });

    it("JWT::EncodeError inherits from JWT::Error", () => {
      expect(EncodeError.prototype).toBeInstanceOf(Error);
    });

    it("JWT::TokenError inherits from JWT::DecodeError", () => {
      expect(TokenError.prototype).toBeInstanceOf(DecodeError);
    });
  });

  describe("backwards compatibility", () => {
    it("discovers the error classes it asserts on", () => {
      expect(JWT_ERROR_CLASSES).toInclude(Error, TokenError, JWKError);
    });

    for (const errorClass of JWT_ERROR_CLASSES) {
      if (errorClass === Error || le(errorClass, EncodeError)) continue;

      it(`JWT::DecodeError catches JWT::${errorClass.name}`, () => {
        expect(Object.create(errorClass.prototype)).toBeInstanceOf(DecodeError);
      });
    }

    it("JWT::DecodeError does not catch JWT::EncodeError", () => {
      expect(EncodeError).not.toSatisfy((klass: Klass) => le(klass, DecodeError));
    });

    it("JWT::DecodeError inherits from JWT::Error", () => {
      expect(DecodeError.prototype).toBeInstanceOf(Error);
    });
  });

  describe("malformed token errors", () => {
    it("JWT::MalformedTokenError inherits from JWT::TokenError", () => {
      expect(MalformedTokenError.prototype).toBeInstanceOf(TokenError);
    });

    it("JWT::Base64DecodeError inherits from JWT::MalformedTokenError", () => {
      expect(Base64DecodeError.prototype).toBeInstanceOf(MalformedTokenError);
    });
  });

  describe("signature errors", () => {
    it("JWT::SignatureError inherits from JWT::TokenError", () => {
      expect(SignatureError.prototype).toBeInstanceOf(TokenError);
    });

    it("JWT::VerificationError inherits from JWT::SignatureError", () => {
      expect(VerificationError.prototype).toBeInstanceOf(SignatureError);
    });

    it("JWT::VerificationKeyError inherits from JWT::VerificationError", () => {
      expect(VerificationKeyError.prototype).toBeInstanceOf(VerificationError);
    });

    it("JWT::IncorrectAlgorithm inherits from JWT::SignatureError", () => {
      expect(IncorrectAlgorithm.prototype).toBeInstanceOf(SignatureError);
    });

    it("JWT::UnsupportedEcdsaCurve inherits from JWT::IncorrectAlgorithm", () => {
      expect(UnsupportedEcdsaCurve.prototype).toBeInstanceOf(IncorrectAlgorithm);
    });
  });

  describe("claim validation errors", () => {
    it("JWT::ClaimValidationError inherits from JWT::TokenError", () => {
      expect(ClaimValidationError.prototype).toBeInstanceOf(TokenError);
    });

    for (const errorClass of [
      "ExpiredSignature",
      "ImmatureSignature",
      "InvalidIssuerError",
      "InvalidIatError",
      "InvalidAudError",
      "InvalidSubError",
      "InvalidCritError",
      "InvalidJtiError",
      "InvalidPayload",
      "MissingRequiredClaim",
    ]) {
      it(`JWT::${errorClass} inherits from JWT::ClaimValidationError`, () => {
        expect((JWT as Record<string, Klass>)[errorClass].prototype).toBeInstanceOf(
          ClaimValidationError,
        );
      });
    }
  });

  describe("JWK errors", () => {
    it("JWT::JWKError inherits from JWT::DecodeError", () => {
      expect(JWKError.prototype).toBeInstanceOf(DecodeError);
    });
  });

  describe("error groups do not overlap", () => {
    it("claim validation errors are not signature errors", () => {
      expect(ClaimValidationError).not.toSatisfy((klass: Klass) => le(klass, SignatureError));
      expect(SignatureError).not.toSatisfy((klass: Klass) => le(klass, ClaimValidationError));
    });

    it("claim validation errors are not malformed token errors", () => {
      expect(ClaimValidationError).not.toSatisfy((klass: Klass) => le(klass, MalformedTokenError));
      expect(MalformedTokenError).not.toSatisfy((klass: Klass) => le(klass, ClaimValidationError));
    });

    it("signature errors are not malformed token errors", () => {
      expect(SignatureError).not.toSatisfy((klass: Klass) => le(klass, MalformedTokenError));
      expect(MalformedTokenError).not.toSatisfy((klass: Klass) => le(klass, SignatureError));
    });
  });
});
