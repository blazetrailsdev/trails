import { URI } from "@blazetrails/ruby-compat/uri";
import { describe, expect, it } from "vitest";
import { COSE, Encoders } from "../lib/index.js";
import { U2fMigrator } from "../lib/u2f-migrator.js";
import "./spec-helper.js";
import { seeds } from "./support/seeds.js";

describe("WebAuthn::U2fMigrator", () => {
  const { storedCredential } = seeds.u2fMigration;
  const appId = URI.parse("https://example.org");
  const u2fMigrator = () =>
    new U2fMigrator({
      appId,
      certificate: storedCredential["certificate"],
      keyHandle: storedCredential["keyHandle"],
      publicKey: storedCredential["publicKey"],
      counter: 41,
    });

  it("returns the credential ID", () => {
    expect(Encoders.Base64Encoder.encode(u2fMigrator().credential().id)).toBe(
      "pLpuLSz+xDZI19JcXtVlm8GPK3gVOFJ+vUkt4DJWvfQ=",
    );
  });

  it("returns the credential public key in COSE format", () => {
    const publicKey = COSE.Key.EC2.deserialize(u2fMigrator().credential().publicKey);

    expect(publicKey.alg).toBe(-7);
    expect(publicKey.crv).toBe(1);
    expect(publicKey.x).toEqual(
      Encoders.Base64Encoder.decode("sNYt5rMPhvC6x6kBaVE5HC4xhJ4uZGYcvSsTzX1VCK0="),
    );
    expect(publicKey.y).toEqual(
      Encoders.Base64Encoder.decode("UDsL2io1eppLNEdaKOZbZgtImKnj6bvwgg1DSUKX7dA="),
    );
  });

  it("returns the signature counter", () => {
    expect(u2fMigrator().authenticatorData().signCount).toBe(41);
  });

  it("returns the 'Basic or AttCA' attestation type", () => {
    expect(u2fMigrator().attestationType()).toBe("Basic_or_AttCA");
  });

  it("returns the attestation certificate", () => {
    const certificate = u2fMigrator().attestationTrustPath()[0];

    expect(certificate.subject.toString()).toBe(
      "/CN=WebAuthn test vectors/O=W3C/OU=Authenticator Attestation/C=AA",
    );
    expect(certificate.issuer.toString()).toBe(
      "/CN=WebAuthn test vectors/O=W3C/OU=Authenticator Attestation CA/C=AA",
    );
  });
});
