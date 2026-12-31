import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { URI } from "@blazetrails/ruby-compat/uri";
import { beforeEach, describe, expect, it } from "vitest";
import { FakeAuthenticator } from "../lib/fake-authenticator.js";
import { FakeClient, type CreateArguments } from "../lib/fake-client.js";
import {
  AttestedCredentialVerificationError,
  AuthenticatorAttestationResponse,
  BackupFlagsVerificationError,
  ClientDataMissingError,
  configuration,
  CredentialIdLengthVerificationError,
  Encoders,
  OriginVerificationError,
  RpIdVerificationError,
  TopOriginVerificationError,
  UserPresenceVerificationError,
  UserVerifiedVerificationError,
  type Configuration,
  type VerificationError,
} from "../lib/index.js";
import {
  bytes,
  fakeCertificateChainValidationTime,
  fakeChallenge,
  fakeOrigin,
  fakeTopOrigin,
  finderFor,
  raw,
} from "./spec-helper.js";
import { seeds } from "./support/seeds.js";

interface Given {
  origin?: string;
  crossOrigin?: boolean | null;
  topOrigin?: string | null;
  configure?: (config: Configuration) => void;
  attestation?: CreateArguments;
  attestationResponse?: () => AuthenticatorAttestationResponse;
  originalChallenge?: Uint8Array;
  expectedOrigin?: string[] | null;
  userPresence?: boolean | null;
  userVerification?: boolean | null;
  rpId?: string | null;
}

type Verify = Parameters<AuthenticatorAttestationResponse["verify"]>;

function setup({
  origin = fakeOrigin(),
  crossOrigin = null,
  topOrigin = null,
  configure,
  attestation = {},
  attestationResponse,
  originalChallenge = fakeChallenge(),
  expectedOrigin = null,
  userPresence = null,
  userVerification = null,
  rpId = null,
}: Given): [AuthenticatorAttestationResponse, Verify] {
  configuration().allowedOrigins = [origin];
  configure?.(configuration());

  const verify: Verify = [
    originalChallenge,
    expectedOrigin,
    { userPresence, userVerification, rpId },
  ];
  if (attestationResponse) return [attestationResponse(), verify];

  const client = new FakeClient(origin, { encoding: false, crossOrigin, topOrigin });
  const { response } = client.create({ challenge: originalChallenge, ...attestation });
  return [
    new AuthenticatorAttestationResponse({
      attestationObject: raw(response["attestationObject"]),
      transports: response["transports"],
      clientDataJson: raw(response["clientDataJSON"]),
    }),
    verify,
  ];
}

function itBehavesLikeAValidAttestationResponse(given: () => Given = () => ({})): void {
  it("verifies", () => {
    const [attestationResponse, args] = setup(given());
    expect(attestationResponse.verify(...args)).toBeTruthy();
  });

  it("is valid", () => {
    const [attestationResponse, args] = setup(given());
    expect(attestationResponse.isValid(...args)).toBeTruthy();
  });
}

function itBehavesLikeAnInvalidAttestationResponseThatRaises(
  expectedError: typeof VerificationError,
  given: () => Given = () => ({}),
): void {
  it("doesn't verify", () => {
    const [attestationResponse, args] = setup(given());
    expect(() => attestationResponse.verify(...args)).toThrow(expectedError);
  });

  it("is invalid", () => {
    const [attestationResponse, args] = setup(given());
    expect(attestationResponse.isValid(...args)).toBeFalsy();
  });
}

const isCertificates = (trustPath: unknown): boolean =>
  Array.isArray(trustPath) &&
  trustPath.length > 0 &&
  trustPath.every((certificate) => certificate instanceof OpenSSL.X509.Certificate);

const responseFor = (
  { attestationObject, clientDataJson }: { attestationObject: string; clientDataJson: string },
  { decode }: typeof Encoders.Base64Encoder | typeof Encoders.Base64UrlEncoder,
) =>
  new AuthenticatorAttestationResponse({
    attestationObject: decode(attestationObject),
    clientDataJson: decode(clientDataJson),
  });

