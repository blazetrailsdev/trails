import { describe, expect, it } from "vitest";
import { OpenSSL } from "../../lib/openssl.js";

const P256_PEM = `-----BEGIN EC PRIVATE KEY-----
MHcCAQEEIID49FDqcf1O1eO8saTgG70UbXQw9Fqwseliit2aWhH1oAoGCCqGSM49
AwEHoUQDQgAEFglk2c+oVUIKQ64eZG9bhLNPWB7lSZ/ArK41eGy5wAzU/0G51Xtt
CeBUl+MahZtn9fO1JKdF4qJmS39dXnpENg==
-----END EC PRIVATE KEY-----
`;

const { EC } = OpenSSL.PKey;
const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
const hex = (s: string): Uint8Array => Uint8Array.from(s.match(/../g)!.map((h) => parseInt(h, 16)));

function assertSameEc(expected: InstanceType<typeof EC>, key: InstanceType<typeof EC>): void {
  expect(key.group.equals(expected.group)).toBe(true);
  expect(key.publicKey!.equals(expected.publicKey)).toBe(true);
  expect(key.privateKey!.equals(expected.privateKey)).toBe(true);
}

describe("OpenSSL::TestEC", () => {
  it("sign verify", () => {
    const p256 = new EC(P256_PEM);
    const data = "Sign me!";
    const signature = p256.sign("SHA256", data);
    expect(p256.verify("SHA256", signature, data)).toBe(true);

    const signature0 = Uint8Array.from(
      atob(
        "MEQCIEOTY/hD7eI8a0qlzxkIt8LLZ8uwiaSfVbjX2dPAvN11AiAQdCYx56FqQdBp1B4sxJoA8jvODMMklMyBKVmudboA6A==",
      ),
      (c) => c.charCodeAt(0),
    );
    expect(p256.verify("SHA256", signature0, data)).toBe(true);
    const signature1 = signature0.slice();
    signature1[signature1.length - 1] += 1;
    expect(p256.verify("SHA256", signature1, data)).toBe(false);
  });

  it("sign verify raw", () => {
    const key = new EC(P256_PEM);
    const data1 = bytes("foo");
    const data2 = bytes("bar");

    const malformedSig = bytes("*".repeat(30));

    const sig = key.dsaSignAsn1(data1);
    expect(key.dsaVerifyAsn1(data1, sig)).toBe(true);
    expect(key.dsaVerifyAsn1(data2, sig)).toBe(false);
    expect(() => key.dsaVerifyAsn1(data1, malformedSig)).toThrow(OpenSSL.PKey.ECError);
  });

  it("dsa sign asn1 FIPS186 3", () => {
    const key = EC.generate("prime256v1");
    const size = key.group.order.numBits() / 8 + 1;
    const dgst = Uint8Array.from({ length: size }, (_, i) => i + 1);
    const sig = key.dsaSignAsn1(dgst);
    expect(key.dsaVerifyAsn1(Uint8Array.from([...dgst, ...bytes("garbage")]), sig)).toBe(true);
  });

  it("dh compute key", () => {
    const keyA = EC.generate("prime256v1");
    const keyB = EC.generate(keyA.group);

    const pubA = keyA.publicKey!;
    const pubB = keyB.publicKey!;
    const a = keyA.dhComputeKey(pubB);
    const b = keyB.dhComputeKey(pubA);
    expect(a).toEqual(b);
  });

  it("ECPrivateKey", () => {
    const p256 = new EC(P256_PEM);
    const asn1 = new OpenSSL.ASN1.Sequence([
      new OpenSSL.ASN1.Integer(1),
      new OpenSSL.ASN1.OctetString(p256.privateKey!.toS(2)),
      new OpenSSL.ASN1.ObjectId("prime256v1", 0, "EXPLICIT"),
      new OpenSSL.ASN1.BitString(p256.publicKey!.toOctetString("uncompressed"), 1, "EXPLICIT"),
    ]);
    let key = new EC(asn1.toDer());
    expect(key.isPrivate()).toBe(true);
    assertSameEc(p256, key);

    key = new EC(P256_PEM);
    assertSameEc(p256, key);

    expect(p256.toDer()).toEqual(asn1.toDer());
    expect(p256.toPem()).toBe(P256_PEM);
  });

  it("ec group", () => {
    const group1 = new EC.Group("prime256v1");
    const key1 = new EC(group1);
    expect(key1.group.equals(group1)).toBe(true);

    const group2 = new EC.Group(group1);
    expect(group2.toDer()).toEqual(group1.toDer());
    expect(group2.equals(group1)).toBe(true);

    const der = group1.toDer();
    const group4 = new EC.Group(der);
    expect(group4.equals(group1)).toBe(true);
    expect(group4.curveName).toBe(group1.curveName);
    expect(group4.order.equals(group1.order)).toBe(true);
    expect(group4.degree).toBe(group1.degree);
  });

  it("ec point", () => {
    const group = new EC.Group("prime256v1");
    const key = EC.generate(group);
    const point = key.publicKey!;

    const point2 = new EC.Point(group, point.toBn());
    expect(point2.equals(point)).toBe(true);
    expect(point2.toBn().equals(point.toBn())).toBe(true);
    expect(point2.toOctetString("uncompressed")).toEqual(point.toOctetString("uncompressed"));

    const point3 = new EC.Point(group, point.toOctetString("uncompressed"));
    expect(point3.equals(point)).toBe(true);
    expect(point3.toBn().equals(point.toBn())).toBe(true);
    expect(point3.toOctetString("uncompressed")).toEqual(point.toOctetString("uncompressed"));
  });

  it("derive key", () => {
    const qCAVSx = "700c48f77f56584c5cc632ca65640db91b6bacce3a4df6b42ce7cc838833d287";
    const qCAVSy = "db71e509e3fd9b060ddb20ba5c51dcc5948d46fbf640dfe0441782cab85fa4ac";
    const dIUT = "7d7dc5f71eb29ddaf80d6214632eeae03d9058af1fb6d22ed80badb62bc1a534";
    const zIUT = "46fc62106420ff012e54a434fbdd2d25ccc5852060561e68040dd7778997bd7b";
    const a = new EC("prime256v1");
    a.privateKey = new OpenSSL.BN(dIUT, 16);
    const b = new EC("prime256v1");
    const uncompressed = new OpenSSL.BN("04" + qCAVSx + qCAVSy, 16);
    b.publicKey = new EC.Point(b.group, uncompressed);

    expect(a.dhComputeKey(b.publicKey)).toEqual(hex(zIUT));
  });
});
