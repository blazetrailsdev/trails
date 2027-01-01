import { readFileSync } from "node:fs";
import { join } from "node:path";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EncodeError, VerificationKeyError } from "../../lib/error.js";
import { Hmac } from "../../lib/jwa/hmac.js";
import { JWT } from "../../lib/jwt.js";

const testPkey = <T = InstanceType<typeof OpenSSL.PKey.RSA>>(name: string): T =>
  OpenSSL.PKey.read(
    readFileSync(join(import.meta.dirname, "..", "fixtures", "keys", name), "utf8"),
  ) as T;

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

    describe("when a PEM encoded public key is passed as hmac_secret", () => {
      it("raises JWT::EncodeError", () => {
        hmacSecret = testPkey("rsa-2048-private.pem").publicKey.toPem();
        expect(subject).toThrow(new EncodeError("HMAC key cannot be a public key or certificate"));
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

    describe("when verification_key is a public key or certificate", () => {
      const keys: Record<string, string> = {
        "an RSA public key in PEM": testPkey("rsa-2048-private.pem").publicKey.toPem(),
        "an EC public key in PEM":
          testPkey<InstanceType<typeof OpenSSL.PKey.EC>>("ec256-public.pem").toPem(),
        "a PKCS#1 RSA public key in PEM":
          "-----BEGIN RSA PUBLIC KEY-----\nMIIBCgKCAQEA\n-----END RSA PUBLIC KEY-----\n",
        "a PEM public key with leading whitespace": `\n  ${testPkey("rsa-2048-private.pem").publicKey.toPem()}`,
        "an X.509 certificate in PEM":
          "-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIU\n-----END CERTIFICATE-----\n",
        "an RFC 4716 SSH public key":
          "---- BEGIN SSH2 PUBLIC KEY ----\nAAAAB3NzaC1yc2EAAAADAQAB\n---- END SSH2 PUBLIC KEY ----\n",
        "an OpenSSH RSA public key": "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQC7 user@host",
        "an OpenSSH Ed25519 public key": "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGb9 user@host",
        "an OpenSSH ECDSA public key":
          "ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAA user@host",
        "an OpenSSH security key":
          "sk-ssh-ed25519@openssh.com AAAAGnNrLXNzaC1lZDI1NTE5QG9wZW5zc2guY29t user@host",
        "an OpenSSH certificate":
          "ssh-ed25519-cert-v01@openssh.com AAAAIHNzaC1lZDI1NTE5LWNlcnQ user@host",
        "an authorized_keys line with options":
          'from="10.0.0.1",no-pty ssh-rsa AAAAB3NzaC1yc2EAAAADAQAB user@host',
      };

      for (const [description, key] of Object.entries(keys)) {
        describe(`when it is ${description}`, () => {
          it("raises error and does not call OpenSSL::HMAC.digest", () => {
            hmacSecret = key;
            const digest = vi.spyOn(OpenSSL.HMAC, "digest");
            expect(subject).toThrow(
              new VerificationKeyError("HMAC key cannot be a public key or certificate"),
            );
            expect(digest).not.toHaveBeenCalled();
          });
        });
      }
    });

    describe("when verification_key is not public key material", () => {
      const keys: Record<string, string> = {
        "a secret starting with ssh-": "ssh-shared-secret",
        "a secret starting with sk-": "sk-live-0123456789abcdef",
        "an OpenSSH key type without key data": "ssh-rsa",
        "dashes that are not a PEM banner": "-----not-a-pem-banner-----",
        "an RSA private key in PEM": testPkey("rsa-2048-private.pem").toPem(),
        "an OpenSSH private key":
          "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA\n-----END OPENSSH PRIVATE KEY-----\n",
        "a secret that is not valid UTF-8": "\udcff\udcfenot utf-8",
      };

      for (const [description, key] of Object.entries(keys)) {
        describe(`when it is ${description}`, () => {
          it("is expected to be(true)", () => {
            hmacSecret = key;
            signature = OpenSSL.HMAC.digest(OpenSSL.Digest.new("SHA256"), key, "test");
            expect(subject()).toBe(true);
          });
        });
      }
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
