import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { EncodeError, VerificationKeyError } from "../../lib/error.js";
import { Rsa } from "../../lib/jwa/rsa.js";

type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;

const testPkey = (name: string): RSA =>
  OpenSSL.PKey.read(
    readFileSync(join(import.meta.dirname, "..", "fixtures", "keys", name), "utf8"),
  ) as RSA;

describe("JWT::JWA::Rsa", () => {
  const rsaKey = testPkey("rsa-2048-private.pem");
  const data = "test data";
  const rsaInstance = new Rsa("RS256");

  describe("#initialize", () => {
    it("initializes with the correct algorithm and digest", () => {
      expect(rsaInstance.alg).toBe("RS256");
      expect((rsaInstance as unknown as { digest: string }).digest).toBe("SHA256");
    });
  });

  describe("#sign", () => {
    describe("with a valid RSA key", () => {
      it("signs the data", () => {
        const signature = rsaInstance.sign({ data, signingKey: rsaKey });
        expect(signature).not.toBeNull();
      });
    });

    describe("with a key length less than 2048 bits", () => {
      it("raises an error", () => {
        const key = OpenSSL.PKey.RSA.generate(1024);
        expect(() => rsaInstance.sign({ data, signingKey: key })).toThrow(
          new EncodeError("The key length must be greater than or equal to 2048 bits"),
        );
      });
    });

    describe("with an invalid key", () => {
      it("raises an error", () => {
        expect(() => rsaInstance.sign({ data, signingKey: "invalid_key" })).toThrow(
          /The given key is a String. It has to be an OpenSSL::PKey::RSA instance/,
        );
      });
    });

    describe("with a public key", () => {
      it("raises an error", () => {
        expect(() =>
          rsaInstance.sign({ data, signingKey: testPkey("rsa-2048-public.pem") }),
        ).toThrow(new EncodeError("The given key is not a private key"));
      });
    });
  });

  describe("#verify", () => {
    const signature = rsaInstance.sign({ data, signingKey: rsaKey });

    describe("with a valid RSA key", () => {
      it("returns true", () => {
        expect(rsaInstance.verify({ data, signature, verificationKey: rsaKey })).toBe(true);
      });
    });

    describe("with an invalid signature", () => {
      it("returns false", () => {
        expect(
          rsaInstance.verify({ data, signature: "invalid_signature", verificationKey: rsaKey }),
        ).toBe(false);
      });
    });

    describe("with an invalid key", () => {
      it("returns false", () => {
        expect(
          rsaInstance.verify({
            data,
            signature: "invalid_signature",
            verificationKey: OpenSSL.PKey.RSA.generate(2048),
          }),
        ).toBe(false);
      });
    });

    describe("when the verification key is not an OpenSSL::PKey::RSA instance", () => {
      it("raises a JWT::VerificationKeyError", () => {
        expect(() => rsaInstance.verify({ data, signature, verificationKey: "not_a_key" })).toThrow(
          new VerificationKeyError(
            "The given key is a String. It has to be an OpenSSL::PKey::RSA instance",
          ),
        );
      });
    });
  });
});
