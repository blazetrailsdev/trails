import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { beforeEach, describe, expect, it } from "vitest";
import { Apple } from "../../lib/attestation-statement/apple.js";
import type { FakeCredential } from "../../lib/fake-authenticator/authenticator-data.js";
import { FakeAuthenticator } from "../../lib/fake-authenticator.js";
import { AuthenticatorData } from "../../lib/index.js";
import {
  bytes,
  createEcKey,
  createRootCertificate,
  issueCertificate,
  type EC,
} from "../spec-helper.js";

const clientDataHash = OpenSSL.Digest.digest("SHA256", "{}");

const authenticatorDataFor = (
  publicKey: FakeCredential["publicKey"],
  options: { aaguid?: Uint8Array } = {},
) =>
  AuthenticatorData.deserialize(
    new FakeAuthenticator.AuthenticatorData({
      rpIdHash: OpenSSL.Digest.digest("SHA256", "RP"),
      credential: { id: bytes("0".repeat(16)), publicKey },
      ...options,
    }).serialize(),
  );

describe("Apple attestation", () => {
  describe("#valid?", () => {
    const rootKey = createEcKey();
    const rootCertificate = createRootCertificate(rootKey);

    const isValid = ({
      nonce,
      certificateKey,
    }: { nonce?: Uint8Array; certificateKey?: EC } = {}) => {
      const credentialKey = createEcKey();
      const authenticatorData = authenticatorDataFor(credentialKey.publicKey!);
      nonce ??= OpenSSL.Digest.digest("SHA256", concat(authenticatorData.data(), clientDataHash));
      const { ASN1 } = OpenSSL;
      const credCertExtension = new OpenSSL.X509.Extension(
        "1.2.840.113635.100.8.2",
        new ASN1.Sequence([new ASN1.Sequence([new ASN1.OctetString(nonce)])]).toDer(),
      );
      const credCert = issueCertificate(rootCertificate, rootKey, certificateKey ?? credentialKey, {
        extensions: [credCertExtension],
      });
      return new Apple({ x5c: [credCert.toDer()] }).isValid(authenticatorData, clientDataHash);
    };

    beforeEach(() => {
      const apple = Apple as { ROOT_CERTIFICATE: typeof Apple.ROOT_CERTIFICATE };
      const originalAppleCertificate = apple.ROOT_CERTIFICATE;
      apple.ROOT_CERTIFICATE = rootCertificate;
      return () => {
        apple.ROOT_CERTIFICATE = originalAppleCertificate;
      };
    });

    it("works if everything's fine", () => {
      expect(isValid()).toBeTruthy();
    });

    describe("when nonce is invalid", () => {
      it("fails", () => {
        expect(isValid({ nonce: OpenSSL.Digest.digest("SHA256", "Invalid") })).toBeFalsy();
      });
    });

    describe("when the credential public key is invalid", () => {
      it("fails", () => {
        expect(isValid({ certificateKey: createEcKey() })).toBeFalsy();
      });
    });
  });
});
