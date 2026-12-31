import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { type ASN1Data, ASN1Error } from "../lib/openssl-asn1.js";
import { OpenSSL } from "../lib/openssl.js";

interface Fixture {
  conf: string;
  key: string;
  certificate: string;
  modified: string;
  subject_key_identifier: string;
  extensions: {
    oid: string;
    config: string;
    critical: boolean;
    value: string;
    value_der: string;
    to_der: string;
  }[];
  san: { value_der: string; name: [string, string, number][] };
  subject: [string, string, number][];
  high_tag: string;
}

const mri = JSON.parse(
  readFileSync(join(import.meta.dirname, "fixtures", "openssl-x509", "certificate.json"), "utf8"),
) as Fixture;
const bin = (base64: string): Uint8Array => new Uint8Array(Buffer.from(base64, "base64"));
const { ASN1, X509 } = OpenSSL;

describe("X.509 readers", () => {
  const factory = new X509.ExtensionFactory();
  beforeAll(async () => {
    factory.config = await OpenSSL.Config.parse(mri.conf);
    factory.subjectCertificate = new X509.Certificate(bin(mri.certificate));
  });

  it.each(mri.extensions)("makes and prints $oid = $config as MRI does", (ext) => {
    const made = factory.createExtension(ext.oid, ext.config, ext.critical);
    expect(made.valueDer).toEqual(bin(ext.value_der));
    expect(made.toDer()).toEqual(bin(ext.to_der));
    expect(made.value).toBe(ext.value);
  });

  it("makes a directory name from an ASN1: config string", () => {
    const san = factory.createExtension("subjectAltName", "ASN1:SEQUENCE:dir_seq", true);
    expect(san.valueDer).toEqual(bin(mri.san.value_der));
    const [directoryName] = ASN1.decode(san.valueDer).value as ASN1Data[];
    expect(new X509.Name((directoryName.value as ASN1Data[])[0]).toA()).toEqual(mri.san.name);
    expect(() => factory.createExtension("subjectAltName", "ASN1:SEQUENCE:nope")).toThrow(
      X509.ExtensionError,
    );
  });

  it("decodes an extension object to its three fields", () => {
    const ext = new X509.Extension("subjectAltName", bin(mri.san.value_der), true);
    const fields = ASN1.decode(ext).value as ASN1Data[];
    expect(fields.map((field) => field.tag)).toEqual([
      ASN1.OBJECT,
      ASN1.BOOLEAN,
      ASN1.OCTET_STRING,
    ]);
  });

  it("finds an extension and the subject key identifier", () => {
    const cert = new X509.Certificate(bin(mri.certificate));
    expect(cert.findExtension("subjectAltName")!.critical).toBe(true);
    expect(cert.findExtension("keyUsage")).toBeNull();
    expect(cert.subjectKeyIdentifier()).toEqual(bin(mri.subject_key_identifier));
    expect(new X509.Certificate().subjectKeyIdentifier()).toBeNull();
    cert.extensions = [new X509.Extension("subjectKeyIdentifier", new ASN1.OctetString("x"), true)];
    expect(() => cert.subjectKeyIdentifier()).toThrow(new ASN1Error("invalid extension"));
    cert.extensions = [new X509.Extension("subjectKeyIdentifier", new ASN1.Integer(1))];
    expect(() => cert.subjectKeyIdentifier()).toThrow(new ASN1Error("invalid extension"));
  });

  it("re-encodes a certificate changed after it was signed", () => {
    const cert = new X509.Certificate(bin(mri.certificate));
    const key = new OpenSSL.PKey.EC(bin(mri.key));
    expect(cert.toDer()).toEqual(bin(mri.certificate));
    expect(cert.verify(key)).toBe(true);
    cert.version = 1;
    cert.notBefore = new Date("2021-01-01T00:00:00.700Z");
    expect(cert.toDer()).toEqual(bin(mri.modified));
    expect(cert.verify(key)).toBe(false);
    expect(cert.equals(new X509.Certificate(bin(mri.modified)))).toBe(true);
    expect(() => new X509.Certificate().toDer()).toThrow(X509.CertificateError);
  });

  it("compares names by their canonical text", () => {
    const name = X509.Name.parse("/CN=Foo  Bar/O=x");
    expect(name.toA()).toEqual([
      ["CN", "Foo  Bar", 12],
      ["O", "x", 12],
    ]);
    expect(name.equals(X509.Name.parse("/CN=foo bar/O=X"))).toBe(true);
    expect(name.eql(X509.Name.parse("/CN=foo bar/O=y"))).toBe(false);
    expect(new X509.Name([]).eql(X509.Name.parse(""))).toBe(true);
    expect(new X509.Name([["CN", "x", ASN1.PRINTABLESTRING]]).toA()).toEqual([["CN", "x", 19]]);
    expect(new X509.Certificate(bin(mri.certificate)).subject.toA()).toEqual(mri.subject);
    expect(() => new X509.Name(new Uint8Array(1))).toThrow(X509.NameError);
  });
});

describe("ASN.1 tag numbers of 31 and more", () => {
  it("encodes and decodes them as MRI does", () => {
    const seq = new ASN1.Sequence([
      new ASN1.Integer(0, 702, "EXPLICIT"),
      new ASN1.Null(null, 600, "EXPLICIT"),
      new ASN1.Integer(1, 31, "IMPLICIT"),
      new ASN1.Set([new ASN1.Integer(2)], 1, "EXPLICIT"),
    ]);
    expect(seq.toDer()).toEqual(bin(mri.high_tag));
    const decoded = ASN1.decode(bin(mri.high_tag));
    expect((decoded.value as ASN1Data[]).map((item) => [item.tag, item.tagClass])).toEqual([
      [702, "CONTEXT_SPECIFIC"],
      [600, "CONTEXT_SPECIFIC"],
      [31, "CONTEXT_SPECIFIC"],
      [1, "CONTEXT_SPECIFIC"],
    ]);
    expect(decoded.toDer()).toEqual(bin(mri.high_tag));
    expect(() => ASN1.decode(Uint8Array.of(0x9f, 0x81))).toThrow(ASN1Error);
  });
});
