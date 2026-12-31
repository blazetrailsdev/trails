import { URI } from "@blazetrails/ruby-compat/uri";
import { describe, expect, it, vi } from "vitest";
import { PublicKey as U2fPublicKey } from "../lib/attestation-statement/fido-u2f/public-key.js";
import { FakeClient, type GetArguments } from "../lib/fake-client.js";
import {
  AuthenticatorAssertionResponse,
  AuthenticatorDataVerificationError,
  BackupFlagsVerificationError,
  ChallengeVerificationError,
  configuration,
  Encoders,
  OriginVerificationError,
  RpIdVerificationError,
  SignatureVerificationError,
  SignCountVerificationError,
  TopOriginVerificationError,
  TypeVerificationError,
  UserPresenceVerificationError,
  UserVerifiedVerificationError,
  type Configuration,
  type VerificationError,
} from "../lib/index.js";
import { U2fMigrator } from "../lib/u2f-migrator.js";
import { createCredential, fakeChallenge, fakeOrigin, fakeTopOrigin, raw } from "./spec-helper.js";
import { seeds } from "./support/seeds.js";

interface Given {
  origin?: string;
  actualOrigin?: string;
  crossOrigin?: boolean | null;
  topOrigin?: string | null;
  configure?: (config: Configuration) => void;
  onClient?: (client: FakeClient) => void;
  assertion?: GetArguments;
  authenticatorData?: (authenticatorData: Uint8Array) => Uint8Array;
  assertionResponse?: () => AuthenticatorAssertionResponse;
  challenge?: Uint8Array;
  publicKey?: (credentialPublicKey: Uint8Array, client: FakeClient) => Uint8Array;
  signCount?: number;
  userPresence?: boolean | null;
  userVerification?: boolean | null;
  rpId?: string | null;
}

type Verify = Parameters<AuthenticatorAssertionResponse["verify"]>;

function setup({
  origin = fakeOrigin(),
  actualOrigin = origin,
  crossOrigin = null,
  topOrigin = null,
  configure,
  onClient,
  assertion: getArguments = {},
  authenticatorData = (data) => data,
  assertionResponse,
  challenge,
  publicKey = (credentialPublicKey) => credentialPublicKey,
  signCount = 0,
  userPresence = null,
  userVerification = null,
  rpId = null,
}: Given): [AuthenticatorAssertionResponse, Verify] {
  const client = new FakeClient(actualOrigin, { encoding: false, crossOrigin, topOrigin });
  const [, credentialPublicKey] = createCredential({ client });
  const originalChallenge = fakeChallenge();
  onClient?.(client);
  configuration().allowedOrigins = [origin];
  configure?.(configuration());

  const verify: Verify = [
    challenge ?? originalChallenge,
    undefined,
    {
      publicKey: publicKey(credentialPublicKey, client),
      signCount,
      userPresence,
      userVerification,
      rpId,
    },
  ];
  if (assertionResponse) return [assertionResponse(), verify];

  const { response } = client.get({ challenge: originalChallenge, ...getArguments });
  return [
    new AuthenticatorAssertionResponse({
      clientDataJson: raw(response["clientDataJSON"]),
      authenticatorData: authenticatorData(raw(response["authenticatorData"])),
      signature: raw(response["signature"]),
    }),
    verify,
  ];
}

function itBehavesLikeAValidAssertionResponse(given: () => Given = () => ({})): void {
  it("verifies", () => {
    const [assertionResponse, args] = setup(given());
    expect(assertionResponse.verify(...args)).toBeTruthy();
  });

  it("is valid", () => {
    const [assertionResponse, args] = setup(given());
    expect(assertionResponse.isValid(...args)).toBeTruthy();
  });
}

function itBehavesLikeAnInvalidAssertionResponseThatRaises(
  expectedError: typeof VerificationError,
  given: () => Given = () => ({}),
): void {
  it("doesn't verify", () => {
    const [assertionResponse, args] = setup(given());
    expect(() => assertionResponse.verify(...args)).toThrow(expectedError);
  });

  it("is invalid", () => {
    const [assertionResponse, args] = setup(given());
    expect(assertionResponse.isValid(...args)).toBeFalsy();
  });
}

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
    assertion: { userPresent: false, userVerified: false },
    userPresence,
    configure: (config) => {
      if (silentAuthentication !== null) config.silentAuthentication = silentAuthentication;
    },
  });