const { Base64Encoder, Base64UrlEncoder } = Encoders;

const topOrigin =
  ({
    verifyCrossOrigin,
    allowedTopOrigins,
    crossOrigin,
    clientTopOrigin,
  }: {
    verifyCrossOrigin: boolean;
    allowedTopOrigins: string[] | null;
    crossOrigin: boolean | null;
    clientTopOrigin: string | null;
  }) =>
  (): Given => ({
    crossOrigin,
    topOrigin: clientTopOrigin,
    configure: (config) => {
      config.allowedTopOrigins = allowedTopOrigins;
      config.verifyCrossOrigin = verifyCrossOrigin;
    },
  });

const userNotPresent =
  ({
    silentAuthentication,
    userPresence = null,
  }: {
    silentAuthentication: boolean | null;
    userPresence?: boolean | null;
  }) =>
  (): Given => ({
    attestation: { userPresent: false },
    expectedOrigin: [fakeOrigin()],
    userPresence,
    configure: (config) => {
      if (silentAuthentication !== null) config.silentAuthentication = silentAuthentication;
    },
  });

const allowed =
  (allowedOrigins: string[], rpId: string | null = null, configure?: Given["configure"]) =>
  (config: Configuration): void => {
    config.allowedOrigins = allowedOrigins;
    config.rpId = rpId;
    configure?.(config);
  };

