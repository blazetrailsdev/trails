import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it, vi } from "vitest";
import {
  EncodeError,
  UnsupportedEcdsaCurve,
  VerificationError,
  VerificationKeyError,
} from "../../lib/error.js";
import { Ecdsa } from "../../lib/jwa/ecdsa.js";

const testPkey = (name: string): InstanceType<typeof OpenSSL.PKey.EC> =>
  OpenSSL.PKey.read(
    readFileSync(join(import.meta.dirname, "..", "fixtures", "keys", name), "utf8"),
  );

describe("JWT::JWA::Ecdsa", () => {
  describe(".curve_by_name", () => {
    describe("when secp256r1 is given", () => {
      it('is expected to eq {algorithm: "ES256", digest: "sha256"}', () => {
        expect(Ecdsa.curveByName("secp256r1")).toEqual({ algorithm: "ES256", digest: "sha256" });
      });
    });

    describe("when prime256v1 is given", () => {
      it('is expected to eq {algorithm: "ES256", digest: "sha256"}', () => {
        expect(Ecdsa.curveByName("prime256v1")).toEqual({ algorithm: "ES256", digest: "sha256" });
      });
    });

    describe("when secp521r1 is given", () => {
      it('is expected to eq {algorithm: "ES512", digest: "sha512"}', () => {
        expect(Ecdsa.curveByName("secp521r1")).toEqual({ algorithm: "ES512", digest: "sha512" });
      });
    });

    describe("when secp256k1 is given", () => {
      it('is expected to eq {algorithm: "ES256K", digest: "sha256"}', () => {
        expect(Ecdsa.curveByName("secp256k1")).toEqual({ algorithm: "ES256K", digest: "sha256" });
      });
    });

    describe("when unknown is given", () => {
      it("raises an error", () => {
        expect(() => Ecdsa.curveByName("unknown")).toThrow(UnsupportedEcdsaCurve);
      });
    });
  });

  const ecdsaKey = testPkey("ec256-private.pem");
  const data = "test data";
  const instance = new Ecdsa("ES256", "sha256");
  const signature = (): Uint8Array => instance.sign({ data, signingKey: ecdsaKey });

  describe("#verify", () => {
    describe("when the verification key is valid", () => {
      it("returns true for a valid signature", () => {
        expect(instance.verify({ data, signature: signature(), verificationKey: ecdsaKey })).toBe(
          true,
        );
      });

      it("returns false for an invalid signature", () => {
        expect(
          instance.verify({ data, signature: "invalid_signature", verificationKey: ecdsaKey }),
        ).toBe(false);
      });
    });

    describe("when verification results in a OpenSSL::PKey::PKeyError error", () => {
      it("raises a JWT::VerificationError", () => {
        vi.spyOn(ecdsaKey, "dsaVerifyAsn1").mockImplementation(() => {
          throw new OpenSSL.PKey.PKeyError("Error");
        });
        expect(() => instance.verify({ data, signature: "", verificationKey: ecdsaKey })).toThrow(
          new VerificationError("Signature verification raised"),
        );
        vi.restoreAllMocks();
      });
    });

    describe("when the verification key is not an OpenSSL::PKey::EC instance", () => {
      it("raises a JWT::VerificationKeyError", () => {
        expect(() =>
          instance.verify({ data, signature: "", verificationKey: "not_a_key" }),
        ).toThrow(
          new VerificationKeyError(
            "The given key is a String. It has to be an OpenSSL::PKey::EC instance",
          ),
        );
      });
    });

    describe("when the verification key is a point", () => {
      it("verifies the signature", () => {
        expect(ecdsaKey.publicKey).toBeInstanceOf(OpenSSL.PKey.EC.Point);
        expect(
          instance.verify({ data, signature: signature(), verificationKey: ecdsaKey.publicKey }),
        ).toBe(true);
      });
    });
  });

  describe("#sign", () => {
    describe("when the signing key is valid", () => {
      it("returns a valid signature", () => {
        expect(signature()).toBeInstanceOf(Uint8Array);
        expect(signature().length).toBeGreaterThan(0);
      });
    });

    describe("when the signing key is a public key", () => {
      it("raises a JWT::EncodeError", () => {
        const publicKey = testPkey("ec256-public.pem");
        expect(() => instance.sign({ data, signingKey: publicKey })).toThrow(
          new EncodeError("The given key is not a private key"),
        );
      });
    });

    describe("when the signing key is not an OpenSSL::PKey::EC instance", () => {
      it("raises a JWT::EncodeError", () => {
        expect(() => instance.sign({ data, signingKey: "not_a_key" })).toThrow(
          new EncodeError("The given key is a String. It has to be an OpenSSL::PKey::EC instance"),
        );
      });
    });

    describe("when the signing key uses an unsupported curve", () => {
      // BLOCKED: ruby-compat-ec-binary-curve-sect571r1
      it.skip("raises a JWT::EncodeError", () => {
        const invalidKey = OpenSSL.PKey.EC.generate("sect571r1");
        expect(() => instance.sign({ data, signingKey: invalidKey })).toThrow(
          new EncodeError("The ECDSA curve 'sect571r1' is not supported"),
        );
      });
    });

    describe("when the signing key is for another curve", () => {
      it("raises a JWT::EncodeError", () => {
        const otherCurveKey = OpenSSL.PKey.EC.generate("secp384r1");
        expect(() => instance.sign({ data, signingKey: otherCurveKey })).toThrow(
          new EncodeError("payload algorithm is ES256 but ES384 signing key was provided"),
        );
      });
    });
  });
});
