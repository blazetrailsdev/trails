import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EncodeError, VerificationKeyError } from "../../lib/error.js";
import { Hmac } from "../../lib/jwa/hmac.js";
import { JWT } from "../../lib/jwt.js";

describe("JWT::JWA::Hmac", () => {
  const instance = new Hmac("HS256", OpenSSL.Digest.SHA256);
  const validSignature = Uint8Array.from([
    60, 56, 87, 72, 185, 194, 150, 13, 18, 148, 76, 245, 94, 91, 201, 64, 111, 91, 167, 156, 43,
    148, 41, 113, 168, 156, 137, 12, 11, 31, 58, 97,
  ]);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#sign", () => {
    let hmacSecret: unknown = "secret_key";
    const subject = () => instance.sign({ data: "test", signingKey: hmacSecret });

    describe("when signing with a key", () => {
      it("is expected to eq(valid_signature)", () => {
        hmacSecret = "secret_key";
        expect(Uint8Array.from(subject())).toEqual(validSignature);
      });
    });

    describe("when nil hmac_secret is passed", () => {
      beforeEach(() => {
        hmacSecret = null;
      });

      it("raises JWT::EncodeError", () => {
        expect(subject).toThrow(new EncodeError("HMAC key expected to be a String"));
      });

      it("does not call OpenSSL::HMAC.digest", () => {
        const digest = vi.spyOn(OpenSSL.HMAC, "digest");
        expect(subject).toThrow(EncodeError);
        expect(digest).not.toHaveBeenCalled();
      });
    });

    describe("when blank hmac_secret is passed", () => {
      beforeEach(() => {
        hmacSecret = "";
      });

      it("raises JWT::EncodeError", () => {
        expect(subject).toThrow(new EncodeError("HMAC key cannot be empty"));
      });

      it("does not call OpenSSL::HMAC.digest", () => {
        const digest = vi.spyOn(OpenSSL.HMAC, "digest");
        expect(subject).toThrow(EncodeError);
        expect(digest).not.toHaveBeenCalled();
      });
    });

    describe("when hmac_secret is passed", () => {
      beforeEach(() => {
        hmacSecret = "test";
      });

      describe("when OpenSSL 3.0 raises a malloc failure", () => {
        beforeEach(() => {
          vi.spyOn(OpenSSL.HMAC, "digest").mockImplementation(() => {
            throw new OpenSSL.HMACError("EVP_PKEY_new_mac_key: malloc failure");
          });
        });

        it("raises the original error", () => {
          expect(subject).toThrow(new OpenSSL.HMACError("EVP_PKEY_new_mac_key: malloc failure"));
        });
      });

      describe("when OpenSSL raises any other error", () => {
        beforeEach(() => {
          vi.spyOn(OpenSSL.HMAC, "digest").mockImplementation(() => {
            throw new OpenSSL.HMACError("Another Random Error");
          });
        });

        it("raises the original error", () => {
          expect(subject).toThrow(new OpenSSL.HMACError("Another Random Error"));
        });
      });

      describe("when other versions of openssl do not raise an exception", () => {
        const response = Uint8Array.from(
          atob("iM0hCLU0fZc885zfkFPX3UJwSHbYyam9ji0WglnT3fc="),
          (c) => c.charCodeAt(0),
        );
        beforeEach(() => {
          vi.spyOn(OpenSSL.HMAC, "digest").mockReturnValue(response);
        });

        it("is expected to eql(response)", () => {
          expect(subject()).toEqual(response);
        });
      });
    });

    describe("when enforce_hmac_key_length is enabled", () => {
      beforeEach(() => {
        JWT.configuration().decode.enforceHmacKeyLength = true;
      });

      afterEach(() => {
        JWT.configuration().decode.enforceHmacKeyLength = false;
      });

      describe("when key shorter than algorithm minimum", () => {
        it("raises error", () => {
          hmacSecret = "short";
          expect(subject).toThrow(
            new EncodeError("HMAC key must be at least 32 bytes for HS256 algorithm"),
          );
        });
      });

      describe("when key meets minimum length", () => {
        it("does not raise error", () => {
          hmacSecret = "a".repeat(32);
          expect(subject).not.toThrow();
        });
      });
    });
  });

  describe("#verify", () => {
    let signature: Uint8Array = validSignature;
    let hmacSecret: unknown = "secret_key";
    const subject = () => instance.verify({ data: "test", signature, verificationKey: hmacSecret });

    beforeEach(() => {
      signature = validSignature;
      hmacSecret = "secret_key";
    });

    describe("when signature is valid", () => {
      it("is expected to be(true)", () => {
        expect(subject()).toBe(true);
      });
    });

    describe("when signature is invalid", () => {
      it("is expected to be(false)", () => {
        signature = Uint8Array.from([60, 56, 87, 72, 185, 194]);
        expect(subject()).toBe(false);
      });
    });

    describe("when verification_key is not a String", () => {
      it("raises error", () => {
        hmacSecret = 123;
        expect(subject).toThrow(new VerificationKeyError("HMAC key expected to be a String"));
      });
    });

    describe("when verification_key is nil", () => {
      it("raises error and does not call OpenSSL::HMAC.digest", () => {
        hmacSecret = null;
        const digest = vi.spyOn(OpenSSL.HMAC, "digest");
        expect(subject).toThrow(new VerificationKeyError("HMAC key expected to be a String"));
        expect(digest).not.toHaveBeenCalled();
      });
    });

    describe("when verification_key is empty", () => {
      it("raises error and does not call OpenSSL::HMAC.digest", () => {
        hmacSecret = "";
        const digest = vi.spyOn(OpenSSL.HMAC, "digest");
        expect(subject).toThrow(new VerificationKeyError("HMAC key cannot be empty"));
        expect(digest).not.toHaveBeenCalled();
      });
    });

    describe("when enforce_hmac_key_length is enabled", () => {
      beforeEach(() => {
        JWT.configuration().decode.enforceHmacKeyLength = true;
      });

      afterEach(() => {
        JWT.configuration().decode.enforceHmacKeyLength = false;
      });

      describe("when key shorter than algorithm minimum", () => {
        it("raises error", () => {
          hmacSecret = "short";
          expect(subject).toThrow(
            new VerificationKeyError("HMAC key must be at least 32 bytes for HS256 algorithm"),
          );
        });
      });

      describe("when key meets minimum length", () => {
        it("does not raise error", () => {
          hmacSecret = "a".repeat(32);
          expect(subject).not.toThrow();
        });
      });
    });
  });
});