describe("WebAuthn::AuthenticatorAssertionResponse", () => {
  describe("when everything's in place", () => {
    itBehavesLikeAValidAssertionResponse();
  });

  describe("when everything's in place with the old public key format", () => {
    itBehavesLikeAValidAssertionResponse(() => ({
      publicKey: (credentialPublicKey) =>
        new U2fPublicKey(credentialPublicKey).toUncompressedPoint(),
    }));
  });

  describe("if signature was signed with a different key", () => {
    itBehavesLikeAnInvalidAssertionResponseThatRaises(SignatureVerificationError, () => ({
      publicKey: (_credentialPublicKey, client) => {
        const [, differentPublicKey] = createCredential({ client });
        return differentPublicKey;
      },
    }));
  });

  describe("type validation", () => {
    describe("if type is create instead of get", () => {
      itBehavesLikeAnInvalidAssertionResponseThatRaises(TypeVerificationError, () => ({
        onClient: (client) => {
          vi.spyOn(client as unknown as { typeFor(): string }, "typeFor").mockReturnValue(
            "webauthn.create",
          );
        },
      }));
    });
  });

  describe("user present validation", () => {
    describe("when user presence flag is off", () => {
      describe("when silent_authentication is not set", () => {
        const silentAuthentication = null;

        describe("when user presence is not set", () => {
          itBehavesLikeAnInvalidAssertionResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication }),
          );
        });

        describe("when user presence is not required", () => {
          itBehavesLikeAValidAssertionResponse(
            userNotPresent({ silentAuthentication, userPresence: false }),
          );
        });

        describe("when user presence is required", () => {
          itBehavesLikeAnInvalidAssertionResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication, userPresence: true }),
          );
        });
      });

      describe("when silent_authentication is disabled", () => {
        const silentAuthentication = false;

        describe("when user presence is not set", () => {
          itBehavesLikeAnInvalidAssertionResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication }),
          );
        });

        describe("when user presence is not required", () => {
          itBehavesLikeAValidAssertionResponse(
            userNotPresent({ silentAuthentication, userPresence: false }),
          );
        });

        describe("when user presence is required", () => {
          itBehavesLikeAnInvalidAssertionResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication, userPresence: true }),
          );
        });
      });

      describe("when silent_authentication is enabled", () => {
        const silentAuthentication = true;

        describe("when user presence is not set", () => {
          itBehavesLikeAValidAssertionResponse(userNotPresent({ silentAuthentication }));
        });

        describe("when user presence is not required", () => {
          itBehavesLikeAValidAssertionResponse(
            userNotPresent({ silentAuthentication, userPresence: false }),
          );
        });

        describe("when user presence is required", () => {
          itBehavesLikeAnInvalidAssertionResponseThatRaises(
            UserPresenceVerificationError,
            userNotPresent({ silentAuthentication, userPresence: true }),
          );
        });
      });
    });
  });

  describe("user verified validation", () => {
    describe("if user flags are off", () => {
      itBehavesLikeAnInvalidAssertionResponseThatRaises(UserVerifiedVerificationError, () => ({
        assertion: { userPresent: true, userVerified: false },
        userVerification: true,
      }));
    });
  });

  describe("backup flags validation", () => {
    describe("when the credential is backup eligible and backed up", () => {
      itBehavesLikeAValidAssertionResponse(() => ({
        assertion: { backupEligibility: true, backupState: true },
      }));
    });

    describe("when the credential is backup eligible and not backed up", () => {
      itBehavesLikeAValidAssertionResponse(() => ({
        assertion: { backupEligibility: true, backupState: false },
      }));
    });

    describe("when the credential is not backup eligible and not backed up", () => {
      itBehavesLikeAValidAssertionResponse(() => ({
        assertion: { backupEligibility: false, backupState: false },
      }));
    });

    describe("when the credential is not backup eligible but backed up", () => {
      itBehavesLikeAnInvalidAssertionResponseThatRaises(BackupFlagsVerificationError, () => ({
        assertion: { backupEligibility: false, backupState: true },
      }));
    });
  });

  describe("challenge validation", () => {
    describe("if challenge doesn't match", () => {
      itBehavesLikeAnInvalidAssertionResponseThatRaises(ChallengeVerificationError, () => ({
        challenge: fakeChallenge(),
      }));
    });
  });

  describe("origin validation", () => {
    describe("if origin doesn't match", () => {
      itBehavesLikeAnInvalidAssertionResponseThatRaises(OriginVerificationError, () => ({
        actualOrigin: "http://different-origin",
      }));
    });
  });

  describe("rp_id validation", () => {
    const configure = (config: Configuration) => {
      config.rpId = "different-rp_id";
    };

    describe("if rp_id_hash doesn't match", () => {
      itBehavesLikeAnInvalidAssertionResponseThatRaises(RpIdVerificationError, () => ({
        configure,
      }));
    });

    describe("when correct rp_id is explicitly given", () => {
      itBehavesLikeAValidAssertionResponse(() => ({
        configure,
        rpId: URI.parse(fakeOrigin()).host,
      }));
    });
  });

  describe("sign_count validation", () => {
    describe("if authenticator does not support counter", () => {
      itBehavesLikeAValidAssertionResponse(() => ({ assertion: { signCount: 0 } }));
    });

    describe("when the authenticator supports counter", () => {
      describe("and it's greater than the stored counter", () => {
        itBehavesLikeAValidAssertionResponse(() => ({
          assertion: { signCount: 6 },
          signCount: 5,
        }));
      });

      describe("and it's equal to the stored counter", () => {
        itBehavesLikeAnInvalidAssertionResponseThatRaises(SignCountVerificationError, () => ({
          assertion: { signCount: 5 },
          signCount: 5,
        }));
      });

      describe("and it's less than the stored counter", () => {
        itBehavesLikeAnInvalidAssertionResponseThatRaises(SignCountVerificationError, () => ({
          assertion: { signCount: 4 },
          signCount: 5,
        }));
      });

      describe("when the RP opts out of verifying the signature counter", () => {
        itBehavesLikeAnInvalidAssertionResponseThatRaises(SignCountVerificationError, () => ({
          assertion: { signCount: false },
          signCount: 5,
        }));
      });
    });
  });

  describe("top_origin validation", () => {
    describe("when verify_cross_origin is false", () => {
      describe("when allowed_top_origins is not set", () => {
        describe("when cross_origin is true", () => {
          describe("when top_origin is set", () => {
            itBehavesLikeAValidAssertionResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: null,
                crossOrigin: true,
                clientTopOrigin: fakeTopOrigin(),
              }),
            );
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAValidAssertionResponse(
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
            itBehavesLikeAValidAssertionResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: null,
                crossOrigin: false,
                clientTopOrigin: fakeTopOrigin(),
              }),
            );
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAValidAssertionResponse(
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
            itBehavesLikeAValidAssertionResponse(
              topOrigin({
                verifyCrossOrigin: false,
                allowedTopOrigins: null,
                crossOrigin: null,
                clientTopOrigin: fakeTopOrigin(),
              }),
            );
          });
          describe("when top_origin is not set", () => {
            itBehavesLikeAValidAssertionResponse(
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
              itBehavesLikeAValidAssertionResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: true,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAValidAssertionResponse(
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
            itBehavesLikeAValidAssertionResponse(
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
              itBehavesLikeAValidAssertionResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: false,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAValidAssertionResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: false,
                  clientTopOrigin: "https://malicious.example.com",
                }),
              );
            });
            describe("when top_origin is not set", () => {
              itBehavesLikeAValidAssertionResponse(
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
              itBehavesLikeAValidAssertionResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: null,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAValidAssertionResponse(
                topOrigin({
                  verifyCrossOrigin: false,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: null,
                  clientTopOrigin: "https://malicious.example.com",
                }),
              );
            });
            describe("when top_origin is not set", () => {
              itBehavesLikeAValidAssertionResponse(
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
            itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
            itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
            itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
            itBehavesLikeAValidAssertionResponse(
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
            itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
            itBehavesLikeAValidAssertionResponse(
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
              itBehavesLikeAValidAssertionResponse(
                topOrigin({
                  verifyCrossOrigin: true,
                  allowedTopOrigins: [fakeTopOrigin()],
                  crossOrigin: true,
                  clientTopOrigin: fakeTopOrigin(),
                }),
              );
            });
            describe("when top_origin does not match client top_origin", () => {
              itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
            itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
              itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
              itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
              itBehavesLikeAValidAssertionResponse(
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
              itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
              itBehavesLikeAnInvalidAssertionResponseThatRaises(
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
              itBehavesLikeAValidAssertionResponse(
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

  describe("migrated U2F credential", () => {
    const origin = "https://example.org";
    const appId = `${origin}/appid`;
    const migratedCredential = () =>
      new U2fMigrator({
        appId,
        certificate: seeds.u2fMigration.storedCredential.certificate,
        keyHandle: seeds.u2fMigration.storedCredential.keyHandle,
        publicKey: seeds.u2fMigration.storedCredential.publicKey,
        counter: 41,
      });

    const assertionData = seeds.u2fMigration.assertion;
    const { decode } = Encoders.Base64Encoder;

    describe("when correct FIDO AppID is given as rp_id", () => {
      itBehavesLikeAValidAssertionResponse(() => ({
        origin,
        publicKey: () => migratedCredential().credential().publicKey,
        assertionResponse: () =>
          new AuthenticatorAssertionResponse({
            clientDataJson: decode(assertionData.response.clientDataJson),
            authenticatorData: decode(assertionData.response.authenticatorData),
            signature: decode(assertionData.response.signature),
          }),
        challenge: decode(assertionData.challenge),
        rpId: appId,
      }));
    });
  });

  describe("when Authenticator Data is invalid", () => {
    itBehavesLikeAnInvalidAssertionResponseThatRaises(AuthenticatorDataVerificationError, () => ({
      authenticatorData: (authenticatorData) => authenticatorData.slice(0, 32),
    }));
  });
});
