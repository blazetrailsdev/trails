import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { OpenSSL } from "../lib/openssl.js";
import { TypeError } from "../lib/type-error.js";

type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;

const dir = join(import.meta.dirname, "fixtures", "openssl-rsa");
const fixture = (name: string): string => readFileSync(join(dir, name), "utf8");
const signatures = JSON.parse(fixture("signatures.json")) as Record<string, string>;
const sig = (name: string): Uint8Array => Uint8Array.from(Buffer.from(signatures[name], "base64"));
const data = "test data";

describe("OpenSSL::PKey::RSA", () => {
  const key = OpenSSL.PKey.read<RSA>(fixture("rsa-2048-private.pem"));

  it("reads PKCS#1, PKCS#8, SPKI and RSA PUBLIC KEY PEM to the same modulus", () => {
    for (const name of ["rsa-2048-pkcs8.pem", "rsa-2048-spki.pem", "rsa-2048-pkcs1-public.pem"]) {
      const other = new OpenSSL.PKey.RSA(fixture(name));
      expect(other.n.toI()).toBe(key.n.toI());
      expect(other.e.toI()).toBe(65537n);
    }
    expect(key.isPrivate()).toBe(true);
    expect(new OpenSSL.PKey.RSA(fixture("rsa-2048-spki.pem")).isPrivate()).toBe(false);
    expect(new OpenSSL.PKey.RSA(key.toDer()).isPrivate()).toBe(true);
    expect(new OpenSSL.PKey.RSA(key.publicKey.toPem()).isPrivate()).toBe(false);
  });

  it("raises RSAError on something that is not an RSA key", () => {
    expect(() => new OpenSSL.PKey.RSA("not a key")).toThrow(OpenSSL.PKey.RSAError);
    const ec = new OpenSSL.ASN1.Sequence([
      new OpenSSL.ASN1.Integer(0),
      new OpenSSL.ASN1.Sequence([new OpenSSL.ASN1.ObjectId("id-ecPublicKey")]),
    ]).toDer();
    expect(() => new OpenSSL.PKey.RSA(ec)).toThrow(OpenSSL.PKey.RSAError);
    const noOid = new OpenSSL.ASN1.Sequence([
      new OpenSSL.ASN1.Sequence([new OpenSSL.ASN1.Integer(1)]),
      new OpenSSL.ASN1.BitString(new Uint8Array(1)),
    ]).toDer();
    expect(() => new OpenSSL.PKey.RSA(noOid)).toThrow(OpenSSL.PKey.RSAError);
  });

  it("OpenSSL::PKey.read falls through to EC", () => {
    const ec = OpenSSL.PKey.EC.generate("prime256v1");
    expect(OpenSSL.PKey.read(ec.toPem())).toBeInstanceOf(OpenSSL.PKey.EC);
    expect(() => OpenSSL.PKey.read("garbage")).toThrow(OpenSSL.PKey.PKeyError);
  });

  it("signs PKCS#1 v1.5 byte-for-byte as MRI does", () => {
    expect(key.sign(OpenSSL.Digest.new("SHA256"), data)).toEqual(sig("rs256"));
    expect(key.sign(OpenSSL.Digest.SHA256.new(), data)).toEqual(sig("rs256"));
    expect(key.publicKey.verify("sha256", sig("rs256"), data)).toBe(true);
    expect(key.publicKey.verify("sha256", sig("rs256"), "other")).toBe(false);
  });

  it("signs without the CRT parameters", () => {
    const bare = new OpenSSL.PKey.RSA(fixture("rsa-2048-private.pem"));
    Object.assign(bare, { _p: null, _q: null, _dmp1: null, _dmq1: null, _iqmp: null });
    expect(bare.sign("sha256", data)).toEqual(sig("rs256"));
  });

  it("verifies PSS signatures MRI made", () => {
    const pub = key.publicKey;
    const opts = (h: string, saltLength: number | "auto" | "digest") => ({
      saltLength,
      mgf1Hash: h,
    });
    expect(pub.verifyPss("sha384", sig("ps384"), data, opts("sha384", "digest"))).toBe(true);
    expect(pub.verifyPss("sha384", sig("ps384"), data, opts("sha384", "auto"))).toBe(true);
    expect(pub.verifyPss("sha384", sig("ps384"), data, opts("sha384", 48))).toBe(true);
    expect(pub.verifyPss("sha384", sig("ps384"), data, opts("sha384", 20))).toBe(false);
    expect(pub.verifyPss("sha256", sig("ps256_max"), data, opts("sha256", "auto"))).toBe(true);
    expect(pub.verifyPss("sha256", sig("ps256_max"), data, opts("sha256", 222))).toBe(true);
  });

  it("handles a modulus one bit past a byte boundary", () => {
    const k2049 = new OpenSSL.PKey.RSA(fixture("rsa-2049-private.pem"));
    const opts = { saltLength: "digest" as const, mgf1Hash: "sha256" };
    expect(k2049.n.numBits()).toBe(2049);
    expect(k2049.verifyPss("sha256", sig("ps256_2049"), data, opts)).toBe(true);
    const mine = k2049.signPss("sha256", data, opts);
    expect(k2049.verifyPss("sha256", mine, data, opts)).toBe(true);
  });

  it("signs PSS with :max, :digest and an Integer salt length", () => {
    for (const saltLength of ["max", "digest", 0, 32] as const) {
      const s = key.signPss("sha256", data, { saltLength, mgf1Hash: "sha256" });
      expect(key.verifyPss("sha256", s, data, { saltLength: "auto", mgf1Hash: "sha256" })).toBe(
        true,
      );
    }
  });

  it("raises TypeError for a salt length Ruby's NUM2INT rejects", () => {
    const bad = { saltLength: "auto", mgf1Hash: "sha256" } as unknown as {
      saltLength: "max";
      mgf1Hash: string;
    };
    expect(() => key.signPss("sha256", data, bad)).toThrow(TypeError);
    const badVerify = { saltLength: "max", mgf1Hash: "sha256" } as unknown as {
      saltLength: "auto";
      mgf1Hash: string;
    };
    expect(() => key.verifyPss("sha256", sig("ps384"), data, badVerify)).toThrow(TypeError);
  });

  it("refuses to sign with a public key", () => {
    expect(() => key.publicKey.sign("sha256", data)).toThrow(OpenSSL.PKey.RSAError);
    expect(() =>
      key.publicKey.signPss("sha256", data, { saltLength: "digest", mgf1Hash: "sha256" }),
    ).toThrow(OpenSSL.PKey.RSAError);
  });

  it("answers false verifying, and raises signing, a digest too big for the key", () => {
    const small = OpenSSL.PKey.RSA.generate(512);
    expect(small.verify("sha512", new Uint8Array(64), data)).toBe(false);
    expect(() => small.sign("sha512", data)).toThrow(OpenSSL.PKey.PKeyError);
  });

  it("generates with an explicit exponent", () => {
    expect(OpenSSL.PKey.RSA.generate(1024, 3).e.toI()).toBe(3n);
    expect(new OpenSSL.PKey.RSA(1024).e.toI()).toBe(65537n);
  });
});

describe("RSA component readers and setters", () => {
  it("reads the private components, nil on a public key", () => {
    const key = new OpenSSL.PKey.RSA(fixture("rsa-2048-private.pem"));
    expect(key.d).not.toBeNull();
    expect(key.iqmp).not.toBeNull();
    expect(key.publicKey.d).toBeNull();
  });

  it("raises on set_key as Ruby built against OpenSSL 3.0 does", () => {
    expect(() => new OpenSSL.PKey.RSA().setKey(null, null, null)).toThrow(
      new OpenSSL.PKey.PKeyError("rsa#set_key= is incompatible with OpenSSL 3.0"),
    );
  });
});
