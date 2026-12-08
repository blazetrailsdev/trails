import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type {} from "@blazetrails/vitest-matchers";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { rbModMethodDefined } from "@blazetrails/ruby-compat/object";
import { afterEach, describe, expect, it } from "vitest";
import { JWT } from "../../lib/jwt.js";
import { JWKError, VerificationKeyError } from "../../lib/error.js";
import { RSA } from "../../lib/jwk/rsa.js";
import { isOpenssl3, opensslVersion } from "../../lib/version.js";

const slice = (h: Record<string, unknown>, ...keys: string[]): Record<string, string> =>
  Object.fromEntries(keys.filter((k) => Object.hasOwn(h, k)).map((k) => [k, h[k] as string]));

describe("JWT::JWK::RSA", () => {
  const rsaKey = new OpenSSL.PKey.RSA(2048);

  describe(".new", () => {
    describe("when a keypair with both keys given", () => {
      it("creates an instance of the class", () => {
        const subject = new RSA(rsaKey);
        expect(subject).toBeInstanceOf(RSA);
        expect(subject.isPrivate()).toBe(true);
      });
    });

    describe("when a keypair with only public key is given", () => {
      it("creates an instance of the class", () => {
        const subject = new RSA(rsaKey.publicKey);
        expect(subject).toBeInstanceOf(RSA);
        expect(subject.isPrivate()).toBe(false);
      });
    });
  });

  describe("#keypair", () => {
    it("warns to stderr", () => {
      expect(new RSA(rsaKey).keypair()).toBe(rsaKey);
    });
  });

  describe("#export", () => {
    describe("when keypair with private key is exported", () => {
      it("returns a hash with the public parts of the key", () => {
        const subject = new RSA(rsaKey).export();
        expect(subject).toBeTypeOf("object");
        expect(subject).toInclude("kty", "n", "e", "kid");
        expect(subject).not.toInclude("d", "p", "dp", "dq", "qi");
      });
    });

    describe("when keypair with public key is exported", () => {
      it("returns a hash with the public parts of the key", () => {
        const subject = new RSA(rsaKey.publicKey).export();
        expect(subject).toBeTypeOf("object");
        expect(subject).toInclude("kty", "n", "e", "kid");
        expect(subject).not.toInclude("d", "p", "dp", "dq", "qi");
      });
    });

    describe("when unsupported keypair is given", () => {
      it("raises an error", () => {
        expect(() => new RSA("key").export()).toThrow(ArgumentError);
      });
    });

    describe("when private key is requested", () => {
      it("returns a hash with the public AND private parts of the key", () => {
        const subject = new RSA(rsaKey).export({ includePrivate: true });
        expect(subject).toBeTypeOf("object");
        expect(subject).toInclude("kty", "n", "e", "kid", "d", "p", "q", "dp", "dq", "qi");
      });
    });
  });

  describe(".kid", () => {
    describe("when configuration says to use :rfc7638_thumbprint", () => {
      afterEach(() => JWT.configuration().resetBang());

      it("generates the kid based on the thumbprint", () => {
        JWT.configuration().jwk.kidGeneratorType = "rfc7638Thumbprint";
        expect((new RSA(new OpenSSL.PKey.RSA(2048)).kid() as string).length).toBe(43);
      });
    });

    describe("when kid is given as a String parameter", () => {
      it("uses the given kid", () => {
        expect(new RSA(new OpenSSL.PKey.RSA(2048), "given").kid()).toBe("given");
      });
    });

    describe("when kid is given in a hash parameter", () => {
      it("uses the given kid", () => {
        expect(new RSA(new OpenSSL.PKey.RSA(2048), { kid: "given" }).kid()).toBe("given");
      });
    });
  });

  describe("#verify", () => {
    const data = "data_to_sign";

    describe("when the signature is valid", () => {
      it("returns true", () => {
        const rsa = new RSA(rsaKey, { alg: "RS256" });
        const signature = rsa.sign({ data });
        expect(rsa.verify({ data, signature })).toBe(true);
      });
    });

    describe("when the signature is invalid", () => {
      it("returns false", () => {
        const rsa = new RSA(rsaKey, { alg: "RS256" });
        expect(rsa.verify({ data, signature: "invalid_signature" })).toBe(false);
      });
    });

    describe("when the jwk is missing the alg header", () => {
      it("raises JWT::JWKError", () => {
        const rsa = new RSA(rsaKey);
        expect(() => rsa.verify({ data, signature: "signature" })).toThrow(
          new JWKError('Could not resolve the JWA, the "alg" parameter is missing'),
        );
      });
    });

    describe("when the jwk has an invalid alg header", () => {
      it("raises JWT::VerificationKeyError", () => {
        const rsa = new RSA(rsaKey, { alg: "INVALID" });
        expect(() => rsa.verify({ data, signature: "signature" })).toThrow(
          new VerificationKeyError("Algorithm not supported"),
        );
      });
    });

    describe("when the jwk has none as the alg parameter", () => {
      it("raises JWT::JWKError", () => {
        const rsa = new RSA(rsaKey, { alg: "none" });
        expect(() => rsa.verify({ data, signature: "signature" })).toThrow(
          new JWKError("none algorithm usage not supported via JWK"),
        );
      });
    });

    describe("when the jwk has HS256 as the alg parameter", () => {
      it("raises JWT::VerificationKeyError", () => {
        const rsa = new RSA(rsaKey, { alg: "HS256" });
        expect(() => rsa.verify({ data, signature: "signature" })).toThrow(
          new VerificationKeyError("HMAC key expected to be a String"),
        );
      });
    });
  });

  describe(".common_parameters", () => {
    describe("when a common parameters hash is given", () => {
      it("imports the common parameter", () => {
        expect(new RSA(new OpenSSL.PKey.RSA(2048), { use: "sig" }).get("use")).toBe("sig");
      });

      it("converts string keys to symbol keys", () => {
        expect(new RSA(new OpenSSL.PKey.RSA(2048), { use: "sig" }).get("use")).toBe("sig");
      });
    });
  });

  describe(".import", () => {
    const exportedKey = new RSA(rsaKey).export();

    describe("when keypair is imported with symbol keys", () => {
      it("returns a hash with the public parts of the key", () => {
        const subject = RSA.import({ kty: "RSA", e: exportedKey.e, n: exportedKey.n });
        expect(subject).toBeInstanceOf(RSA);
        expect(subject.isPrivate()).toBe(false);
        expect(subject.export()).toEqual(exportedKey);
      });
    });

    describe("when keypair is imported with string keys from JSON", () => {
      it("returns a hash with the public parts of the key", () => {
        const subject = RSA.import({ kty: "RSA", e: exportedKey.e, n: exportedKey.n });
        expect(subject).toBeInstanceOf(RSA);
        expect(subject.isPrivate()).toBe(false);
        expect(subject.export()).toEqual(exportedKey);
      });
    });

    describe("when private key is included in the data", () => {
      it("creates a complete keypair", () => {
        const subject = RSA.import(new RSA(rsaKey).export({ includePrivate: true }));
        expect(subject).toBeInstanceOf(RSA);
        expect(subject.isPrivate()).toBe(true);
      });
    });

    describe("when jwk_data is given without e and/or n", () => {
      it("raises an error", () => {
        expect(() => RSA.import({ kty: "RSA" })).toThrow(
          new JWKError("Key format is invalid for RSA"),
        );
      });
    });
  });

  describe(".create_rsa_key_using_der", () => {
    const allJwkParameters = new RSA(rsaKey).export({ includePrivate: true });
    const subject = (...keys: string[]) =>
      RSA.createRsaKeyUsingDer(
        Object.fromEntries(
          Object.entries(slice(allJwkParameters, ...keys)).map(([k, v]) => [
            k,
            RSA.decodeOpenSslBn(v),
          ]),
        ),
      );

    describe("when public parameters (e, n) are given", () => {
      it("creates a valid RSA object representing a public key", () => {
        const rsa = subject("e", "n");
        expect(rsa).toBeInstanceOf(OpenSSL.PKey.RSA);
        expect(rsa.isPrivate()).toBe(false);
      });
    });

    describe("when only e, n, d, p and q are given", () => {
      it("raises an error telling all the exponents are required", () => {
        expect(() => subject("e", "n", "d", "p", "q")).toThrow(
          new JWKError(
            "When one of p, q, dp, dq or qi is given all the other optimization parameters also needs to be defined",
          ),
        );
      });
    });

    describe("when all key components n, e, d, p, q, dp, dq, qi are given", () => {
      it("creates a valid RSA object representing a public key", () => {
        const rsa = subject("n", "e", "d", "p", "q", "dp", "dq", "qi");
        expect(rsa).toBeInstanceOf(OpenSSL.PKey.RSA);
        expect(rsa.isPrivate()).toBe(true);
      });
    });

    describe("when e, n, d is given", () => {
      it("expects all CRT parameters given and raises error", () => {
        expect(() => subject("e", "n", "d")).toThrow(
          new JWKError(
            "Creating a RSA key with a private key requires the CRT parameters to be defined",
          ),
        );
      });
    });
  });

  describe(".create_rsa_key_using_sets", () => {
    const skip = !rbModMethodDefined(OpenSSL.PKey.RSA, "setKey") || isOpenssl3();
    const skipPartial = skip || opensslVersion().compare(new Gem.Version("2.2"))! < 0;
    const allJwkParameters = new RSA(rsaKey).export({ includePrivate: true });
    const subject = (...keys: string[]) =>
      RSA.createRsaKeyUsingSets(
        Object.fromEntries(
          Object.entries(slice(allJwkParameters, ...keys)).map(([k, v]) => [
            k,
            RSA.decodeOpenSslBn(v),
          ]),
        ),
      );

    describe("when public parameters (e, n) are given", () => {
      it.skipIf(skip)("creates a valid RSA object representing a public key", () => {
        const rsa = subject("e", "n");
        expect(rsa).toBeInstanceOf(OpenSSL.PKey.RSA);
        expect(rsa.isPrivate()).toBe(false);
      });
    });

    describe("when only e, n, d, p and q are given", () => {
      it.skipIf(skip)("raises an error telling all the exponents are required", () => {
        expect(() => subject("e", "n", "d", "p", "q")).toThrow(
          new JWKError(
            "When one of p, q, dp, dq or qi is given all the other optimization parameters also needs to be defined",
          ),
        );
      });
    });

    describe("when all key components n, e, d, p, q, dp, dq, qi are given", () => {
      it.skipIf(skip)("creates a valid RSA object representing a public key", () => {
        const rsa = subject("n", "e", "d", "p", "q", "dp", "dq", "qi");
        expect(rsa).toBeInstanceOf(OpenSSL.PKey.RSA);
        expect(rsa.isPrivate()).toBe(true);
      });
    });

    describe("when e, n, d is given", () => {
      it.skipIf(skipPartial)("creates a valid RSA object representing a private key", () => {
        const rsa = subject("e", "n", "d");
        expect(rsa).toBeInstanceOf(OpenSSL.PKey.RSA);
        expect(rsa.isPrivate()).toBe(true);
      });

      it.skipIf(skipPartial)("can be used for encryption and decryption", () => {
        const rsa = subject("e", "n", "d") as unknown as {
          privateDecrypt(data: Uint8Array): string;
          publicEncrypt(data: string): Uint8Array;
        };
        expect(rsa.privateDecrypt(rsa.publicEncrypt("secret"))).toBe("secret");
      });

      it.skipIf(skipPartial)("can be used for signing and verification", () => {
        const rsa = subject("e", "n", "d");
        const data = "data_to_sign";
        const signature = rsa.sign(OpenSSL.Digest.new("SHA512"), data);
        expect(rsa.verify(OpenSSL.Digest.new("SHA512"), signature, data)).toBe(true);
      });
    });
  });

  describe(".create_rsa_key_using_accessors", () => {
    const skip = !rbModMethodDefined(OpenSSL.PKey.RSA, "d=");
    const skipPartial = skip || opensslVersion().compare(new Gem.Version("2.2"))! < 0;
    const allJwkParameters = new RSA(rsaKey).export({ includePrivate: true });
    const subject = (...keys: string[]) =>
      RSA.createRsaKeyUsingAccessors(
        Object.fromEntries(
          Object.entries(slice(allJwkParameters, ...keys)).map(([k, v]) => [
            k,
            RSA.decodeOpenSslBn(v),
          ]),
        ),
      );

    describe("when public parameters (e, n) are given", () => {
      it.skipIf(skip)("creates a valid RSA object representing a public key", () => {
        const rsa = subject("e", "n");
        expect(rsa).toBeInstanceOf(OpenSSL.PKey.RSA);
        expect(rsa.isPrivate()).toBe(false);
      });
    });

    describe("when only e, n, d, p and q are given", () => {
      it.skipIf(skip)("raises an error telling all the exponents are required", () => {
        expect(() => subject("e", "n", "d", "p", "q")).toThrow(
          new JWKError(
            "When one of p, q, dp, dq or qi is given all the other optimization parameters also needs to be defined",
          ),
        );
      });
    });

    describe("when all key components n, e, d, p, q, dp, dq, qi are given", () => {
      it.skipIf(skip)("creates a valid RSA object representing a public key", () => {
        const rsa = subject("n", "e", "d", "p", "q", "dp", "dq", "qi");
        expect(rsa).toBeInstanceOf(OpenSSL.PKey.RSA);
        expect(rsa.isPrivate()).toBe(true);
      });
    });

    describe("when e, n, d is given", () => {
      it.skipIf(skipPartial)("creates a valid RSA object representing a private key", () => {
        const rsa = subject("e", "n", "d");
        expect(rsa).toBeInstanceOf(OpenSSL.PKey.RSA);
        expect(rsa.isPrivate()).toBe(true);
      });

      it.skipIf(skipPartial)("can be used for encryption and decryption", () => {
        const rsa = subject("e", "n", "d") as unknown as {
          privateDecrypt(data: Uint8Array): string;
          publicEncrypt(data: string): Uint8Array;
        };
        expect(rsa.privateDecrypt(rsa.publicEncrypt("secret"))).toBe("secret");
      });

      it.skipIf(skipPartial)("can be used for signing and verification", () => {
        const rsa = subject("e", "n", "d");
        const data = "data_to_sign";
        const signature = rsa.sign(OpenSSL.Digest.new("SHA512"), data);
        expect(rsa.verify(OpenSSL.Digest.new("SHA512"), signature, data)).toBe(true);
      });
    });
  });
});
