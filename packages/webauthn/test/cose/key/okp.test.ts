import { CBOR } from "@blazetrails/cbor";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { COSE } from "../../../lib/index.js";

type CoseMap = Hash<number, unknown>;

const b = (data: string): Uint8Array => new TextEncoder().encode(data);

describe("COSE::Key::OKP", () => {
  describe(".new", () => {
    it("validates crv presence", () => {
      expect(() => new COSE.Key.OKP({ crv: null })).toThrow("Required crv is missing");
    });

    it("validates presence of at least x or d", () => {
      expect(() => new COSE.Key.OKP({ crv: 4 })).toThrow(
        "x and d cannot be missing simultaneously",
      );
    });

    it("can build a public key", () => {
      const key = new COSE.Key.OKP({ crv: 4, x: b("x") });

      expect(key.crv).toBe(4);
      expect(key.x).toEqual(b("x"));
      expect(key.d).toBe(null);
    });

    it("can build a private key without x", () => {
      const key = new COSE.Key.OKP({ crv: 4, d: b("d") });

      expect(key.crv).toBe(4);
      expect(key.x).toBe(null);
      expect(key.d).toEqual(b("d"));
    });

    it("can build a private key with x", () => {
      const key = new COSE.Key.OKP({ crv: 4, x: b("x"), d: b("d") });

      expect(key.crv).toBe(4);
      expect(key.x).toEqual(b("x"));
      expect(key.d).toEqual(b("d"));
    });
  });

  describe("#to_pkey", () => {
    it("works for an Ed25519 private key", () => {
      const originalPkey = OpenSSL.PKey.generateKey("ED25519");
      const pkey = COSE.Key.OKP.fromPkey(originalPkey).toPkey();

      expect(pkey).toBeInstanceOf(OpenSSL.PKey.PKey);
      expect(pkey.oid).toBe("ED25519");
      expect(pkey.publicToDer()).toEqual(originalPkey.publicToDer());
      expect(pkey.privateToDer()).toEqual(originalPkey.privateToDer());
    });

    it("works for an Ed25519 public key", () => {
      const originalPkey = OpenSSL.PKey.generateKey("ED25519");
      const publicKey = OpenSSL.PKey.read(originalPkey.publicToDer());
      const pkey = COSE.Key.OKP.fromPkey(publicKey).toPkey();

      expect(pkey).toBeInstanceOf(OpenSSL.PKey.PKey);
      expect(pkey.oid).toBe("ED25519");
      expect(pkey.publicToDer()).toEqual(originalPkey.publicToDer());
    });

    it("works for an Ed448 private key", () => {
      const originalPkey = OpenSSL.PKey.generateKey("ED448");
      const pkey = COSE.Key.OKP.fromPkey(originalPkey).toPkey();

      expect(pkey).toBeInstanceOf(OpenSSL.PKey.PKey);
      expect(pkey.oid).toBe("ED448");
      expect(pkey.publicToDer()).toEqual(originalPkey.publicToDer());
      expect(pkey.privateToDer()).toEqual(originalPkey.privateToDer());
    });

    it("works for an Ed448 public key", () => {
      const originalPkey = OpenSSL.PKey.generateKey("ED448");
      const publicKey = OpenSSL.PKey.read(originalPkey.publicToDer());
      const pkey = COSE.Key.OKP.fromPkey(publicKey).toPkey();

      expect(pkey).toBeInstanceOf(OpenSSL.PKey.PKey);
      expect(pkey.oid).toBe("ED448");
      expect(pkey.publicToDer()).toEqual(originalPkey.publicToDer());
    });
  });

  describe(".deserialize", () => {
    it("works", () => {
      const key = COSE.Key.OKP.deserialize(
        CBOR.encode(
          new Map<number, unknown>([
            [5, b("init-vector")],
            [4, 1],
            [3, 0],
            [2, b("id")],
            [1, 1],
            [-1, 4],
            [-2, b("x")],
            [-4, b("d")],
          ]),
        ),
      );

      expect(key.baseIv).toEqual(b("init-vector"));
      expect(key.keyOps).toBe(1);
      expect(key.alg).toBe(0);
      expect(key.kid).toEqual(b("id"));
      expect(key.crv).toBe(4);
      expect(key.x).toEqual(b("x"));
      expect(key.d).toEqual(b("d"));
    });

    it("returns an error if key type is wrong", () => {
      expect(() =>
        COSE.Key.OKP.deserialize(
          CBOR.encode(
            new Map<number, unknown>([
              [1, 2],
              [-1, 4],
              [-2, b("x")],
            ]),
          ),
        ),
      ).toThrow("Not an OKP key");
    });
  });

  describe("#serialize", () => {
    it("works", () => {
      const key = new COSE.Key.OKP({
        kid: b("id"),
        alg: -7,
        keyOps: 1,
        baseIv: b("init-vector"),
        crv: 4,
        x: b("x"),
        d: b("d"),
      });

      const map = CBOR.decode(key.serialize()) as CoseMap;

      expect(map.get(5)).toEqual(b("init-vector"));
      expect(map.get(4)).toBe(1);
      expect(map.get(3)).toBe(-7);
      expect(map.get(2)).toEqual(b("id"));
      expect(map.get(1)).toBe(1);
      expect(map.get(-1)).toBe(4);
      expect(map.get(-2)).toEqual(b("x"));
      expect(map.get(-4)).toEqual(b("d"));
    });

    it("does not include labels without value", () => {
      const key = new COSE.Key.OKP({ crv: 4, x: b("x") });

      const map = CBOR.decode(key.serialize()) as CoseMap;

      expect(map.size).toBe(3);
      expect(map.get(1)).toBe(1);
      expect(map.get(-1)).toBe(4);
      expect(map.get(-2)).toEqual(b("x"));
    });
  });
});
