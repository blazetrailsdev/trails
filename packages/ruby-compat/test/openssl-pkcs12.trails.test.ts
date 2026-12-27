import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { getCrypto } from "../lib/crypto-adapter.js";
import { rbObjDup } from "../lib/include.js";
import { OpenSSL } from "../lib/openssl.js";
import { TypeError } from "../lib/type-error.js";

const { PKCS12 } = OpenSSL;
const { PKCS12Error } = PKCS12;

const files = JSON.parse(
  readFileSync(join(import.meta.dirname, "fixtures", "openssl-pkcs12", "files.json"), "utf8"),
) as Record<string, string>;
const file = (name: string): Uint8Array => Uint8Array.from(Buffer.from(files[name], "base64"));
const key = new OpenSSL.PKey.RSA(files.key);
const cert = new OpenSSL.X509.Certificate(files.certificate);
const ecKey = new OpenSSL.PKey.EC(files.ecKey);
const ecCert = new OpenSSL.X509.Certificate(files.ecCertificate);

const expectPair = (p12: InstanceType<typeof PKCS12>, k: typeof key | typeof ecKey, c = cert) => {
  expect(p12.key!.toDer()).toEqual(k.toDer());
  expect(p12.certificate!.toDer()).toEqual(c.toDer());
  expect(p12.caCerts).toBeNull();
};

