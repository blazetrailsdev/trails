import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { JWKError } from "../../lib/error.js";
import { JWK } from "../../lib/jwk.js";
import { Set } from "../../lib/jwk/set.js";

const testPkey = (name: string): unknown =>
  OpenSSL.PKey.read(
    readFileSync(join(import.meta.dirname, "..", "fixtures", "keys", name), "utf8"),
  );

const octKey = (k: string) => JWK.new({ kty: "oct", k: Base64.strictEncode64(k) });

describe("JWT::JWK::Set", () => {
  describe(".new", () => {
    it("can create an empty set", () => {
      expect(new Set().keys).toEqualRuby([]);
    });

    describe("can create a set", () => {
      it("from a JWK", () => {
        const jwk = JWK.new("testkey");
        expect(new Set(jwk).keys).toEqualRuby([jwk]);
      });

      it("from a JWKS hash with symbol keys", () => {
        const jwks = { keys: [{ kty: "oct", k: Base64.strictEncode64("testkey") }] };
        const jwk = octKey("testkey");
        expect(new Set(jwks).keys).toEqualRuby([jwk]);
      });

      it("from a JWKS hash with string keys", () => {
        const jwks = { keys: [{ kty: "oct", k: Base64.strictEncode64("testkey") }] };
        const jwk = octKey("testkey");
        expect(new Set(jwks).keys).toEqualRuby([jwk]);
      });

      it("from an array of keys", () => {
        const jwk = JWK.new("testkey");
        expect(new Set([jwk]).keys).toEqualRuby([jwk]);
      });

      it("from an existing JWT::JWK::Set", () => {
        const jwks = new Set(octKey("testkey"));
        expect(new Set(jwks).eql(jwks)).toBe(true);
      });
    });

    describe("when created from an existing JWT::JWK::Set", () => {
      const setup = () => {
        const jwk = octKey("testkey");
        const other = octKey("otherkey");
        const original = new Set([jwk]);
        const copy = new Set(original);
        return { jwk, other, original, copy };
      };

      it("does not share the key collection with the original", () => {
        const { original, copy } = setup();
        expect(copy.keys).not.toBe(original.keys);
      });

      it("keeps the original intact when keys are added to the copy", () => {
        const { jwk, other, original, copy } = setup();
        copy.add(other);
        expect(original.keys).toEqualRuby([jwk]);
      });

      it("keeps the original intact when keys are removed from the copy", () => {
        const { jwk, original, copy } = setup();
        copy.delete(jwk);
        expect(original.keys).toEqualRuby([jwk]);
      });

      it("keeps the original intact when the copy is filtered", () => {
        const { jwk, original, copy } = setup();
        copy.selectBang(() => false);
        expect(original.keys).toEqualRuby([jwk]);
      });

      it("shares the key objects with the original", () => {
        const { original, copy } = setup();
        expect(copy.keys[0]).toBe(original.keys[0]);
      });
    });

    describe("when duplicated", () => {
      const setup = () => {
        const jwk = octKey("testkey");
        const other = octKey("otherkey");
        return { jwk, other, original: new Set([jwk]) };
      };

      it("does not share the key collection with the original", () => {
        const { original } = setup();
        expect(rbObjDup(original).keys).not.toBe(original.keys);
      });

      it("keeps the original intact when keys are added to the duplicate", () => {
        const { jwk, other, original } = setup();
        rbObjDup(original).add(other);
        expect(original.keys).toEqualRuby([jwk]);
      });

      it("keeps the original intact when the duplicate is filtered", () => {
        const { jwk, original } = setup();
        rbObjDup(original).rejectBang(() => true);
        expect(original.keys).toEqualRuby([jwk]);
      });
    });

    describe("when a union is built from it", () => {
      it("keeps the original intact", () => {
        const jwk = octKey("testkey");
        const other = octKey("otherkey");
        const original = new Set([jwk]);
        original.union([other]);
        expect(original.keys).toEqualRuby([jwk]);
      });
    });

    it("ignores keys with unsupported kty values (RFC 7517 §5), required for hybrid PQC", () => {
      const jwks = {
        keys: [
          { kty: "unknown", alg: "unknown-alg", kid: "unknown" },
          { kty: "oct", k: Base64.strictEncode64("testkey") },
        ],
      };
      const set = new Set(jwks);
      expect(set.size()).toBe(1);
      expect(set.keys[0].get("kty")).toBe("oct");
    });

    it("ignores keys with unsupported kty values when constructed from an array (RFC 7517 §5)", () => {
      const keys = [
        { kty: "unknown", alg: "unknown-alg", kid: "unknown" },
        { kty: "oct", k: Base64.strictEncode64("testkey") },
      ];
      const set = new Set(keys);
      expect(set.size()).toBe(1);
      expect(set.keys[0].get("kty")).toBe("oct");
    });

    it("returns an empty set when all keys have unsupported kty values", () => {
      const jwks = {
        keys: [
          { kty: "unknown", alg: "unknown-alg", kid: "unknown-1" },
          { kty: "future", alg: "future-alg", kid: "future-1" },
        ],
      };
      expect(new Set(jwks).size()).toBe(0);
    });

    it("raises on malformed keys with a known kty", () => {
      const jwks = { keys: [{ kty: "RSA" }] };
      expect(() => new Set(jwks)).toThrow(JWKError);
      expect(() => new Set(jwks)).toThrow(/Key format is invalid for RSA/);
    });

    it("raises an error on invalid inputs", () => {
      expect(() => new Set(42)).toThrow(ArgumentError);
    });
  });

  describe(".export", () => {
    it("exports the JWKS to Hash", () => {
      const jwk = octKey("testkey");
      const exported = new Set(jwk).export();
      expect(exported.keys.length).toBe(1);
      expect(exported.keys[0]).toEqual(jwk.export());
    });
  });

  describe(".eql?", () => {
    it("correctly classifies equal sets", () => {
      const jwk = octKey("testkey");
      expect(new Set(jwk).eql(new Set(jwk))).toBe(true);
    });

    it("correctly classifies different sets", () => {
      const jwks1 = new Set(octKey("testkey"));
      const jwks2 = new Set(octKey("testkex"));
      expect(jwks1.eql(jwks2)).toBe(false);
    });
  });

  describe(".uniq!", () => {
    it("filters out equal keys", () => {
      const jwks = new Set([octKey("testkey"), octKey("testkey")]);
      jwks.uniqBang();
      expect(jwks.keys.length).toBe(1);
    });
  });

  describe(".select!", () => {
    it("filters the keyset", () => {
      const jwks = new Set([]);
      jwks.add(JWK.new(testPkey("rsa-2048-private.pem")));
      jwks.add(JWK.new(testPkey("ec384-private.pem")));
      jwks.selectBang((k) => k.get("kty") === "RSA");
      expect(jwks.size()).toBe(1);
      expect(jwks.keys[0].get("kty")).toBe("RSA");
    });
  });

  describe(".reject!", () => {
    it("filters the keyset", () => {
      const jwks = new Set([]);
      jwks.add(JWK.new(testPkey("rsa-2048-private.pem")));
      jwks.add(JWK.new(testPkey("ec384-private.pem")));
      jwks.rejectBang((k) => k.get("kty") === "RSA");
      expect(jwks.size()).toBe(1);
      expect(jwks.keys[0].get("kty")).toBe("EC");
    });
  });

  describe(".merge", () => {
    describe("merges two JWKSs", () => {
      const setup = () => ({
        jwks1: new Set(JWK.new(testPkey("rsa-2048-private.pem"))),
        jwks2: new Set(JWK.new(testPkey("ec384-private.pem"))),
      });

      it("when called via .union", () => {
        const { jwks1, jwks2 } = setup();
        const jwks3 = jwks1.union(jwks2);
        expect(jwks1.size()).toBe(1);
        expect(jwks2.size()).toBe(1);
        expect(jwks3.size()).toBe(2);
        expect(jwks3.keys).toInclude(jwks1.keys[0]);
        expect(jwks3.keys).toInclude(jwks2.keys[0]);
      });

      it('when called via "|" operator', () => {
        const { jwks1, jwks2 } = setup();
        const jwks3 = jwks1.union(jwks2);
        expect(jwks1.size()).toBe(1);
        expect(jwks2.size()).toBe(1);
        expect(jwks3.size()).toBe(2);
        expect(jwks3.keys).toInclude(jwks1.keys[0]);
        expect(jwks3.keys).toInclude(jwks2.keys[0]);
      });

      it("when called directly", () => {
        const { jwks1, jwks2 } = setup();
        const jwks3 = jwks1.merge(jwks2);
        expect(jwks1.size()).toBe(2);
        expect(jwks2.size()).toBe(1);
        expect(jwks3.eql(jwks1)).toBe(true);
        expect(jwks3.keys).toInclude(jwks2.keys[0]);
      });
    });
  });
});
