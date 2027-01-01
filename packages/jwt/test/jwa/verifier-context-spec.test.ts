import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import {
  IncorrectAlgorithm,
  MalformedTokenError,
  SignatureError,
  VerificationError,
  VerificationKeyError,
} from "../../lib/error.js";
import { JWA } from "../../lib/jwa.js";
import type { SigningAlgorithm } from "../../lib/jwa/signing-algorithm.js";
import { VerifierContext } from "../../lib/jwa/verifier-context.js";

const testPkey = (name: string): unknown =>
  OpenSSL.PKey.read(
    readFileSync(join(import.meta.dirname, "..", "fixtures", "keys", name), "utf8"),
  );

describe("JWT::JWA::VerifierContext", () => {
  const data = "header.payload";

  describe("with HMAC", () => {
    const hmacSecret = "a-shared-hmac-secret";
    const jwa = JWA.resolve("HS256");
    const ecKey = testPkey("ec256-private.pem");
    const notAString = new VerificationKeyError("HMAC key expected to be a String");
    const verify = (keys: unknown[]) =>
      new VerifierContext({ jwa, keys }).verify({
        data,
        signature: jwa.sign({ data, signingKey: hmacSecret }),
      });

    describe("when a key of the wrong type comes before the right key", () => {
      it("is expected to be(true)", () => {
        expect(verify([ecKey, hmacSecret])).toBe(true);
      });
    });

    describe("when a key of the wrong type comes after the right key", () => {
      it("is expected to be(true)", () => {
        expect(verify([hmacSecret, ecKey])).toBe(true);
      });
    });

    describe("when a key of the wrong type comes before a key that does not match", () => {
      it("raises the error for the key of the wrong type", () => {
        expect(() => verify([ecKey, "not-the-secret"])).toThrow(notAString);
      });
    });

    describe("when a key that does not match comes before a key of the wrong type", () => {
      it("raises the error for the key of the wrong type", () => {
        expect(() => verify(["not-the-secret", ecKey])).toThrow(notAString);
      });
    });

    describe("when the only key is of the wrong type", () => {
      it("raises the error for that key", () => {
        expect(() => verify([ecKey])).toThrow(notAString);
      });
    });

    describe("when every key is of the wrong type", () => {
      it("raises the error for the first key", () => {
        expect(() => verify([ecKey, 42])).toThrow(notAString);
      });
    });

    describe("when the keys fail with different errors", () => {
      it("raises the error for the first key", () => {
        expect(() => verify([ecKey, ""])).toThrow(notAString);
      });
    });

    describe("when the keys fail with different errors in the other order", () => {
      it("raises the error for the first key", () => {
        expect(() => verify(["", ecKey])).toThrow(
          new VerificationKeyError("HMAC key cannot be empty"),
        );
      });
    });

    describe("when no key matches", () => {
      it("is expected to be(false)", () => {
        expect(verify(["not-the-secret", "not-the-secret-either"])).toBe(false);
      });
    });

    describe("when no keys are given", () => {
      it("is expected to be(false)", () => {
        expect(verify([])).toBe(false);
      });
    });
  });

  describe("with ECDSA keys on different curves", () => {
    const jwa = JWA.resolve("ES384");
    const verify = (keys: unknown[]) =>
      new VerifierContext({ jwa, keys }).verify({
        data,
        signature: jwa.sign({ data, signingKey: testPkey("ec384-private.pem") }),
      });

    describe("when a key on another curve comes before the right key", () => {
      it("is expected to be(true)", () => {
        expect(verify([testPkey("ec256-public.pem"), testPkey("ec384-public.pem")])).toBe(true);
      });
    });

    describe("when the only key is on another curve", () => {
      it("raises the error for that key", () => {
        const message = "payload algorithm is ES384 but ES256 verification key was provided";
        expect(() => verify([testPkey("ec256-public.pem")])).toThrow(
          new IncorrectAlgorithm(message),
        );
      });
    });
  });

  describe("with an algorithm that raises for some keys", () => {
    const errorFor: Record<string, new (message: string) => Error> = {
      verification_error: VerificationError,
      signature_error: SignatureError,
      malformed_token_error: MalformedTokenError,
      argument_error: ArgumentError,
    };
    const jwa = {
      verify({ data, signature, verificationKey: key }: Record<string, string>): boolean {
        if (errorFor[key]) throw new errorFor[key](`raised for ${key}`);

        return data === "header.payload" && signature === "signature" && key === "right";
      },
    } as unknown as SigningAlgorithm;
    const verify = (keys: unknown[]) =>
      new VerifierContext({ jwa, keys }).verify({ data, signature: "signature" });

    describe("when a key raises JWT::VerificationError and a later key matches", () => {
      it("is expected to be(true)", () => {
        expect(verify(["verification_error", "right"])).toBe(true);
      });
    });

    describe("when a key raises JWT::VerificationError and no key matches", () => {
      it("raises the error", () => {
        expect(() => verify(["verification_error", "wrong"])).toThrow(
          new VerificationError("raised for verification_error"),
        );
      });
    });

    for (const [key, name] of [
      ["signature_error", "JWT::SignatureError"],
      ["malformed_token_error", "JWT::MalformedTokenError"],
      ["argument_error", "ArgumentError"],
    ]) {
      describe(`when a key raises ${name} and a later key matches`, () => {
        it("raises the error without trying the later key", () => {
          expect(() => verify([key, "right"])).toThrow(new errorFor[key](`raised for ${key}`));
        });
      });
    }
  });
});