describe("OpenSSL::PKCS12", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "pkcs12-"));
  });
  afterAll(() => rmSync(dir, { recursive: true }));

  function opensslReads(der: Uint8Array, pass: string): string {
    const path = join(dir, "file.p12");
    writeFileSync(path, der);
    return execFileSync(
      "openssl",
      ["pkcs12", "-in", path, "-passin", `pass:${pass}`, "-nodes", "-info"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
  }

  it.each([
    ["with the default settings", "default", "pw"],
    ["with 3DES and a SHA-1 MAC", "des3", "pw"],
    ["with a SHA-512 MAC", "sha512", "pw"],
    ["with a password outside ASCII", "unicode", "pä😀"],
    ["with nothing encrypted", "plain", "pw"],
    ["without a MAC", "noMac", "pw"],
    ["in BER with indefinite lengths", "ber", "pw"],
    ["by Ruby", "rubyCreate", "pw"],
  ])("reads a file made %s", (_name, name, pass) => {
    expectPair(new PKCS12(file(name), pass), key);
  });

  it("reads and writes an EC key on another curve than P-256", () => {
    expectPair(new PKCS12(file("ec"), "pw"), ecKey, ecCert);
    const der = PKCS12.create("pw", "ec", ecKey, ecCert).toDer();
    expectPair(new PKCS12(der, "pw"), ecKey, ecCert);
    expect(opensslReads(der, "pw")).toContain("BEGIN PRIVATE KEY");
  });

  it.each(["noPassword", "noPasswordDes3"])("opens %s with no password or an empty one", (name) => {
    for (const pass of [null, ""]) expectPair(new PKCS12(file(name), pass), key);
    expect(() => new PKCS12(file(name), "pw")).toThrow("PKCS12_parse: mac verify failure");
  });

  it.each([null, ""])("writes a file for %j that both open", (pass) => {
    for (const pbe of [null, "PBE-SHA1-3DES"]) {
      const der = PKCS12.create(pass, "n", key, cert, null, pbe, pbe).toDer();
      for (const other of [null, ""]) expectPair(new PKCS12(der, other), key);
    }
  });

  it.each([
    null,
    "AES-128-CBC",
    "aes-192-cbc",
    "DES-EDE3-CBC",
    "PBE-SHA1-3DES",
    "PBE-SHA1-2DES",
    "1.2.840.113549.1.12.1.3",
  ])("openssl reads what create writes with %s", (pbe) => {
    const der = PKCS12.create("pä", "né", key, cert, [cert], pbe, pbe, 100, 200, 0x10).toDer();
    const out = opensslReads(der, "pä");
    const blocks = (label: string) =>
      out.match(new RegExp(`-----BEGIN ${label}-----[^]*?-----END ${label}-----`, "g"))!;
    expect(blocks("CERTIFICATE").map((pem) => new OpenSSL.X509.Certificate(pem).toDer())).toEqual([
      cert.toDer(),
      cert.toDer(),
    ]);
    expect(new OpenSSL.PKey.RSA(blocks("PRIVATE KEY")[0]).toDer()).toEqual(key.toDer());
    expect(out).toContain("friendlyName: n");
    expect(out).toContain("X509v3 Key Usage: 10");
  });

  it("raises for a wrong password before it decrypts anything", () => {
    const createDecipheriv = vi.spyOn(getCrypto(), "createDecipheriv");
    for (const pass of ["wrong", "", null]) {
      expect(() => new PKCS12(file("default"), pass)).toThrow(
        new PKCS12Error("PKCS12_parse: mac verify failure"),
      );
    }
    expect(createDecipheriv).not.toHaveBeenCalled();
    new PKCS12(file("default"), "pw");
    expect(createDecipheriv).toHaveBeenCalled();
    createDecipheriv.mockRestore();
  });

  it.each([
    ["the content", 1000, "mac verify failure"],
    ["the content type", 15, "mac verify failure"],
    ["the MAC", -40, "mac verify failure"],
    ["the MAC salt", -10, "mac verify failure"],
    ["the MAC iteration count", -1, "mac verify failure"],
    ["the outer tag", 0, "invalid null pkcs12 pointer"],
    ["the MAC structure", -67, "invalid null pkcs12 pointer"],
  ])("raises for a file with a change in %s", (_name, at, message) => {
    const changed = file("default");
    changed[at < 0 ? changed.length + at : at] ^= 1;
    expect(() => new PKCS12(changed, "pw")).toThrow(new PKCS12Error(`PKCS12_parse: ${message}`));
  });

  it("raises for a file that is not PKCS #12, and for a wrong password without a MAC", () => {
    const der = file("default");
    for (const bad of ["garbage", "", der.slice(0, -20)])
      expect(() => new PKCS12(bad, "pw")).toThrow(new PKCS12Error("PKCS12_parse: parse error"));
    for (const bad of [key.toDer(), cert.toDer()])
      expect(() => new PKCS12(bad, "pw")).toThrow("PKCS12_parse: invalid null pkcs12 pointer");
    expect(() => new PKCS12(file("noMac"), "bad")).toThrow(PKCS12Error);
    expect(() => new PKCS12(null as never)).toThrow(TypeError);
    expect(() => new PKCS12(der, "p\0w")).toThrow(ArgumentError);
  });

  it("ignores bytes after the file", () => {
    const der = file("default");
    const p12 = new PKCS12(Uint8Array.from([...der, 1, 2]), "pw");
    expect(p12.toDer()).toEqual(der);
  });

  it("raises for a cipher the runtime does not have", () => {
    expect(() => new PKCS12(file("rc2"), "pw")).toThrow(
      new PKCS12Error("PKCS12_parse: unsupported"),
    );
    for (const pbe of ["PBE-SHA1-RC2-40", "PBE-SHA1-RC4-128"]) {
      expect(() => PKCS12.create("pw", "n", key, cert, null, null, pbe)).toThrow(
        new PKCS12Error("encrypt error"),
      );
    }
  });

  it("create raises for a key and certificate that do not go together", () => {
    const other = OpenSSL.PKey.RSA.generate(2048);
    expect(() => PKCS12.create("pw", "n", other, cert)).toThrow(
      new PKCS12Error("key values mismatch"),
    );
    expect(() => PKCS12.create("pw", "n", ecKey, cert)).toThrow(
      new PKCS12Error("key type mismatch"),
    );
    expect(() => PKCS12.create("pw", "n", key.publicKey, cert)).toThrow(PKCS12Error);
    expect(() => PKCS12.create("pw", "n", null as never, cert)).toThrow(TypeError);
    expect(() => PKCS12.create("pw", "n", key, null as never)).toThrow(TypeError);
    expect(() => PKCS12.create("pw", "😀", key, cert)).toThrow(PKCS12Error);
  });

  it("create raises for CA certificates that are not an Array of certificates", () => {
    const other = OpenSSL.PKey.RSA.generate(2048);
    for (const [k, ca] of [
      [key, [key]],
      [key, [cert, null]],
      [other, [key]],
    ] as const) {
      expect(() => PKCS12.create("pw", "n", k, cert, ca as never)).toThrow(
        new OpenSSL.OpenSSLError("object in array not of class ##type##"),
      );
    }
    expect(() => PKCS12.create("pw", "n", key, cert, "x" as never)).toThrow(
      new TypeError("wrong argument type String (expected Array)"),
    );
  });

  it("new without arguments is empty, and dup keeps the key and certificate", () => {
    const empty = new PKCS12();
    expect([empty.key, empty.certificate, empty.caCerts]).toEqual([null, null, null]);
    expect(() => empty.toDer()).toThrow(PKCS12Error);
    const copy = rbObjDup(new PKCS12(file("default"), "pw"));
    expectPair(copy, key);
  });
});

describe("OpenSSL::PKey::RSA.new", () => {
  it("takes a key", () => {
    expect(new OpenSSL.PKey.RSA(key).toDer()).toEqual(key.toDer());
    expect(new OpenSSL.PKey.RSA(key)).not.toBe(key);
    expect(new OpenSSL.PKey.RSA(key.publicKey).isPrivate()).toBe(false);
    expect(() => new OpenSSL.PKey.RSA(ecKey)).toThrow(OpenSSL.PKey.PKeyError);
    expect(() => new OpenSSL.PKey.RSA(null)).toThrow(TypeError);
  });
});

describe("OpenSSL::ASN1::Primitive#to_der", () => {
  it("ignores indefinite_length", () => {
    const plain = new OpenSSL.ASN1.Integer(5);
    plain.indefiniteLength = true;
    expect(Buffer.from(plain.toDer()).toString("hex")).toBe("020105");
    const explicit = new OpenSSL.ASN1.Integer(5, 0, "EXPLICIT");
    explicit.indefiniteLength = true;
    expect(Buffer.from(explicit.toDer()).toString("hex")).toBe("a003020105");
  });
});
