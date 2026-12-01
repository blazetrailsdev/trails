import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it, vi } from "vitest";
import { EncodeError, VerificationError, VerificationKeyError } from "../../lib/error.js";
import { Ps } from "../../lib/jwa/ps.js";

type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;

const testPkey = (name: string): RSA =>
  OpenSSL.PKey.read(
    readFileSync(join(import.meta.dirname, "..", "fixtures", "keys", name), "utf8"),
  ) as RSA;

const digestAlgorithm = (ps: Ps): string =>
  (ps as unknown as { digestAlgorithm: string }).digestAlgorithm;

describe("JWT::JWA::Ps", () => {
  const rsaKey = testPkey("rsa-2048-private.pem");
  const data = "test data";
  const ps256Instance = new Ps("PS256");
  const ps384Instance = new Ps("PS384");
  const ps512Instance = new Ps("PS512");

  describe("#initialize", () => {
    it("initializes with the correct algorithm and digest", () => {
      expect(ps256Instance.alg).toBe("PS256");
      expect(digestAlgorithm(ps256Instance)).toBe("sha256");

      expect(ps384Instance.alg).toBe("PS384");
      expect(digestAlgorithm(ps384Instance)).toBe("sha384");

      expect(ps512Instance.alg).toBe("PS512");
      expect(digestAlgorithm(ps512Instance)).toBe("sha512");
    });
  });

  describe("#sign", () => {
    describe("with a valid RSA key", () => {
      it("signs the data with PS256", () => {
        expect(ps256Instance.sign({ data, signingKey: rsaKey })).not.toBeNull();
      });

      it("signs the data with PS384", () => {
        expect(ps384Instance.sign({ data, signingKey: rsaKey })).not.toBeNull();
      });

      it("signs the data with PS512", () => {
        expect(ps512Instance.sign({ data, signingKey: rsaKey })).not.toBeNull();
      });
    });

    describe("with an invalid key", () => {
      it("raises an error", () => {
        expect(() => ps256Instance.sign({ data, signingKey: "invalid_key" })).toThrow(
          /The given key is a String. It has to be an OpenSSL::PKey::RSA instance./,
        );
      });
    });

    describe("with a public key", () => {
      it("raises an error", () => {
        expect(() =>
          ps256Instance.sign({ data, signingKey: testPkey("rsa-2048-public.pem") }),
        ).toThrow(new EncodeError("The given key is not a private key"));
      });
    });

    describe("with a key length less than 2048 bits", () => {
      it("raises an error", () => {
        const key = OpenSSL.PKey.RSA.generate(1536);
        expect(() => ps256Instance.sign({ data, signingKey: key })).toThrow(
          new EncodeError("The key length must be greater than or equal to 2048 bits"),
        );
      });
    });
  });

  describe("#verify", () => {
    const ps256Signature = ps256Instance.sign({ data, signingKey: rsaKey });
    const ps384Signature = ps384Instance.sign({ data, signingKey: rsaKey });
    const ps512Signature = ps512Instance.sign({ data, signingKey: rsaKey });

    describe("with a valid RSA key", () => {
      it("verifies the signature with PS256", () => {
        expect(
          ps256Instance.verify({ data, signature: ps256Signature, verificationKey: rsaKey }),
        ).toBe(true);
      });

      it("verifies the signature with PS384", () => {
        expect(
          ps384Instance.verify({ data, signature: ps384Signature, verificationKey: rsaKey }),
        ).toBe(true);
      });

      it("verifies the signature with PS512", () => {
        expect(
          ps512Instance.verify({ data, signature: ps512Signature, verificationKey: rsaKey }),
        ).toBe(true);
      });
    });

    describe("with an invalid signature", () => {
      it("raises a verification error", () => {
        expect(
          ps256Instance.verify({ data, signature: "invalid_signature", verificationKey: rsaKey }),
        ).toBe(false);
      });
    });

    describe("when the verification key is not an OpenSSL::PKey::RSA instance", () => {
      it("raises a JWT::VerificationKeyError", () => {
        expect(() =>
          ps256Instance.verify({ data, signature: ps256Signature, verificationKey: "not_a_key" }),
        ).toThrow(
          new VerificationKeyError(
            "The given key is a String. It has to be an OpenSSL::PKey::RSA instance",
          ),
        );
      });
    });

    describe("when verification results in a OpenSSL::PKey::PKeyError error", () => {
      it("raises a JWT::VerificationError", () => {
        const spy = vi.spyOn(rsaKey, "verifyPss").mockImplementation(() => {
          throw new OpenSSL.PKey.PKeyError("Error");
        });
        try {
          expect(() =>
            ps256Instance.verify({ data, signature: ps256Signature, verificationKey: rsaKey }),
          ).toThrow(new VerificationError("Signature verification raised"));
        } finally {
          spy.mockRestore();
        }
      });
    });
  });
});
