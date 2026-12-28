import { Base64 } from "@blazetrails/ruby-compat/base64";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { VapidKey } from "../../lib/vapid-key.js";
import { vapidPrivateKey, vapidPublicKey } from "../support/spec-helper.js";

describe("WebPush::VapidKey", () => {
  it("generates an elliptic curve", () => {
    const key = new VapidKey();
    expect(key.curve).toBeInstanceOf(OpenSSL.PKey.EC);
    expect(key.curveName()).toBe("prime256v1");
  });

  it("returns an encoded public key", () => {
    const key = new VapidKey();

    expect(Base64.urlsafeDecode64(key.publicKey).length).toBe(65);
  });

  it("returns an encoded private key", () => {
    let key = new VapidKey();
    for (let i = 0; i < 10 && key.curve.privateKey!.numBytes() < 32; i++) key = new VapidKey();

    expect(Base64.urlsafeDecode64(key.privateKey).length).toBe(32);
  });

  it("pretty prints encoded keys", () => {
    const key = new VapidKey();
    const printed = key.inspect();

    expect(printed).toMatch(new RegExp(`public_key=${key.publicKey}`));
    expect(printed).toMatch(new RegExp(`private_key=${key.privateKey}`));
  });

  it("returns hash of public and private keys", () => {
    const key = new VapidKey();
    const hash = key.toH();

    expect(hash.publicKey).toBe(key.publicKey);
    expect(hash.privateKey).toBe(key.privateKey);
  });

  it("returns pem of public and private keys", () => {
    const key = new VapidKey();
    const pem = key.toPem();

    expect(pem).toContain("-----BEGIN EC PRIVATE KEY-----");
    expect(pem).toContain("-----BEGIN PUBLIC KEY-----");
  });

  it("returns the correct public and private keys in pem format", () => {
    const publicKeyBase64 =
      "BMA-wciFTkEq2waVGB2hg8cSyiRiMcsIvIYQb3LkLOmBheh3YC6NB2GtE9t6YgaXt428rp7bC9JjuPtAY9AQaR8=";
    const privateKeyBase64 = "4MwLvN1Cpxe43AV9fa4BiS-SPp51gWlhv9c6bb_XSJ4=";
    const key = VapidKey.fromKeys(publicKeyBase64, privateKeyBase64);
    const pem = key.toPem();
    const expectedPem = `-----BEGIN EC PRIVATE KEY-----
MHcCAQEEIODMC7zdQqcXuNwFfX2uAYkvkj6edYFpYb/XOm2/10ieoAoGCCqGSM49
AwEHoUQDQgAEwD7ByIVOQSrbBpUYHaGDxxLKJGIxywi8hhBvcuQs6YGF6HdgLo0H
Ya0T23piBpe3jbyuntsL0mO4+0Bj0BBpHw==
-----END EC PRIVATE KEY-----
-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEwD7ByIVOQSrbBpUYHaGDxxLKJGIx
ywi8hhBvcuQs6YGF6HdgLo0HYa0T23piBpe3jbyuntsL0mO4+0Bj0BBpHw==
-----END PUBLIC KEY-----
`;
    expect(pem).toBe(expectedPem);
  });

  it("can return the private key in pem format", () => {
    const pem = new VapidKey().privateKeyToPem();
    expect(pem).toContain("-----BEGIN EC PRIVATE KEY-----");
  });

  it("can return the public key in pem format", () => {
    const pem = new VapidKey().publicKeyToPem();
    expect(pem).toContain("-----BEGIN PUBLIC KEY-----");
  });

  it("imports pem of public and private keys", () => {
    const pem = new VapidKey().toPem();
    const key = VapidKey.fromPem(pem);

    expect(key.toPem()).toBe(pem);
  });

  describe("self.from_keys", () => {
    it("returns an encoded public key", () => {
      const key = VapidKey.fromKeys(vapidPublicKey(), vapidPrivateKey());

      expect(key.publicKey).toBe(vapidPublicKey());
    });

    it("returns an encoded private key", () => {
      const key = VapidKey.fromKeys(vapidPublicKey(), vapidPrivateKey());

      expect(key.privateKey).toBe(vapidPrivateKey());
    });
  });
});
