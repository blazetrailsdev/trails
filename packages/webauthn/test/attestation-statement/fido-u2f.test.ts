import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { describe, expect, it } from "vitest";
import { FidoU2f } from "../../lib/attestation-statement/fido-u2f.js";
import type { FakeCredential } from "../../lib/fake-authenticator/authenticator-data.js";
import { FakeAuthenticator } from "../../lib/fake-authenticator.js";
import { AuthenticatorData, configuration } from "../../lib/index.js";
import {
  bytes,
  createEcKey,
  createRootCertificate,
  createRsaKey,
  finderFor,
  issueCertificate,
  type Certificate,
  type EC,
  type RSA,
  type RootCertificateFinder,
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

describe("FidoU2f attestation", () => {
  describe("#valid?", () => {
    const isValid = ({
      credentialPublicKey = createEcKey().publicKey!,
      attestationKey = createEcKey(),
      signingKey = attestationKey,
      toBeSigned,
      signature,
      certificates = (certificate) => [certificate.toDer()],
      finder = (rootCertificate) => finderFor(rootCertificate),
      aaguid = AuthenticatorData.AttestedCredentialData.ZEROED_AAGUID,
    }: {
      credentialPublicKey?: NonNullable<EC["publicKey"]>;
      attestationKey?: EC | RSA;
      signingKey?: EC | RSA;
      toBeSigned?: string;
      signature?: Uint8Array;
      certificates?: (certificate: Certificate) => Uint8Array[];
      finder?: (
        rootCertificate: Certificate,
        attestationCertificate: Certificate,
      ) => RootCertificateFinder;
      aaguid?: Uint8Array;
    } = {}) => {
      const authenticatorData = authenticatorDataFor(credentialPublicKey, { aaguid });
      signature ??= signingKey.sign(
        "SHA256",
        toBeSigned ??
          concat(
            Uint8Array.of(0),
            authenticatorData.rpIdHash,
            clientDataHash,
            authenticatorData.credential()!.id,
            credentialPublicKey.toBn().toS(2),
          ),
      );
      const rootKey = createEcKey();
      const rootCertificate = createRootCertificate(rootKey);
      const attestationCertificate = issueCertificate(rootCertificate, rootKey, attestationKey);
      configuration().attestationRootCertificatesFinders = finder(
        rootCertificate,
        attestationCertificate,
      );
      const statement = new FidoU2f({ sig: signature, x5c: certificates(attestationCertificate) });
      return statement.isValid(authenticatorData, clientDataHash);
    };

    it("works if everything's fine", () => {
      expect(isValid()).toBeTruthy();
    });

    describe("when the attestation certificate is the only certificate in the certificate chain", () => {
      describe("and it's equal to one of the root certificates", () => {
        it("works", () => {
          expect(
            isValid({ finder: (_rootCertificate, certificate) => finderFor(certificate) }),
          ).toBeTruthy();
        });
      });
    });

    describe("when signature is invalid", () => {
      describe("because it was signed with a different signing key (self attested)", () => {
        it("fails", () => {
          expect(isValid({ signingKey: createEcKey() })).toBeFalsy();
        });
      });

      describe("because it was signed over different data", () => {
        it("fails", () => {
          expect(isValid({ toBeSigned: "other data" })).toBeFalsy();
        });
      });

      describe("because it is corrupted", () => {
        it("fails", () => {
          expect(() => isValid({ signature: bytes("corrupted signature") })).toThrow(
            OpenSSL.PKey.PKeyError,
          );
        });
      });
    });

    describe("when the attested credential public key is invalid", () => {
      describe("because the coordinates are longer than expected", () => {
        it("fails", () => {
          configuration().algorithms.push("ES384");
          const credentialPublicKey = OpenSSL.PKey.EC.generate("secp384r1").publicKey!;

          expect(isValid({ credentialPublicKey })).toBeFalsy();
        });
      });
    });

    describe("when the attestation certificate is invalid", () => {
      describe("because there are too many", () => {
        it("fails", () => {
          expect(
            isValid({ certificates: (certificate) => [certificate.toDer(), certificate.toDer()] }),
          ).toBeFalsy();
        });
      });

      describe("because it is not of the correct type", () => {
        it("fails", () => {
          expect(isValid({ attestationKey: createRsaKey() })).toBeFalsy();
        });
      });

      describe("because it is not of the correct curve", () => {
        it("fails", () => {
          expect(isValid({ attestationKey: OpenSSL.PKey.EC.generate("secp384r1") })).toBeFalsy();
        });
      });
    });

    describe("when the AAGUID is invalid", () => {
      it("fails", () => {
        expect(isValid({ aaguid: SecureRandom.randomBytes(16) })).toBeFalsy();
      });
    });

    describe("when the certificate chain is invalid", () => {
      describe("when finder doesn't have correct certificate", () => {
        it("returns false", () => {
          expect(isValid({ finder: () => finderFor(null, { returnEmpty: true }) })).toBeFalsy();
        });
      });
    });
  });
});
