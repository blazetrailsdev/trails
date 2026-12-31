import { CBOR } from "@blazetrails/cbor";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { COSE } from "../../../lib/index.js";

type CoseMap = Hash<number, unknown>;

const b = (data: string): Uint8Array => new TextEncoder().encode(data);

describe("COSE::Key::EC2", () => {
  describe(".new", () => {
    it("validates crv presence", () => {
      expect(() => new COSE.Key.EC2({ crv: null, x: b("x"), y: b("y") })).toThrow(
        "Required crv is missing",
      );
    });

    it("validates presence of at least x and y if d missing", () => {
      expect(() => new COSE.Key.EC2({ crv: 4, x: null, y: null })).toThrow(
        "Both x and y are required if d is missing",
      );

      expect(() => new COSE.Key.EC2({ crv: 4, x: b("x"), y: null })).toThrow(
        "Both x and y are required if d is missing",
      );

      expect(() => new COSE.Key.EC2({ crv: 4, x: null, y: b("y") })).toThrow(
        "Both x and y are required if d is missing",
      );
    });

    it("can build a public key", () => {
      const key = new COSE.Key.EC2({ crv: 4, x: b("x"), y: b("y") });

      expect(key.crv).toBe(4);
      expect(key.x).toEqual(b("x"));
      expect(key.y).toEqual(b("y"));
      expect(key.d).toBe(null);
    });

    it("can build a private key without x and y", () => {
      const key = new COSE.Key.EC2({ crv: 4, d: b("d") });

      expect(key.crv).toBe(4);
      expect(key.x).toBe(null);
      expect(key.y).toBe(null);
      expect(key.d).toEqual(b("d"));
    });

    it("can build a private key with x and y", () => {
      const key = new COSE.Key.EC2({ crv: 4, x: b("x"), y: b("y"), d: b("d") });

      expect(key.crv).toBe(4);
      expect(key.x).toEqual(b("x"));
      expect(key.y).toEqual(b("y"));
      expect(key.d).toEqual(b("d"));
    });
  });

  describe(".deserialize", () => {
    it("works", () => {
      const key = COSE.Key.EC2.deserialize(
        CBOR.encode(
          new Map<number, unknown>([
            [5, b("init-vector")],
            [4, 1],
            [3, -7],
            [2, b("id")],
            [1, 2],
            [-1, 1],
            [-2, b("x")],
            [-3, b("y")],
            [-4, b("d")],
          ]),
        ),
      );

      expect(key.baseIv).toEqual(b("init-vector"));
      expect(key.keyOps).toBe(1);
      expect(key.alg).toBe(-7);
      expect(key.kid).toEqual(b("id"));
      expect(key.crv).toBe(1);
      expect(key.x).toEqual(b("x"));
      expect(key.y).toEqual(b("y"));
      expect(key.d).toEqual(b("d"));
    });

    it("returns an error if key type is wrong", () => {
      expect(() =>
        COSE.Key.EC2.deserialize(
          CBOR.encode(
            new Map<number, unknown>([
              [1, 4],
              [-1, 1],
              [-2, "x"],
              [-3, "y"],
            ]),
          ),
        ),
      ).toThrow("Not an EC2 key");
    });
  });

  describe("#to_pkey", () => {
    it("works for an EC key in the P-256 curve", () => {
      const originalPkey = OpenSSL.PKey.EC.generate("prime256v1");
      const pkey = COSE.Key.EC2.fromPkey(originalPkey).toPkey();

      expect(pkey).toBeInstanceOf(OpenSSL.PKey.EC);
      expect(pkey.group.curveName).toBe("prime256v1");
      expect(pkey.publicKey!.toBn().toS(2)).toEqual(originalPkey.publicKey!.toBn().toS(2));
      expect(pkey.privateKey!.toS(2)).toEqual(originalPkey.privateKey!.toS(2));
    });

    it("works for an EC key in the P-384 curve", () => {
      const originalPkey = OpenSSL.PKey.EC.generate("secp384r1");
      const pkey = COSE.Key.EC2.fromPkey(originalPkey).toPkey();

      expect(pkey).toBeInstanceOf(OpenSSL.PKey.EC);
      expect(pkey.group.curveName).toBe("secp384r1");
      expect(pkey.publicKey!.toBn().toS(2)).toEqual(originalPkey.publicKey!.toBn().toS(2));
      expect(pkey.privateKey!.toS(2)).toEqual(originalPkey.privateKey!.toS(2));
    });

    it("works for an EC key in the P-521 curve", () => {
      const originalPkey = OpenSSL.PKey.EC.generate("secp521r1");
      const pkey = COSE.Key.EC2.fromPkey(originalPkey).toPkey();

      expect(pkey).toBeInstanceOf(OpenSSL.PKey.EC);
      expect(pkey.group.curveName).toBe("secp521r1");
      expect(pkey.publicKey!.toBn().toS(2)).toEqual(originalPkey.publicKey!.toBn().toS(2));
      expect(pkey.privateKey!.toS(2)).toEqual(originalPkey.privateKey!.toS(2));
    });

    it("works for an EC key in the secp256k1 curve", () => {
      const originalPkey = OpenSSL.PKey.EC.generate("secp256k1");
      const pkey = COSE.Key.EC2.fromPkey(originalPkey).toPkey();

      expect(pkey).toBeInstanceOf(OpenSSL.PKey.EC);
      expect(pkey.group.curveName).toBe("secp256k1");
      expect(pkey.publicKey!.toBn().toS(2)).toEqual(originalPkey.publicKey!.toBn().toS(2));
      expect(pkey.privateKey!.toS(2)).toEqual(originalPkey.privateKey!.toS(2));
    });

    it("works for an EC key that omits leading zero", () => {
      const x = Uint8Array.fromHex(
        "29c66038bceef92aa4539ea7fa27ceb98d8cf75506d842b88b9af69bc10acb",
      );
      const y = Uint8Array.fromHex(
        "599cd02b793ccb39566b2dc4eb87a7a1fafe46add7a6b884be6d5bd7ae4ed677",
      );
      const originalKey = new COSE.Key.EC2({
        kid: b("id"),
        alg: -7,
        keyOps: 1,
        baseIv: b("init-vector"),
        crv: 1,
        x,
        y,
      });

      const pkey = originalKey.toPkey();
      const key = COSE.Key.EC2.fromPkey(pkey);

      expect(pkey).toBeInstanceOf(OpenSSL.PKey.EC);
      expect(pkey.group.curveName).toBe("prime256v1");
      expect(key.x).toEqual(Uint8Array.of(0, ...x));
      expect(key.y).toEqual(y);
    });
  });

  describe("#serialize", () => {
    it("works", () => {
      const key = new COSE.Key.EC2({
        kid: b("id"),
        alg: -7,
        keyOps: 1,
        baseIv: b("init-vector"),
        crv: 1,
        x: b("x"),
        y: b("y"),
        d: b("d"),
      });

      const map = CBOR.decode(key.serialize()) as CoseMap;

      expect(map.get(5)).toEqual(b("init-vector"));
      expect(map.get(4)).toBe(1);
      expect(map.get(3)).toBe(-7);
      expect(map.get(2)).toEqual(b("id"));
      expect(map.get(1)).toBe(2);
      expect(map.get(-1)).toBe(1);
      expect(map.get(-2)).toEqual(b("x"));
      expect(map.get(-3)).toEqual(b("y"));
      expect(map.get(-4)).toEqual(b("d"));
    });

    it("does not include labels without value", () => {
      const key = new COSE.Key.EC2({ crv: 1, d: b("d") });

      const map = CBOR.decode(key.serialize()) as CoseMap;

      expect(map.size).toBe(3);
      expect(map.get(1)).toBe(2);
      expect(map.get(-1)).toBe(1);
      expect(map.get(-4)).toEqual(b("d"));
    });
  });
});
