import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjClone } from "@blazetrails/ruby-compat/include";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import "../../lib/jwt.js";
import { HMAC } from "../../lib/jwk/hmac.js";

const hmacKey = "secret-key";
const bytes = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));

describe("JWT::JWK::HMAC", () => {
  const jwk = (key: unknown = hmacKey): HMAC => new HMAC(key);

  describe(".new", () => {
    describe("when a secret key given", () => {
      it("creates an instance of the class", () => {
        expect(jwk()).toBeInstanceOf(HMAC);
        expect(jwk().isPrivate()).toBe(true);
      });
    });

    describe("when key is a number", () => {
      it("raises an ArgumentError", () => {
        expect(() => jwk(123)).toThrow(
          new ArgumentError("key must be of type String or Hash with key parameters"),
        );
      });
    });
  });

  describe("#keypair", () => {
    it("returns a string", () => {
      expect(jwk().keypair()).toEqual(bytes(hmacKey));
    });
  });

  describe("#export", () => {
    const kid = null;

    describe("when key is exported", () => {
      it("returns a hash with the key", () => {
        const subject = new HMAC(hmacKey, kid).export();
        expect(subject).toBeTypeOf("object");
        expect(subject).toInclude("kty", "kid");
      });
    });

    describe("when key is exported with private key", () => {
      it("returns a hash with the key", () => {
        const subject = new HMAC(hmacKey, kid).export({ includePrivate: true });
        expect(subject).toBeTypeOf("object");
        expect(subject).toInclude("kty", "kid", "k");
      });
    });
  });

  describe(".import", () => {
    const exportedKey = (): Record<string, unknown> =>
      new HMAC(hmacKey).export({ includePrivate: true });

    describe("when secret key is given", () => {
      it("returns a key", () => {
        const params = exportedKey();
        const subject = HMAC.import(params);
        expect(subject).toBeInstanceOf(HMAC);
        expect(subject.export({ includePrivate: true })).toEqual(params);
      });

      describe('with a custom "kid" value', () => {
        it('imports that "kid" value', () => {
          const subject = HMAC.import({ ...exportedKey(), kid: "custom_key_identifier" });
          expect(subject.kid()).toBe("custom_key_identifier");
        });
      });

      describe("with a common parameter", () => {
        it("imports that common parameter", () => {
          const subject = HMAC.import({ ...exportedKey(), use: "sig" });
          expect(subject.get("use")).toBe("sig");
        });
      });
    });

    describe("when example from RFC", () => {
      it("decodes the k", () => {
        const subject = HMAC.import({
          kty: "oct",
          k: "AyM1SysPpbyDfgZld3umj1qzKObwVMkoqQ-EstJQLr_T-1qS0gZH75aKtMN3Yj0iPS4hcgUuTwjAzZr1Z9CAow",
        });
        const expectedKey = bytes(
          '\x03#5K+\x0F\xA5\xBC\x83~\x06ew{\xA6\x8FZ\xB3(\xE6\xF0T\xC9(\xA9\x0F\x84\xB2\xD2P.\xBF\xD3\xFBZ\x92\xD2\x06G\xEF\x96\x8A\xB4\xC3wb="=.!r\x05.O\b\xC0\xCD\x9A\xF5g\xD0\x80\xA3',
        );
        expect(subject.verifyKey()).toEqual(expectedKey);
      });
    });
  });

  describe("#[]=", () => {
    describe("when k is given", () => {
      it("raises an error", () => {
        expect(() => jwk().set("k", "new_secret")).toThrow(
          new ArgumentError("cannot overwrite cryptographic key attributes"),
        );
      });
    });
  });

  describe("#==", () => {
    it("is equal to itself", () => {
      const subject = jwk();
      expect(subject.equals(subject)).toBe(true);
    });

    it("is equal to a clone of itself", () => {
      const subject = jwk();
      expect(subject.equals(rbObjClone(subject))).toBe(true);
    });

    it("is not equal to nil", () => {
      expect(jwk().equals(null)).toBe(false);
    });

    it("is not equal to boolean true", () => {
      expect(jwk().equals(true)).toBe(false);
    });

    it("is not equal to a non-key", () => {
      expect(jwk().equals({})).toBe(false);
    });

    it("is not equal to a different key", () => {
      expect(jwk().equals(new HMAC("other-key"))).toBe(false);
    });
  });

  describe("#<=>", () => {
    it("is equal to itself", () => {
      const subject = jwk();
      expect(subject.compareTo(subject)).toBe(0);
    });

    it("is equal to a clone of itself", () => {
      const subject = jwk();
      expect(subject.compareTo(rbObjClone(subject))).toBe(0);
    });

    it("is not comparable to nil", () => {
      expect(jwk().compareTo(null)).toEqual(null);
    });

    it("is not comparable to boolean true", () => {
      expect(jwk().compareTo(true)).toEqual(null);
    });

    it("is not comparable to a non-key", () => {
      expect(jwk().compareTo({})).toEqual(null);
    });

    it("is not equal to a different key", () => {
      expect(jwk().compareTo(new HMAC("other-key"))).not.toBe(0);
    });
  });
});
