import { CBOR } from "@blazetrails/cbor";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { COSE } from "../../lib/index.js";

type CoseMap = Hash<number, unknown>;

const b = (data: string): Uint8Array => new TextEncoder().encode(data);

describe("COSE::Key", () => {
  describe(".serialize", () => {
    it("can serialize EC P-256 key", () => {
      const key = OpenSSL.PKey.EC.generate("prime256v1");

      const cbor = COSE.Key.serialize(key);
      const map = CBOR.decode(cbor) as CoseMap;

      expect(map.get(1)).toBe(2);
      expect(map.get(-1)).toBe(1);
      const publicKeyBytes = key.publicKey!.toBn().toS(2).slice(1);
      expect(map.get(-2)).toEqual(publicKeyBytes.slice(0, 32));
      expect(map.get(-3)).toEqual(publicKeyBytes.slice(32));
      expect(map.get(-4)).toEqual(key.privateKey!.toS(2));
    });

    it("can serialize EC P-384 key", () => {
      const key = OpenSSL.PKey.EC.generate("secp384r1");

      const cbor = COSE.Key.serialize(key);
      const map = CBOR.decode(cbor) as CoseMap;

      expect(map.get(1)).toBe(2);
      expect(map.get(-1)).toBe(2);
      const publicKeyBytes = key.publicKey!.toBn().toS(2).slice(1);
      expect(map.get(-2)).toEqual(publicKeyBytes.slice(0, 48));
      expect(map.get(-3)).toEqual(publicKeyBytes.slice(48));
      expect(map.get(-4)).toEqual(key.privateKey!.toS(2));
    });

    it("can serialize EC P-521 key", () => {
      const key = OpenSSL.PKey.EC.generate("secp521r1");

      const cbor = COSE.Key.serialize(key);
      const map = CBOR.decode(cbor) as CoseMap;

      expect(map.get(1)).toBe(2);
      expect(map.get(-1)).toBe(3);
      const publicKeyBytes = key.publicKey!.toBn().toS(2).slice(1);
      expect(map.get(-2)).toEqual(publicKeyBytes.slice(0, 66));
      expect(map.get(-3)).toEqual(publicKeyBytes.slice(66));
      expect(map.get(-4)).toEqual(key.privateKey!.toS(2));
    });

    it("can serialize RSA key", () => {
      const key = new OpenSSL.PKey.RSA(2048);

      const cbor = COSE.Key.serialize(key);
      const map = CBOR.decode(cbor) as CoseMap;

      expect(map.get(1)).toBe(3);
      expect(map.get(-1)).toEqual(key.params["n"]!.toS(2));
      expect(map.get(-2)).toEqual(key.params["e"]!.toS(2));
      expect(map.get(-3)).toEqual(key.params["d"]!.toS(2));
      expect(map.get(-4)).toEqual(key.params["p"]!.toS(2));
      expect(map.get(-5)).toEqual(key.params["q"]!.toS(2));
      expect(map.get(-6)).toEqual(key.params["dmp1"]!.toS(2));
      expect(map.get(-7)).toEqual(key.params["dmq1"]!.toS(2));
      expect(map.get(-8)).toEqual(key.params["iqmp"]!.toS(2));
    });

    it("can serialize RSA public key", () => {
      const key = new OpenSSL.PKey.RSA(2048).publicKey;

      const cbor = COSE.Key.serialize(key);
      const map = CBOR.decode(cbor) as CoseMap;

      expect(map.get(1)).toBe(3);
      expect(map.get(-1)).toEqual(key.params["n"]!.toS(2));
      expect(map.get(-2)).toEqual(key.params["e"]!.toS(2));
    });
  });

  describe(".deserialize", () => {
    it("returns error if unknown format", () => {
      const deserialize = () =>
        COSE.Key.deserialize(
          CBOR.encode(
            new Map<number, unknown>([
              [1, 100],
              [-1, "a"],
              [-2, "b"],
            ]),
          ),
        );
      expect(deserialize).toThrow(new COSE.UnknownKeyType("Unsupported or unknown key type 100"));
    });

    it("returns error if missing kty", () => {
      const deserialize = () =>
        COSE.Key.deserialize(
          CBOR.encode(
            new Map<number, unknown>([
              [-1, "a"],
              [-2, "b"],
            ]),
          ),
        );
      expect(deserialize).toThrow(new COSE.UnknownKeyType("Missing required key type kty label"));
    });

    it("deserializes OKP", () => {
      const key = COSE.Key.deserialize(
        CBOR.encode(
          new Map<number, unknown>([
            [1, 1],
            [-1, 4],
            [-2, b("x")],
            [-4, b("d")],
          ]),
        ),
      );

      expect(key).toBeInstanceOf(COSE.Key.OKP);
    });

    it("deserializes EC2", () => {
      const key = COSE.Key.deserialize(
        CBOR.encode(
          new Map<number, unknown>([
            [1, 2],
            [-1, 1],
            [-2, "x"],
            [-3, "y"],
            [-4, "d"],
          ]),
        ),
      );

      expect(key).toBeInstanceOf(COSE.Key.EC2);
    });

    it("deserializes RSA", () => {
      const key = COSE.Key.deserialize(
        CBOR.encode(
          new Map<number, unknown>([
            [1, 3],
            [-1, "n"],
            [-2, "e"],
          ]),
        ),
      );

      expect(key).toBeInstanceOf(COSE.Key.RSA);
    });

    // PERMANENT-SKIP: COSE::Key::Symmetric is not ported (RFC 0480 § 1); webauthn never reads one.
    it.skip("deserializes Symmetric", () => {});
  });
});
