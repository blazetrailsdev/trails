import { CBOR } from "@blazetrails/cbor";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { COSE } from "../../../lib/index.js";

type CoseMap = Hash<number, unknown>;

const b = (data: string): Uint8Array => new TextEncoder().encode(data);

describe("COSE::Key::RSA", () => {
  describe(".new", () => {
    it("can build a public key", () => {
      const key = new COSE.Key.RSA({ n: b("n"), e: b("e") });

      expect(key.n).toEqual(b("n"));
      expect(key.e).toEqual(b("e"));
    });

    it("can build a private key with two primes", () => {
      const key = new COSE.Key.RSA({
        n: b("n"),
        e: b("e"),
        d: b("d"),
        p: b("p"),
        q: b("q"),
        dp: b("dP"),
        dq: b("dQ"),
        qinv: b("qInv"),
      });

      expect(key.n).toEqual(b("n"));
      expect(key.e).toEqual(b("e"));
      expect(key.d).toEqual(b("d"));
      expect(key.p).toEqual(b("p"));
      expect(key.q).toEqual(b("q"));
      expect(key.dp).toEqual(b("dP"));
      expect(key.dq).toEqual(b("dQ"));
      expect(key.qinv).toEqual(b("qInv"));
    });

    it("validates presence of all public key fields", () => {
      expect(() => new COSE.Key.RSA({ n: b("n"), e: null })).toThrow(
        "Required public field e is missing",
      );

      expect(() => new COSE.Key.RSA({ n: null, e: b("e") })).toThrow(
        "Required public field n is missing",
      );
    });

    it("validates presence of all private key fields", () => {
      const privateFields = {
        d: b("d"),
        p: b("p"),
        q: b("q"),
        dp: b("dP"),
        dq: b("dQ"),
        qinv: b("qInv"),
      };

      const publicFields = { n: b("n"), e: b("e") };

      const validArguments = { ...publicFields, ...privateFields };

      for (const k of Object.keys(privateFields)) {
        const invalidArguments = { ...validArguments, [k]: null };

        expect(() => new COSE.Key.RSA(invalidArguments)).toThrow(
          `Incomplete private fields, ${k} is missing`,
        );
      }
    });
  });

  describe(".deserialize", () => {
    it("returns an error if key type is wrong", () => {
      expect(() =>
        COSE.Key.RSA.deserialize(
          CBOR.encode(
            new Map<number, unknown>([
              [1, 4],
              [-1, "n"],
              [-2, "e"],
            ]),
          ),
        ),
      ).toThrow("Not an RSA key");
    });

    it("works", () => {
      const key = COSE.Key.RSA.deserialize(
        CBOR.encode(
          new Map<number, unknown>([
            [5, b("init-vector")],
            [4, 1],
            [3, -37],
            [2, b("id")],
            [1, 3],
            [-1, b("n")],
            [-2, b("e")],
            [-3, b("d")],
            [-4, b("p")],
            [-5, b("q")],
            [-6, b("dP")],
            [-7, b("dQ")],
            [-8, b("qInv")],
          ]),
        ),
      );

      expect(key.baseIv).toEqual(b("init-vector"));
      expect(key.keyOps).toBe(1);
      expect(key.alg).toBe(-37);
      expect(key.kid).toEqual(b("id"));
      expect(key.n).toEqual(b("n"));
      expect(key.e).toEqual(b("e"));
      expect(key.d).toEqual(b("d"));
      expect(key.p).toEqual(b("p"));
      expect(key.q).toEqual(b("q"));
      expect(key.dp).toEqual(b("dP"));
      expect(key.dq).toEqual(b("dQ"));
      expect(key.qinv).toEqual(b("qInv"));
    });
  });

  describe("#to_pkey", () => {
    const originalPkey = new OpenSSL.PKey.RSA(2048);

    const pkey = () => COSE.Key.RSA.fromPkey(originalPkey).toPkey();

    it("it generates an instance of OpenSSL::PKey::PKey", () => {
      expect(pkey()).toBeInstanceOf(OpenSSL.PKey.RSA);
    });

    it("it generates the same key", () => {
      for (const [paramName, paramValue] of Object.entries(pkey().params)) {
        expect(paramValue, `expected key param ${paramName} to match`).toEqual(
          originalPkey.params[paramName as keyof typeof originalPkey.params],
        );
      }
    });

    describe("for a public key", () => {
      const originalPublicKey = originalPkey.publicKey;

      const pkey = () => COSE.Key.RSA.fromPkey(originalPublicKey).toPkey();

      it("it generates an instance of OpenSSL::PKey::PKey", () => {
        expect(pkey()).toBeInstanceOf(OpenSSL.PKey.RSA);
      });

      it("it generates the same key", () => {
        for (const [paramName, paramValue] of Object.entries(pkey().params)) {
          expect(paramValue, `expected key param ${paramName} to match`).toEqual(
            originalPublicKey.params[paramName as keyof typeof originalPublicKey.params],
          );
        }
      });
    });
  });

  describe("#serialize", () => {
    it("works", () => {
      const key = new COSE.Key.RSA({
        kid: b("id"),
        alg: -37,
        keyOps: 1,
        baseIv: b("init-vector"),
        n: b("n"),
        e: b("e"),
        d: b("d"),
        p: b("p"),
        q: b("q"),
        dp: b("dP"),
        dq: b("dQ"),
        qinv: b("qInv"),
      });

      const map = CBOR.decode(key.serialize()) as CoseMap;

      expect(map.get(5)).toEqual(b("init-vector"));
      expect(map.get(4)).toBe(1);
      expect(map.get(3)).toBe(-37);
      expect(map.get(2)).toEqual(b("id"));
      expect(map.get(1)).toBe(3);
      expect(map.get(-1)).toEqual(b("n"));
      expect(map.get(-2)).toEqual(b("e"));
      expect(map.get(-3)).toEqual(b("d"));
      expect(map.get(-4)).toEqual(b("p"));
      expect(map.get(-5)).toEqual(b("q"));
      expect(map.get(-6)).toEqual(b("dP"));
      expect(map.get(-7)).toEqual(b("dQ"));
      expect(map.get(-8)).toEqual(b("qInv"));
    });

    it("does not include labels without value", () => {
      const key = new COSE.Key.RSA({ n: b("n"), e: b("e") });

      const map = CBOR.decode(key.serialize()) as CoseMap;

      expect(map.size).toBe(3);
      expect(map.get(1)).toBe(3);
      expect(map.get(-1)).toEqual(b("n"));
      expect(map.get(-2)).toEqual(b("e"));
    });
  });
});