describe("WebAuthn::AuthenticatorAttestationResponse", () => {
  describe("when everything's in place", () => {
    describe("when there is a single origin", () => {
      const given = () => ({});

      itBehavesLikeAValidAttestationResponse(given);

      it("returns the credential", () => {
        const [attestationResponse] = setup(given());
        const credential = attestationResponse.credential()!;

        expect(typeof credential.id).toBe("object");
        expect(ArrayBuffer.isView(credential.id)).toBe(true);
        expect(typeof credential.publicKey).toBe("object");
        expect(ArrayBuffer.isView(credential.publicKey)).toBe(true);
      });
    });

    describe("when there are multiple allowed origins", () => {
      const allowedOrigins = [fakeOrigin(), "android:apk-key-hash:blablablablablalblalla"];

      describe("when rp_id is set explicitly", () => {
        const given = () => ({ configure: allowed(allowedOrigins, "localhost") });

        itBehavesLikeAValidAttestationResponse(given);

        it("returns the credential", () => {
          const [attestationResponse] = setup(given());
          const credential = attestationResponse.credential()!;

          expect(typeof credential.id).toBe("object");
          expect(ArrayBuffer.isView(credential.id)).toBe(true);
          expect(typeof credential.publicKey).toBe("object");
          expect(ArrayBuffer.isView(credential.publicKey)).toBe(true);
        });
      });

      describe("when rp_id is not set explicitly", () => {
        const given = () => ({ configure: allowed(allowedOrigins, null) });

        itBehavesLikeAnInvalidAttestationResponseThatRaises(RpIdVerificationError, given);

        it("returns the credential", () => {
          const [attestationResponse] = setup(given());
          const credential = attestationResponse.credential()!;

          expect(typeof credential.id).toBe("object");
          expect(ArrayBuffer.isView(credential.id)).toBe(true);
          expect(typeof credential.publicKey).toBe("object");
          expect(ArrayBuffer.isView(credential.publicKey)).toBe(true);
        });
      });
    });
  });

  describe("when fido-u2f attestation", () => {
    const seed = seeds.securityKeyDirect;
    const originalChallenge = Base64Encoder.decode(seed.credentialCreationOptions.challenge);

    describe("when there is a single origin", () => {
      const given = (): Given => ({
        origin: "http://localhost:3000",
        originalChallenge,
        configure: (config) => {
          config.attestationRootCertificatesFinders = finderFor("feitian-ft-fido-0200.pem");
        },
        attestationResponse: () =>
          responseFor(seed.authenticatorAttestationResponse, Base64Encoder),
      });

      itBehavesLikeAValidAttestationResponse(given);

      it("returns attestation info", () => {
        const [attestationResponse] = setup(given());
        attestationResponse.isValid(originalChallenge);

        expect(attestationResponse.attestationType).toBe("Basic_or_AttCA");
        expect(attestationResponse.attestationTrustPath).toSatisfy(isCertificates);
      });

      it("returns the credential", () => {
        const [attestationResponse] = setup(given());
        expect(attestationResponse.credential()!.id.length).toBeGreaterThanOrEqual(16);
      });

      it("returns the attestation certificate key", () => {
        const [attestationResponse] = setup(given());
        expect(attestationResponse.attestationCertificateKeyId()).toBe(
          "f4b64a68c334e901b8e23c6e66e6866c31931f5d",
        );
      });
    });

    describe("when there are multiple allowed origins", () => {
      const allowedOrigins = [fakeOrigin(), "android:apk-key-hash:blablablablablalblalla"];

      describe("when rp_id is set explicitly", () => {
        const given = () => ({
          originalChallenge,
          configure: allowed(allowedOrigins, "localhost"),
        });

        itBehavesLikeAValidAttestationResponse(given);
      });

      describe("when rp_id is not set explicitly", () => {
        const given = () => ({ originalChallenge, configure: allowed(allowedOrigins, null) });

        itBehavesLikeAnInvalidAttestationResponseThatRaises(RpIdVerificationError, given);
      });
    });
  });

  describe("when packed attestation (self attestation)", () => {
    const seed = seeds.securityKeyPackedSelf;
    const originalChallenge = Base64Encoder.decode(seed.credentialCreationOptions.challenge);
    const given = (): Given => ({
      origin: "https://localhost:13010",
      originalChallenge,
      attestationResponse: () => responseFor(seed.authenticatorAttestationResponse, Base64Encoder),
    });

    itBehavesLikeAValidAttestationResponse(given);

    it("returns attestation info", () => {
      const [attestationResponse] = setup(given());
      attestationResponse.isValid(originalChallenge);

      expect(attestationResponse.attestationType).toBe("Self");
      expect(attestationResponse.attestationTrustPath).toBe(null);
    });

    it("returns credential", () => {
      const [attestationResponse] = setup(given());
      expect(attestationResponse.credential()!.id.length).toBeGreaterThanOrEqual(16);
    });

    it("returns no zeroed AAGUID", () => {
      const [attestationResponse] = setup(given());
      expect(attestationResponse.aaguid()).toBeNull();
    });
  });

  describe("when packed attestation (basic attestation)", () => {
    const seed = seeds.securityKeyPackedX5c;
    const originalChallenge = Base64Encoder.decode(seed.credentialCreationOptions.challenge);
    const given = (): Given => ({
      origin: "http://localhost:3000",
      originalChallenge,
      configure: (config) => {
        config.attestationRootCertificatesFinders = finderFor("yubico-u2f-root.pem");
      },
      attestationResponse: () => responseFor(seed.authenticatorAttestationResponse, Base64Encoder),
    });

    itBehavesLikeAValidAttestationResponse(given);

    it("returns attestation info", () => {
      const [attestationResponse] = setup(given());
      attestationResponse.isValid(originalChallenge);

      expect(attestationResponse.attestationType).toBe("Basic_or_AttCA");
      expect(attestationResponse.attestationTrustPath).toSatisfy(isCertificates);
    });

    it("returns credential", () => {
      const [attestationResponse] = setup(given());
      expect(attestationResponse.credential()!.id.length).toBeGreaterThanOrEqual(16);
    });

    it("returns the AAGUID", () => {
      const [attestationResponse] = setup(given());
      expect(attestationResponse.aaguid()).toBe("f8a011f3-8c0a-4d15-8006-17111f9edc7d");
    });
  });

  describe("when TPM attestation", () => {
    const seed = seeds.tpm;
    const originalChallenge = Base64UrlEncoder.decode(seed.credentialCreationOptions.challenge);
    const given = (): Given => ({
      origin: seed.origin,
      originalChallenge,
      configure: (config) => {
        config.algorithms.push("RS1");
      },
      attestationResponse: () =>
        responseFor(seed.authenticatorAttestationResponse, Base64UrlEncoder),
    });

    itBehavesLikeAValidAttestationResponse(given);

    it("returns attestation info", () => {
      const [attestationResponse] = setup(given());
      attestationResponse.isValid(originalChallenge, configuration().allowedOrigins);

      expect(attestationResponse.attestationType).toBe("AttCA");
      expect(attestationResponse.attestationTrustPath).toSatisfy(isCertificates);
    });

    it("returns credential", () => {
      const [attestationResponse] = setup(given());
      expect(attestationResponse.credential()!.id.length).toBeGreaterThanOrEqual(16);
    });

    it("returns the AAGUID", () => {
      const [attestationResponse] = setup(given());
      expect(attestationResponse.aaguid()).toBe("08987058-cadc-4b81-b6e1-30de50dcbe96");
    });
  });

  describe("when android-safetynet attestation", () => {
    // PERMANENT-SKIP: Android SafetyNet is not ported, by the operator's decision (RFC 0480, Non-goals).
    it.skip("verifies", () => {});

    // PERMANENT-SKIP: Android SafetyNet is not ported, by the operator's decision (RFC 0480, Non-goals).
    it.skip("is valid", () => {});

    // PERMANENT-SKIP: Android SafetyNet is not ported, by the operator's decision (RFC 0480, Non-goals).
    it.skip("returns attestation info", () => {});

    // PERMANENT-SKIP: Android SafetyNet is not ported, by the operator's decision (RFC 0480, Non-goals).
    it.skip("returns the credential", () => {});

    // PERMANENT-SKIP: Android SafetyNet is not ported, by the operator's decision (RFC 0480, Non-goals).
    it.skip("returns the AAGUID", () => {});
  });

  describe("when android-key attestation", () => {
    const seed = seeds.androidKeyDirect;
    const originalChallenge = Base64UrlEncoder.decode(seed.credentialCreationOptions.challenge);
    const androidKey = (allowedOrigins: string[], rpId: string | null = null): Given => ({
      originalChallenge,
      configure: allowed(allowedOrigins, rpId, (config) => {
        config.attestationRootCertificatesFinders = finderFor("android-key-root.pem");
      }),
      attestationResponse: () =>
        responseFor(seed.authenticatorAttestationResponse, Base64UrlEncoder),
    });

    describe("when there is a single origin", () => {
      const given = () => androidKey([seed.origin]);

      itBehavesLikeAValidAttestationResponse(given);

      it("returns attestation info", () => {
        const [attestationResponse] = setup(given());
        attestationResponse.isValid(originalChallenge);

        expect(attestationResponse.attestationType).toBe("Basic");
        expect(attestationResponse.attestationTrustPath).toSatisfy(isCertificates);
      });

      it("returns the credential", () => {
        const [attestationResponse] = setup(given());
        expect(attestationResponse.credential()!.id.length).toBeGreaterThanOrEqual(16);
      });

      it("returns the AAGUID", () => {
        const [attestationResponse] = setup(given());
        expect(attestationResponse.aaguid()).toBe("550e4b54-aa47-409f-9a95-1ab76c130131");
      });
    });

    describe("when there are multiple allowed origins", () => {
      const allowedOrigins = [
        seed.origin,
        "android:apk-key-hash:blablablablablalblalla",
        "localhost",
      ];

      describe("when rp_id is set explicitly", () => {
        const given = () => androidKey(allowedOrigins, "localhost");

        itBehavesLikeAValidAttestationResponse(given);

        it("returns attestation info", () => {
          const [attestationResponse] = setup(given());
          attestationResponse.isValid(originalChallenge);

          expect(attestationResponse.attestationType).toBe("Basic");
          expect(attestationResponse.attestationTrustPath).toSatisfy(isCertificates);
        });

        it("returns the credential", () => {
          const [attestationResponse] = setup(given());
          expect(attestationResponse.credential()!.id.length).toBeGreaterThanOrEqual(16);
        });

        it("returns the AAGUID", () => {
          const [attestationResponse] = setup(given());
          expect(attestationResponse.aaguid()).toBe("550e4b54-aa47-409f-9a95-1ab76c130131");
        });
      });

      describe("when rp_id is not set explicitly", () => {
        const given = () => androidKey(allowedOrigins, null);

        itBehavesLikeAnInvalidAttestationResponseThatRaises(RpIdVerificationError, given);
      });
    });
  });

  describe("when apple attestation", () => {
    const seed = seeds.macbookTouchId;
    const originalChallenge = Base64UrlEncoder.decode(seed.credentialCreationOptions.challenge);
    const given = (): Given => ({
      origin: seed.origin,
      originalChallenge,
      attestationResponse: () => {
        const response = responseFor(seed.authenticatorAttestationResponse, Base64UrlEncoder);
        fakeCertificateChainValidationTime(
          response.attestationStatement(),
          new Date("2021-02-23T00:00:00Z"),
        );
        return response;
      },
    });

    itBehavesLikeAValidAttestationResponse(given);

    it("returns attestation info", () => {
      const [attestationResponse] = setup(given());
      attestationResponse.isValid(originalChallenge);

      expect(attestationResponse.attestationType).toBe("AnonCA");
      expect(attestationResponse.attestationTrustPath).toSatisfy(isCertificates);
    });

    it("returns the credential", () => {
      const [attestationResponse] = setup(given());
      expect(attestationResponse.credential()!.id.length).toBeGreaterThanOrEqual(16);
    });
  });

  describe("when no client data received", () => {
    beforeEach(() => {
      configuration().allowedOrigins = [fakeOrigin()];
    });

    it("returns user-friendly error if no client data received", () => {
      const attestationResponse = new AuthenticatorAttestationResponse({
        attestationObject: new Uint8Array(0),
        clientDataJson: null,
      });

      expect(() => attestationResponse.isValid("", [])).toThrow(ClientDataMissingError);
    });
  });

  describe("origin validation", () => {
    const given = (actualOrigin: string) => (): Given => ({
      origin: actualOrigin,
      configure: allowed(["http://localhost"]),
    });

    describe("matches the default one", () => {
      itBehavesLikeAValidAttestationResponse(given("http://localhost"));
    });

    describe("doesn't match the default one", () => {
      itBehavesLikeAnInvalidAttestationResponseThatRaises(
        OriginVerificationError,
        given("http://invalid"),
      );
    });
  });

  describe("backup flags validation", () => {
    describe("when the credential is backup eligible and backed up", () => {
      itBehavesLikeAValidAttestationResponse(() => ({
        attestation: { backupEligibility: true, backupState: true },
      }));
    });

    describe("when the credential is backup eligible and not backed up", () => {
      itBehavesLikeAValidAttestationResponse(() => ({
        attestation: { backupEligibility: true, backupState: false },
      }));
    });

    describe("when the credential is not backup eligible and not backed up", () => {
      itBehavesLikeAValidAttestationResponse(() => ({
        attestation: { backupEligibility: false, backupState: false },
      }));
    });

    describe("when the credential is not backup eligible but backed up", () => {
      itBehavesLikeAnInvalidAttestationResponseThatRaises(BackupFlagsVerificationError, () => ({
        attestation: { backupEligibility: false, backupState: true },
      }));
    });
  });

  describe("rp_id validation", () => {
    describe("matches the default one", () => {
      itBehavesLikeAValidAttestationResponse(() => ({
        attestation: { rpId: "localhost" },
        rpId: "localhost",
      }));
    });

    describe("doesn't match the default one", () => {
      itBehavesLikeAnInvalidAttestationResponseThatRaises(RpIdVerificationError, () => ({
        attestation: { rpId: "invalid" },
      }));
    });

    describe("matches the one explicitly given", () => {
      itBehavesLikeAValidAttestationResponse(() => ({
        attestation: { rpId: "custom" },
        configure: allowed([fakeOrigin()], "custom"),
        rpId: "custom",
      }));
    });
  });

  describe("top_origin validation", () => {
    describe("when verify_cross_origin is false", () => {
      describe("when allowed_top_origins is not set", () => {
        describe("when cross_origin is true", () => {
          describe("when top_origin is set", () => {
            itBehavesLikeAValidAttestationResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: null,
                crossOrigin: true,
                clientTopOrigin: fakeTopOrigin(),
              }),
            );
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAValidAttestationResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: null,
                crossOrigin: true,
                clientTopOrigin: null,
              }),
            );
          });
        });
        describe("when cross_origin is false", () => {
          describe("when top_origin is set", () => {
            itBehavesLikeAValidAttestationResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: null,
                crossOrigin: false,
                clientTopOrigin: fakeTopOrigin(),
              }),
            );
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAValidAttestationResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: null,
                crossOrigin: false,
                clientTopOrigin: null,
              }),
            );
          });
        });
        describe("when cross_origin is not set", () => {
          describe("when top_origin is set", () => {
            itBehavesLikeAValidAttestationResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: null,
                crossOrigin: null,
                clientTopOrigin: fakeTopOrigin(),
              }),
            );
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAValidAttestationResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: null,
                crossOrigin: null,
                clientTopOrigin: null,
              }),
            );
          });
        });
      });
      describe("when allowed_top_origins is set", () => {
        describe("when cross_origin is true", () => {
          describe("when top_origin is set", () => {
            describe("when top_origin matches client top_origin", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: true,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: true,
                  clientTopOrigin: "https://malicious.example.com",
                }),
              );
            });
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAValidAttestationResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: [fakeTopOrigin()],
                crossOrigin: true,
                clientTopOrigin: null,
              }),
            );
          });
        });
        describe("when cross_origin is false", () => {
          describe("when top_origin is set", () => {
            describe("when top_origin matches client top_origin", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: false,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: false,
                  clientTopOrigin: "https://malicious.example.com",
                }),
              );
            });
            describe("when top_origin is not set", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: false,
                  clientTopOrigin: null,
                }),
              );
            });
          });
        });
        describe("when cross_origin is not set", () => {
          describe("when top_origin is set", () => {
            describe("when top_origin matches client top_origin", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: null,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: null,
                  clientTopOrigin: "https://malicious.example.com",
                }),
              );
            });
            describe("when top_origin is not set", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: null,
                  clientTopOrigin: null,
                }),
              );
            });
          });
        });
      });
    });
    describe("when verify_cross_origin is true", () => {
      describe("when allowed_top_origins is not set", () => {
        describe("when cross_origin is true", () => {
          describe("when top_origin is set", () => {
            itBehavesLikeAnInvalidAttestationResponseThatRaises(
              TopOriginVerificationError,
              topOrigin({
                verifyCrossOrigin: true,
                allowedTopOrigins: null,
                crossOrigin: true,
                clientTopOrigin: fakeTopOrigin(),
              }),
            );
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAnInvalidAttestationResponseThatRaises(
              TopOriginVerificationError,
              topOrigin({
                verifyCrossOrigin: true,
                allowedTopOrigins: null,
                crossOrigin: true,
                clientTopOrigin: null,
              }),
            );
          });
        });
        describe("when cross_origin is false", () => {
          describe("when top_origin is set", () => {
            itBehavesLikeAnInvalidAttestationResponseThatRaises(
              TopOriginVerificationError,
              topOrigin({
                verifyCrossOrigin: true,
                allowedTopOrigins: null,
                crossOrigin: false,
                clientTopOrigin: fakeTopOrigin(),
              }),
            );
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAValidAttestationResponse(
              topOrigin({
                verifyCrossOrigin: true,
                allowedTopOrigins: null,
                crossOrigin: false,
                clientTopOrigin: null,
              }),
            );
          });
        });
        describe("when cross_origin is not set", () => {
          describe("when top_origin is set", () => {
            itBehavesLikeAnInvalidAttestationResponseThatRaises(
              TopOriginVerificationError,
              topOrigin({
                verifyCrossOrigin: true,
                allowedTopOrigins: null,
                crossOrigin: null,
                clientTopOrigin: fakeTopOrigin(),
              }),
            );
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAValidAttestationResponse(
              topOrigin({
                verifyCrossOrigin: true,
                allowedTopOrigins: null,
                crossOrigin: null,
                clientTopOrigin: null,
              }),
            );
          });
        });
      });
      describe("when allowed_top_origins is set", () => {
        describe("when cross_origin is true", () => {
          describe("when top_origin is set", () => {
            describe("when top_origin matches client top_origin", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: true,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: true,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAnInvalidAttestationResponseThatRaises(
                TopOriginVerificationError,
                topOrigin({
                  verifyCrossOrigin: true,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: true,
                  clientTopOrigin: "https://malicious.example.com",
                }),
              );
            });
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAnInvalidAttestationResponseThatRaises(
              TopOriginVerificationError,
              topOrigin({
                verifyCrossOrigin: true,
                allowedTopOrigins: [fakeTopOrigin()],
                crossOrigin: true,
                clientTopOrigin: null,
              }),
            );
          });
        });
        describe("when cross_origin is false", () => {
          describe("when top_origin is set", () => {
            describe("when top_origin matches client top_origin", () => {
              itBehavesLikeAnInvalidAttestationResponseThatRaises(
                TopOriginVerificationError,
                topOrigin({
                  verifyCrossOrigin: true,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: false,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAnInvalidAttestationResponseThatRaises(
                TopOriginVerificationError,
                topOrigin({
                  verifyCrossOrigin: true,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: false,
                  clientTopOrigin: "https://malicious.example.com",
                }),
              );
            });
            describe("when top_origin is not set", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: true,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: false,
                  clientTopOrigin: null,
                }),
              );
            });
          });
        });
        describe("when cross_origin is not set", () => {
          describe("when top_origin is set", () => {
            describe("when top_origin matches client top_origin", () => {
              itBehavesLikeAnInvalidAttestationResponseThatRaises(
                TopOriginVerificationError,
                topOrigin({
                  verifyCrossOrigin: true,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: null,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAnInvalidAttestationResponseThatRaises(
                TopOriginVerificationError,
                topOrigin({
                  verifyCrossOrigin: true,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: null,
                  clientTopOrigin: "https://malicious.example.com",
                }),
              );
            });
            describe("when top_origin is not set", () => {
              itBehavesLikeAValidAttestationResponse(
                topOrigin({
                  verifyCrossOrigin: true,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: null,
                  clientTopOrigin: null,
                }),
              );
            });
          });
        });
      });
    });
  });

  describe("user presence", () => {
    describe("when UP is not set", () => {
      describe("when silent_authentication is not set", () => {
        const silentAuthentication = null;

        describe("when user presence is not set", () => {
          itBehavesLikeAnInvalidAttestationResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication }),
          );
        });

        describe("when user presence is not required", () => {
          itBehavesLikeAValidAttestationResponse(
            userNotPresent({ silentAuthentication, userPresence: false }),
          );
        });

        describe("when user presence is required", () => {
          itBehavesLikeAnInvalidAttestationResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication, userPresence: true }),
          );
        });
      });

      describe("when silent_authentication is disabled", () => {
        const silentAuthentication = false;

        describe("when user presence is not set", () => {
          itBehavesLikeAnInvalidAttestationResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication }),
          );
        });

        describe("when user presence is not required", () => {
          itBehavesLikeAValidAttestationResponse(
            userNotPresent({ silentAuthentication, userPresence: false }),
          );
        });

        describe("when user presence is required", () => {
          itBehavesLikeAnInvalidAttestationResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication, userPresence: true }),
          );
        });
      });

      describe("when silent_authentication is enabled", () => {
        const silentAuthentication = true;

        describe("when user presence is not set", () => {
          itBehavesLikeAValidAttestationResponse(userNotPresent({ silentAuthentication }));
        });

        describe("when user presence is not required", () => {
          itBehavesLikeAValidAttestationResponse(
            userNotPresent({ silentAuthentication, userPresence: false }),
          );
        });

        describe("when user presence is required", () => {
          itBehavesLikeAnInvalidAttestationResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication, userPresence: true }),
          );
        });
      });
    });
  });

  describe("user verification", () => {
    describe("when UV is not set", () => {
      describe("when user verification is required", () => {
        itBehavesLikeAnInvalidAttestationResponseThatRaises(UserVerifiedVerificationError, () => ({
          attestation: { userVerified: false },
          userVerification: true,
        }));
      });
    });
  });

  describe("attested credential data verification", () => {
    describe("when AT is not set", () => {
      itBehavesLikeAnInvalidAttestationResponseThatRaises(
        AttestedCredentialVerificationError,
        () => ({ attestation: { attestedCredentialData: false } }),
      );
    });

    describe("when credential algorithm is not what expected", () => {
      itBehavesLikeAnInvalidAttestationResponseThatRaises(
        AttestedCredentialVerificationError,
        () => ({
          configure: (config) => {
            config.algorithms = ["RS256"];
          },
        }),
      );
    });
  });

  describe("credential ID length verification", () => {
    const given = (credentialIdLength: number) => (): Given => {
      const originalChallenge = fakeChallenge();
      return {
        originalChallenge,
        attestationResponse: () => {
          const client = new FakeClient(fakeOrigin(), { encoding: false });
          const { response } = client.create({ challenge: originalChallenge });
          const clientDataJson = raw(response["clientDataJSON"]);

          const attestationObject = new FakeAuthenticator.AttestationObject({
            clientDataHash: OpenSSL.Digest.digest("SHA256", clientDataJson),
            rpIdHash: OpenSSL.Digest.digest("SHA256", URI.parse(fakeOrigin()).host!),
            credentialId: SecureRandom.randomBytes(credentialIdLength),
            credentialKey: OpenSSL.PKey.EC.generate("prime256v1"),
          }).serialize();

          return new AuthenticatorAttestationResponse({ attestationObject, clientDataJson });
        },
      };
    };

    describe("when the credential ID is 1023 bytes long", () => {
      itBehavesLikeAValidAttestationResponse(given(1023));
    });

    describe("when the credential ID is longer than 1023 bytes", () => {
      itBehavesLikeAnInvalidAttestationResponseThatRaises(
        CredentialIdLengthVerificationError,
        given(1024),
      );
    });
  });

  describe("attestation statement verification", () => {
    const seed = seeds.securityKeyDirect;
    const originalChallenge = Base64Encoder.decode(seed.credentialCreationOptions.challenge);
    const given = (verifyAttestationStatement: boolean) => (): Given => ({
      origin: "http://localhost:3000",
      originalChallenge,
      configure: (config) => {
        config.verifyAttestationStatement = verifyAttestationStatement;
      },
      attestationResponse: () => {
        const response = responseFor(seed.authenticatorAttestationResponse, Base64Encoder);
        const { statement } = response.attestationStatement() as unknown as {
          statement: { sig: Uint8Array };
        };
        statement["sig"] = bytes("corrupted signature");
        return response;
      },
    });

    describe("when verification is set to true", () => {
      it("raises error", () => {
        const [attestationResponse] = setup(given(true)());
        expect(() => attestationResponse.verify(originalChallenge)).toThrow(OpenSSL.PKey.PKeyError);
      });
    });

    describe("when verification is set to false", () => {
      itBehavesLikeAValidAttestationResponse(given(false));
    });
  });
});
