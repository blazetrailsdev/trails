import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type CryptoAdapter,
  cryptoAdapterConfig,
  getCrypto,
  registerCryptoAdapter,
} from "../lib/crypto-adapter.js";
import { OpenSSL } from "../lib/openssl.js";
import { TypeError } from "../lib/type-error.js";

type Answer = boolean | "PKeyError";
interface Fixture {
  data: string;
  ec: Record<
    string,
    {
      digest: string;
      private_der: string;
      private_pkcs8: string;
      public_der: string;
      signatures: Record<string, { signature: string; verify: Answer }>;
    }
  >;
  rsa: {
    private_der: string;
    private_pkcs8: string;
    pkcs1: Record<string, { signature: string; verify: Answer }>;
    pss: Record<string, { signature: string; auto: Answer; digest: Answer }>;
  };
  raw: Record<
    string,
    {
      private_der: string;
      public_der: string;
      private_pem: string;
      public_pem: string;
      signatures: Record<string, { signature: string; verify: Answer }>;
    }
  >;
}

const mri = JSON.parse(
  readFileSync(join(import.meta.dirname, "fixtures", "openssl-pkey", "keys.json"), "utf8"),
) as Fixture;
const bin = (base64: string): Uint8Array => new Uint8Array(Buffer.from(base64, "base64"));
const answer = (verify: () => boolean): Answer => {
  try {
    return verify();
  } catch (e) {
    if (e instanceof OpenSSL.PKey.PKeyError) return "PKeyError";
    throw e;
  }
};

for (const native of [true, false]) {
  describe(`signature checks ${native ? "by the host" : "in JS"}`, () => {
    beforeAll(() => {
      if (native) return;
      const { verify: _verify, ...rest } = getCrypto();
      registerCryptoAdapter("no-verify", rest as CryptoAdapter);
      cryptoAdapterConfig.adapter = "no-verify";
    });
    afterAll(() => {
      cryptoAdapterConfig.adapter = null;
    });

    it.each(Object.entries(mri.ec))("answers what MRI does for ECDSA over %s", (_curve, c) => {
      const key = new OpenSSL.PKey.EC(bin(c.private_der));
      const answers = Object.fromEntries(
        Object.entries(c.signatures).map(([name, { signature }]) => [
          name,
          answer(() => key.verify(c.digest, bin(signature), mri.data)),
        ]),
      );
      expect(answers).toEqual(
        Object.fromEntries(Object.entries(c.signatures).map(([name, s]) => [name, s.verify])),
      );
    });

    it("answers what MRI does for RSA PKCS #1 v1.5", () => {
      const key = new OpenSSL.PKey.RSA(bin(mri.rsa.private_der)).publicKey;
      for (const [name, { signature, verify }] of Object.entries(mri.rsa.pkcs1)) {
        expect([name, answer(() => key.verify("SHA256", bin(signature), mri.data))]).toEqual([
          name,
          verify,
        ]);
      }
    });

    it("answers what MRI does for RSA-PSS", () => {
      const key = new OpenSSL.PKey.RSA(bin(mri.rsa.private_der)).publicKey;
      for (const [name, s] of Object.entries(mri.rsa.pss)) {
        const [auto, digest] = (["auto", "digest"] as const).map((saltLength) =>
          answer(() =>
            key.verifyPss("SHA256", bin(s.signature), mri.data, { saltLength, mgf1Hash: "SHA256" }),
          ),
        );
        expect([name, auto, digest]).toEqual([name, s.auto, s.digest]);
      }
    });
  });
}

