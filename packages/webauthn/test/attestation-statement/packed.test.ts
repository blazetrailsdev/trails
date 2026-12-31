import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { describe, expect, it } from "vitest";
import { Packed } from "../../lib/attestation-statement/packed.js";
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
  SECOND,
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

const after = (seconds: number) => new Date(Date.now() + seconds * SECOND);

describe("Packed attestation", () => {
  describe("#valid?", () => {
    describe("self attestation", () => {
      const isValid = ({
        algorithm = -7,
        credentialKey = createEcKey(),
        signingKey = credentialKey,
        toBeSigned,
        signature,
      }: {
        algorithm?: number;
        credentialKey?: EC | RSA;
        signingKey?: EC | RSA;
        toBeSigned?: string;
        signature?: Uint8Array;
      } = {}) => {
        const authenticatorData = authenticatorDataFor(credentialKey.publicKey!);
        signature ??= signingKey.sign(
          "SHA256",
          toBeSigned ?? concat(authenticatorData.data(), clientDataHash),
        );
        return new Packed({ alg: algorithm, sig: signature }).isValid(
          authenticatorData,
          clientDataHash,
        );
      };

      it("works if everything's fine", () => {
        expect(isValid()).toBeTruthy();
      });

      describe("when RSA algorithm", () => {
        it("works", () => {
          expect(isValid({ algorithm: -257, credentialKey: createRsaKey() })).toBeTruthy();
        });
      });

      describe("when credential public key algorithm doesn't match", () => {
        it("fails", () => {
          configuration().algorithms.push("ES512");

          expect(isValid({ credentialKey: OpenSSL.PKey.EC.generate("secp521r1") })).toBeFalsy();
        });
      });

      describe("when signature is invalid", () => {
        describe("because is signed with a different alg", () => {
          it("fails", () => {
            expect(isValid({ algorithm: -36 })).toBeFalsy();
          });
        });

        describe("because it was signed with a different signing key", () => {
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
    });

    describe("x5c attestation", () => {
      const isValid = ({
        algorithm = -7,
        attestationKey = createEcKey(),
        signingKey = attestationKey,
        toBeSigned,
        signature,
        version = 2,
        subject = "/C=UY/O=ACME/OU=Authenticator Attestation/CN=CN",
        basicConstraints = "CA:FALSE",
        startTime = after(-1),
        endTime = after(60),
        rootStartTime = after(-1),
        rootEndTime = after(60),
        finder = (rootCertificate) => finderFor(rootCertificate),
      }: {
        algorithm?: number;
        attestationKey?: EC;
        signingKey?: EC;
        toBeSigned?: string;
        signature?: Uint8Array;
        version?: number;
        subject?: string;
        basicConstraints?: string;
        startTime?: Date;
        endTime?: Date;
        rootStartTime?: Date;
        rootEndTime?: Date;
        finder?: (
          rootCertificate: Certificate,
          attestationCertificate: Certificate,
        ) => RootCertificateFinder;
      } = {}) => {
        const authenticatorData = authenticatorDataFor(createEcKey().publicKey!);
        signature ??= signingKey.sign(
          "SHA256",
          toBeSigned ?? concat(authenticatorData.data(), clientDataHash),
        );
        const rootKey = createEcKey();
        const rootCertificate = createRootCertificate(rootKey, {
          notBefore: rootStartTime,
          notAfter: rootEndTime,
        });
        const extensionFactory = new OpenSSL.X509.ExtensionFactory();
        const attestationCertificate = issueCertificate(rootCertificate, rootKey, attestationKey, {
          version: 2,
          name: subject,
          notBefore: startTime,
          notAfter: endTime,
          extensions: [
            extensionFactory.createExtension("basicConstraints", basicConstraints, true),
          ],
        });
        if (version !== 2) attestationCertificate.version = version;
        configuration().attestationRootCertificatesFinders = finder(
          rootCertificate,
          attestationCertificate,
        );
        return new Packed({
          alg: algorithm,
          sig: signature,
          x5c: [attestationCertificate.toDer()],
        }).isValid(authenticatorData, clientDataHash);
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
        describe("because is signed with a different alg", () => {
          it("fails", () => {
            expect(() => isValid({ algorithm: -36 })).toThrow("Unsupported algorithm -36");
          });
        });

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

      describe("when the attestation certificate doesn't meet requirements", () => {
        describe("because version is invalid", () => {
          it("fails", () => {
            expect(isValid({ version: 1 })).toBeFalsy();
          });
        });

        describe("because subject is invalid", () => {
          it("fails", () => {
            expect(isValid({ subject: "/C=UY/O=ACME/OU=Incorrect/CN=CN" })).toBeFalsy();
          });
        });

        describe("because Basic Constrains extension is invalid", () => {
          it("fails", () => {
            expect(isValid({ basicConstraints: "CA:TRUE" })).toBeFalsy();
          });
        });

        describe("because it hasn't yet started", () => {
          it("fails", () => {
            expect(isValid({ startTime: after(10) })).toBeFalsy();
          });
        });

        describe("because it has expired", () => {
          it("fails", () => {
            expect(isValid({ endTime: after(-1) })).toBeFalsy();
          });
        });
      });

      describe("when the certificate chain is invalid", () => {
        describe("because a cert hasn't yet started", () => {
          it("fails", () => {
            expect(isValid({ rootStartTime: after(10) })).toBeFalsy();
          });
        });

        describe("because a cert has expired", () => {
          it("fails", () => {
            expect(isValid({ rootEndTime: after(-1) })).toBeFalsy();
          });
        });

        describe("when finder doesn't have correct certificate", () => {
          it("fails", () => {
            expect(
              isValid({ finder: () => finderFor("incorrect_root.crt", { returnEmpty: true }) }),
            ).toBeFalsy();
          });
        });
      });
    });
  });
});
