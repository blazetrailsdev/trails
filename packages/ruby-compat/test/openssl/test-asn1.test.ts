import { describe, expect, it } from "vitest";
import { OpenSSL } from "../../lib/openssl.js";

const B = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
const { ASN1 } = OpenSSL;

function encodeDecodeTest(der: Uint8Array, obj: InstanceType<typeof ASN1.Primitive>): void {
  expect(obj.toDer()).toEqual(der);
  expect(ASN1.decode(der).toDer()).toEqual(der);
}

describe("OpenSSL::TestASN1", () => {
  it("integer", () => {
    encodeDecodeTest(B("020100"), new ASN1.Integer(0));
    encodeDecodeTest(B("020101"), new ASN1.Integer(1));
    encodeDecodeTest(B("0201FF"), new ASN1.Integer(-1));
    encodeDecodeTest(B("02020080"), new ASN1.Integer(128));
    encodeDecodeTest(B("0201FF"), new ASN1.Integer(new OpenSSL.BN(-1)));
    encodeDecodeTest(B("020180"), new ASN1.Integer(-128));
    encodeDecodeTest(B("0202FF7F"), new ASN1.Integer(-129));
  });

  it("enumerated", () => {
    encodeDecodeTest(B("0A0100"), new ASN1.Enumerated(0));
    encodeDecodeTest(B("0A0148"), new ASN1.Enumerated(72));
    encodeDecodeTest(B("0A020080"), new ASN1.Enumerated(128));
    encodeDecodeTest(B("0A09010000000000000000"), new ASN1.Enumerated(2n ** 64n));
  });

  it("octet string", () => {
    encodeDecodeTest(B("0400"), new ASN1.OctetString(B("")));
    encodeDecodeTest(B("040161"), new ASN1.OctetString(B("61")));
  });

  it("object identifier", () => {
    encodeDecodeTest(B("06032A0304"), new ASN1.ObjectId("1.2.3.4"));
    encodeDecodeTest(B("06082A8648CE3D030107"), new ASN1.ObjectId("prime256v1"));
    expect(new ASN1.ObjectId("prime256v1").oid()).toBe("1.2.840.10045.3.1.7");
  });

  it("bit string", () => {
    encodeDecodeTest(B("030100"), new ASN1.BitString(B("")));
    encodeDecodeTest(B("03020001"), new ASN1.BitString(B("01")));
  });

  it("sequence", () => {
    encodeDecodeTest(B("3000"), new ASN1.Sequence([]));
    encodeDecodeTest(
      B("30050201010400"),
      new ASN1.Sequence([new ASN1.Integer(1), new ASN1.OctetString(B(""))]),
    );
  });

  it("set", () => {
    encodeDecodeTest(B("3100"), new ASN1.Set([]));
    encodeDecodeTest(
      B("310705003000040100"),
      new ASN1.Set([new ASN1.Null(null), new ASN1.Sequence([]), new ASN1.OctetString(B("00"))]),
    );
    const expected = new ASN1.Set([new ASN1.OctetString(B("00"))]);
    expected.indefiniteLength = true;
    encodeDecodeTest(B("31800401000000"), expected);
  });

  it("recursive octet string parse", () => {
    const raw = B("24802480040101000024800401020000040103" + "0000");
    const asn1 = ASN1.decode(raw);
    expect(asn1).toBeInstanceOf(ASN1.Constructive);
    expect([asn1.tag, asn1.tagClass, asn1.indefiniteLength]).toEqual([4, "UNIVERSAL", true]);
    const value = asn1.value as InstanceType<typeof ASN1.ASN1Data>[];
    expect(value).toHaveLength(3);
    for (const nested of value.slice(0, 2)) {
      expect(nested).toBeInstanceOf(ASN1.Constructive);
      expect([nested.tag, nested.tagClass, nested.indefiniteLength]).toEqual([
        4,
        "UNIVERSAL",
        true,
      ]);
      expect(nested.value).toHaveLength(1);
      expect((nested.value as InstanceType<typeof ASN1.ASN1Data>[])[0]).toBeInstanceOf(
        ASN1.OctetString,
      );
    }
    expect(value[2]).toBeInstanceOf(ASN1.OctetString);
    expect(value[2].indefiniteLength).toBe(false);
    expect(asn1.toDer()).toEqual(raw);
  });

  it("decode constructed overread", () => {
    expect(() => ASN1.decode(B("3106310230020500"))).toThrow(ASN1.ASN1Error);
    expect(() => ASN1.decode(B("318030030000"))).toThrow(ASN1.ASN1Error);
    expect(() => ASN1.decode(B("0480"))).toThrow(ASN1.ASN1Error);
  });

  it("decode constructed", () => {
    const der = B("A003020101");
    const decoded = ASN1.decode(der);
    expect(decoded.tagClass).toBe("CONTEXT_SPECIFIC");
    expect(decoded.tag).toBe(0);
    expect(decoded.toDer()).toEqual(der);
    expect(new ASN1.Integer(1, 0, "EXPLICIT").toDer()).toEqual(der);
  });
});
