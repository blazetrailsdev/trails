import { Statement } from "@blazetrails/android-key-attestation";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { describe, expect, it, vi } from "vitest";
import { AndroidKey } from "../../lib/attestation-statement/android-key.js";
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

const { ASN1 } = OpenSSL;
type ASN1Data = InstanceType<typeof ASN1.ASN1Data>;

describe("AndroidKey attestation", () => {
  describe("#valid?", () => {
    const purposeSet = (purpose: number) =>
      new ASN1.Set([new ASN1.Integer(purpose)], 1, "EXPLICIT");
    const originInteger = (origin: number) => new ASN1.Integer(origin, 702, "EXPLICIT");
    const allApplications = () => new ASN1.Null(null, 600, "EXPLICIT");

    const isValid = ({
      algorithm = -7,
      credentialKey = createEcKey(),
      attestationKey = credentialKey,
      signingKey = attestationKey,
      toBeSigned,
      signature,
      attestationChallenge = clientDataHash,
      purpose = 2,
      origin = 0,
      teeEnforced = [],
      softwareEnforced = [],
      googleCertificates = (rootCertificate) => [rootCertificate],
      configureFinder = false,
    }: {
      algorithm?: number;
      credentialKey?: EC | RSA;
      attestationKey?: EC | RSA;
      signingKey?: EC | RSA;
      toBeSigned?: string;
      signature?: Uint8Array;
      attestationChallenge?: Uint8Array;
      purpose?: number;
      origin?: number;
      teeEnforced?: ASN1Data[];
      softwareEnforced?: ASN1Data[];
      googleCertificates?: (rootCertificate: Certificate) => Certificate[];
      configureFinder?: boolean;
    } = {}) => {
      const authenticatorData = authenticatorDataFor(credentialKey.publicKey!);
      signature ??= signingKey.sign(
        "SHA256",
        toBeSigned ?? concat(authenticatorData.data(), clientDataHash),
      );
      const attestationCertificateExtension = new ASN1.Sequence([
        new ASN1.Integer(3),
        new ASN1.Integer(0),
        new ASN1.Integer(0),
        new ASN1.Integer(0),
        new ASN1.OctetString(attestationChallenge),
        new ASN1.OctetString(""),
        new ASN1.Sequence(softwareEnforced),
        new ASN1.Sequence([purposeSet(purpose), originInteger(origin), ...teeEnforced]),
      ]).toDer();
      const rootKey = createEcKey();
      const rootCertificate = createRootCertificate(rootKey);
      const attestationCertificate = issueCertificate(rootCertificate, rootKey, attestationKey, {
        extensions: [
          new OpenSSL.X509.Extension(
            "1.3.6.1.4.1.11129.2.1.17",
            attestationCertificateExtension,
            false,
          ),
        ],
      });
      vi.spyOn(Statement, "GOOGLE_ROOT_CERTIFICATES", "get").mockReturnValue(
        googleCertificates(rootCertificate),
      );
      if (configureFinder) {
        configuration().attestationRootCertificatesFinders = finderFor(rootCertificate);
      }
      return new AndroidKey({
        alg: algorithm,
        sig: signature,
        x5c: [attestationCertificate.toDer()],
      }).isValid(authenticatorData, clientDataHash);
    };

    it("works if everything's fine", () => {
      expect(isValid()).toBeTruthy();
    });

    describe("when RSA algorithm", () => {
      it("works", () => {
        expect(isValid({ algorithm: -257, credentialKey: createRsaKey() })).toBeTruthy();
      });
    });

    describe("when signature is invalid", () => {
      describe("because is signed with a different alg", () => {
        it("fails", () => {
          expect(() => isValid({ algorithm: -36 })).toThrow("Unsupported algorithm -36");
        });
      });

      describe("because it was signed with a different key", () => {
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

    describe("when the attestation key doesn't match the credential key", () => {
      it("fails", () => {
        expect(isValid({ attestationKey: createEcKey() })).toBeFalsy();
      });
    });

    describe("when the attestation certificate doesn't meet requirements", () => {
      describe("because attestationChallenge is invalid", () => {
        it("fails", () => {
          expect(isValid({ attestationChallenge: clientDataHash.slice(0, -1) })).toBeFalsy();
        });
      });

      describe("because allApplications field is present teeEnforced", () => {
        it("fails", () => {
          expect(isValid({ teeEnforced: [allApplications()] })).toBeFalsy();
        });
      });

      describe("because allApplications field is present softwareEnforced", () => {
        it("fails", () => {
          expect(isValid({ softwareEnforced: [allApplications()] })).toBeFalsy();
        });
      });

      describe("because AuthorizationList.purpose is invalid", () => {
        it("fails", () => {
          expect(isValid({ purpose: 3 })).toBeFalsy();
        });
      });

      describe("because AuthorizationList.origin is invalid", () => {
        it("fails", () => {
          expect(isValid({ origin: 1 })).toBeFalsy();
        });
      });
    });

    describe("when the attestation certificate is not signed by Google", () => {
      const googleCertificates = () => [createRootCertificate(createEcKey())];

      it("fails", () => {
        expect(isValid({ googleCertificates })).toBeFalsy();
      });

      it("returns true if they are configured", () => {
        expect(isValid({ googleCertificates, configureFinder: true })).toBeTruthy();
      });
    });
  });
});