describe("OpenSSL::PKey::PKey", () => {
  it.each(Object.entries(mri.raw))("reads and signs with an %s key as MRI does", (oid, k) => {
    for (const source of [bin(k.private_der), k.private_pem]) {
      const key = OpenSSL.PKey.read(source);
      expect(key).toBeInstanceOf(OpenSSL.PKey.PKey);
      expect(key.oid).toBe(oid);
      expect(key.publicToDer()).toEqual(bin(k.public_der));
      expect(key.privateToDer()).toEqual(bin(k.private_der));
      expect(key.privateToPem()).toBe(k.private_pem);
      expect(key.sign(null, mri.data)).toEqual(bin(k.signatures.good.signature));
    }
    for (const source of [bin(k.public_der), k.public_pem]) {
      const key = OpenSSL.PKey.read(source);
      expect(key.oid).toBe(oid);
      expect(key.publicToPem()).toBe(k.public_pem);
      expect(() => key.privateToDer()).toThrow(OpenSSL.PKey.PKeyError);
      expect(() => key.sign(null, mri.data)).toThrow(OpenSSL.PKey.PKeyError);
      for (const { signature, verify } of Object.values(k.signatures)) {
        expect(key.verify(null, bin(signature), mri.data)).toBe(verify);
      }
    }
  });

  it("generates the types that take no parameters", () => {
    for (const name of ["ED25519", "ED448", "X25519", "X448"]) {
      const key = OpenSSL.PKey.generateKey(name);
      expect(key.oid).toBe(name);
      expect(OpenSSL.PKey.read(key.publicToDer()).oid).toBe(name);
      expect(OpenSSL.PKey.read(key.privateToDer()).publicToDer()).toEqual(key.publicToDer());
    }
    expect(() => OpenSSL.PKey.generateKey("NOPE")).toThrow(OpenSSL.PKey.PKeyError);
  });

  it("raises PKeyError for a digest with EdDSA and for signing with a key that cannot", () => {
    const key = OpenSSL.PKey.generateKey("ED25519");
    expect(() => key.sign("SHA256", mri.data)).toThrow(OpenSSL.PKey.PKeyError);
    expect(() => key.verify("SHA256", new Uint8Array(64), mri.data)).toThrow(
      OpenSSL.PKey.PKeyError,
    );
    const x = OpenSSL.PKey.generateKey("X25519");
    expect(() => x.sign(null, mri.data)).toThrow(OpenSSL.PKey.PKeyError);
    expect(() => x.verify(null, new Uint8Array(64), mri.data)).toThrow(OpenSSL.PKey.PKeyError);
  });

  it("raises PKeyError reading a key of an unsupported type or length", () => {
    const { ASN1 } = OpenSSL;
    const spki = (oid: string, length: number) =>
      new ASN1.Sequence([
        new ASN1.Sequence([new ASN1.ObjectId(oid)]),
        new ASN1.BitString(new Uint8Array(length)),
      ]).toDer();
    expect(() => OpenSSL.PKey.read(spki("1.2.840.10040.4.1", 32))).toThrow(
      new OpenSSL.PKey.PKeyError("Could not parse PKey"),
    );
    expect(() => OpenSSL.PKey.read(spki("ED25519", 31))).toThrow(OpenSSL.PKey.PKeyError);
  });

  it("is the parent of RSA and EC, and cannot be instantiated itself", () => {
    const ec = OpenSSL.PKey.EC.generate("prime256v1");
    const rsa = new OpenSSL.PKey.RSA(bin(mri.rsa.private_der));
    expect(ec).toBeInstanceOf(OpenSSL.PKey.PKey);
    expect(rsa).toBeInstanceOf(OpenSSL.PKey.PKey);
    expect([ec.oid, rsa.oid]).toEqual(["id-ecPublicKey", "rsaEncryption"]);
    expect(() => new OpenSSL.PKey.PKey()).toThrow(
      new TypeError("OpenSSL::PKey::PKey can't be instantiated directly"),
    );
  });

  it("writes PKCS #8 for RSA and EC as MRI does, and raises for a public key", () => {
    const rsa = new OpenSSL.PKey.RSA(bin(mri.rsa.private_der));
    expect(rsa.privateToDer()).toEqual(bin(mri.rsa.private_pkcs8));
    expect(() => rsa.publicKey.privateToDer()).toThrow(OpenSSL.PKey.PKeyError);
    for (const c of Object.values(mri.ec)) {
      const ec = new OpenSSL.PKey.EC(bin(c.private_der));
      expect(ec.privateToDer()).toEqual(bin(c.private_pkcs8));
      const pub = new OpenSSL.PKey.EC(bin(c.public_der));
      expect(() => pub.privateToDer()).toThrow(OpenSSL.PKey.PKeyError);
      expect(() => pub.sign(c.digest, mri.data)).toThrow(OpenSSL.PKey.ECError);
    }
  });

  it("lists an RSA key's params under OpenSSL's names", () => {
    const key = new OpenSSL.PKey.RSA(bin(mri.rsa.private_der));
    expect(Object.keys(key.params)).toEqual(["n", "e", "d", "p", "q", "dmp1", "dmq1", "iqmp"]);
    expect(key.params.n!.toI()).toBe(key.n.toI());
    expect(key.publicKey.params.d).toBeNull();
  });
});

describe("OpenSSL::PKey::EC#check_key", () => {
  it("answers true for a good key, public or private", () => {
    const key = OpenSSL.PKey.EC.generate("prime256v1");
    expect(key.checkKey()).toBe(true);
    expect(new OpenSSL.PKey.EC(key.publicToDer()).checkKey()).toBe(true);
  });

  it("raises ECError for a point off the curve, no point, or another key's point", () => {
    const { EC, ECError } = OpenSSL.PKey;
    const key = EC.generate("prime256v1");
    const off = Object.assign(Object.create(EC.Point.prototype) as object, {
      group: key.group,
      _point: { x: 1n, y: 1n },
    }) as InstanceType<typeof EC.Point>;
    const bad = new EC("prime256v1");
    expect(() => bad.checkKey()).toThrow(ECError);
    bad.publicKey = off;
    expect(() => bad.checkKey()).toThrow(ECError);
    const mixed = new EC(key);
    mixed.publicKey = EC.generate("prime256v1").publicKey;
    expect(() => mixed.checkKey()).toThrow(ECError);
  });
});

describe("OpenSSL.secure_compare", () => {
  it("compares values of any length", () => {
    expect(OpenSSL.secureCompare("abc", "abc")).toBe(true);
    expect(OpenSSL.secureCompare("abc", new TextEncoder().encode("abc"))).toBe(true);
    expect(OpenSSL.secureCompare("abc", "abcd")).toBe(false);
    expect(OpenSSL.secureCompare("", "a")).toBe(false);
  });
});
