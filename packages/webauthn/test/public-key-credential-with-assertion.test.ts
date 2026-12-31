import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { describe, expect, it, vi } from "vitest";
import { FakeClient } from "../lib/fake-client.js";
import {
  AuthenticatorAssertionResponse,
  ChallengeVerificationError,
  configuration,
  Encoders,
  PublicKeyCredential,
  PublicKeyCredentialWithAssertion,
  RpIdVerificationError,
} from "../lib/index.js";
import { U2fMigrator } from "../lib/u2f-migrator.js";
import { createCredential, fakeChallenge, fakeOrigin, raw } from "./spec-helper.js";
import { seeds } from "./support/seeds.js";

type Arguments = Partial<
  ConstructorParameters<typeof PublicKeyCredentialWithAssertion>[0] & {
    extensions: object | null;
  }
>;

describe("PublicKeyCredentialWithAssertion", () => {
  describe("#verify", () => {
    const setup = ({ extensions = null, ...options }: Arguments = {}) => {
      const origin = fakeOrigin();
      const rawChallenge = fakeChallenge();
      const client = new FakeClient(origin, { encoding: false });
      const [id, credentialPublicKey, credentialSignCount] = createCredential({ client });
      const rawId = Encoders.Base64UrlEncoder.decode(id);
      configuration().allowedOrigins = [origin];
      const { response } = client.get({ challenge: rawChallenge, signCount: 1, extensions });
      const assertionResponse = new AuthenticatorAssertionResponse({
        authenticatorData: raw(response["authenticatorData"]),
        clientDataJson: raw(response["clientDataJSON"]),
        signature: raw(response["signature"]),
      });
      const publicKeyCredential = new PublicKeyCredentialWithAssertion({
        type: "public-key",
        id,
        rawId,
        authenticatorAttachment: "platform",
        response: assertionResponse,
        ...options,
      });
      return {
        publicKeyCredential,
        assertionResponse,
        challenge: Encoders.Base64UrlEncoder.encode(rawChallenge),
        stored: {
          publicKey: Encoders.Base64UrlEncoder.encode(credentialPublicKey),
          signCount: credentialSignCount,
        },
      };
    };

    const verifying = (options: Arguments, invalidChallenge?: string | null) => () => {
      const { publicKeyCredential, challenge, stored } = setup(options);
      publicKeyCredential.verify(
        invalidChallenge === undefined ? challenge : (invalidChallenge as string),
        stored,
      );
    };

    it("works", () => {
      const { publicKeyCredential, challenge, stored } = setup();
      expect(publicKeyCredential.verify(challenge, stored)).toBeTruthy();

      expect(publicKeyCredential.id).not.toHaveLength(0);
      expect(publicKeyCredential.userHandle()).toBeNull();
      expect(publicKeyCredential.signCount()).toBe(stored.signCount + 1);
    });

    describe("when type is invalid", () => {
      describe("because it is missing", () => {
        it("fails", () => {
          expect(verifying({ type: null })).toThrow(RuntimeError);
        });
      });

      describe("because it is something else", () => {
        it("fails", () => {
          expect(verifying({ type: "password" })).toThrow(RuntimeError);
        });
      });
    });

    describe("when id is invalid", () => {
      describe("because it is missing", () => {
        it("fails", () => {
          expect(verifying({ id: null })).toThrow(RuntimeError);
        });
      });

      describe("because it is not the base64url of raw id", () => {
        it("fails", () => {
          const id = Encoders.Base64UrlEncoder.encode(concat(SecureRandom.randomBytes(16), "a"));
          expect(verifying({ id })).toThrow(RuntimeError);
        });
      });
    });

    describe("when challenge class is invalid", () => {
      it("raise error", () => {
        expect(verifying({}, null)).toThrow(PublicKeyCredential.InvalidChallengeError);
      });
    });

    describe("when challenge is invalid", () => {
      it("fails", () => {
        const challenge = Encoders.Base64UrlEncoder.encode("another challenge");
        expect(verifying({}, challenge)).toThrow(ChallengeVerificationError);
      });
    });

    describe("when clientExtensionResults", () => {
      describe("is not received", () => {
        it("works", () => {
          const { publicKeyCredential, challenge, stored } = setup({
            clientExtensionOutputs: null,
          });
          expect(publicKeyCredential.verify(challenge, stored)).toBeTruthy();

          expect(publicKeyCredential.clientExtensionOutputs).toBeNull();
        });
      });

      describe("is received", () => {
        it("works", () => {
          const { publicKeyCredential, challenge, stored } = setup({
            clientExtensionOutputs: { txAuthSimple: "Could you please verify yourself?" },
          });
          expect(publicKeyCredential.verify(challenge, stored)).toBeTruthy();

          expect(publicKeyCredential.clientExtensionOutputs).toEqual({
            txAuthSimple: "Could you please verify yourself?",
          });
        });
      });
    });

    describe("when authentication extension input", () => {
      describe("is not received", () => {
        it("works", () => {
          const { publicKeyCredential, challenge, stored } = setup({ extensions: null });
          expect(publicKeyCredential.verify(challenge, stored)).toBeTruthy();

          expect(publicKeyCredential.authenticatorExtensionOutputs()).toBeNull();
        });
      });

      describe("is received", () => {
        it("works", () => {
          const { publicKeyCredential, challenge, stored } = setup({
            extensions: { txAuthSimple: "Could you please verify yourself?" },
          });
          expect(publicKeyCredential.verify(challenge, stored)).toBeTruthy();

          expect(publicKeyCredential.authenticatorExtensionOutputs()).toEqual({
            txAuthSimple: "Could you please verify yourself?",
          });
        });
      });
    });

    describe("when verifying a migrated U2F credential", () => {
      const { storedCredential, assertion } = seeds.u2fMigration;
      const { decode } = Encoders.Base64Encoder;

      const setup = ({
        legacyU2fAppid = null,
        ...options
      }: Arguments & { legacyU2fAppid?: string | null }) => {
        configuration().allowedOrigins = [assertion.origin];
        configuration().legacyU2fAppid = legacyU2fAppid;
        const migratedCredential = new U2fMigrator(storedCredential);
        const { id: rawId, publicKey } = migratedCredential.credential();
        const { response } = assertion;
        const publicKeyCredential = new PublicKeyCredentialWithAssertion({
          type: "public-key",
          id: Encoders.Base64UrlEncoder.encode(rawId),
          rawId,
          response: new AuthenticatorAssertionResponse({
            authenticatorData: decode(response.authenticatorData),
            clientDataJson: decode(response.clientDataJson),
            signature: decode(response.signature),
          }),
          ...options,
        });
        return () =>
          publicKeyCredential.verify(assertion.challenge, {
            publicKey: Encoders.Base64UrlEncoder.encode(publicKey),
            signCount: migratedCredential.authenticatorData().signCount,
          });
      };

      describe("and appid is set in configuration file", () => {
        const legacyU2fAppid = storedCredential.appId;

        it("works", () => {
          const verify = setup({ legacyU2fAppid, clientExtensionOutputs: { appid: true } });
          expect(verify()).toBeTruthy();
        });

        describe("if appid extension output is not present", () => {
          it("fails", () => {
            expect(setup({ legacyU2fAppid })).toThrow(RpIdVerificationError);
          });
        });
      });

      describe("and appid is not set in configuration file", () => {
        it("raises an error", () => {
          expect(setup({ clientExtensionOutputs: { appid: true } })).toThrow(
            "Unspecified legacy U2F AppID",
          );
        });

        describe("if appid extension output is not present", () => {
          it("fails", () => {
            expect(setup({})).toThrow(RpIdVerificationError);
          });
        });
      });
    });

    describe("when user_presence", () => {
      describe("is not set", () => {
        it("correcly delegates its value to the response", () => {
          const { publicKeyCredential, assertionResponse, challenge, stored } = setup();
          const verify = vi.spyOn(assertionResponse, "verify").mockReturnValue(true);

          publicKeyCredential.verify(challenge, stored);

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            null,
            expect.objectContaining({ userPresence: null }),
          );
        });
      });

      describe("is set to false", () => {
        it("correcly delegates its value to the response", () => {
          const { publicKeyCredential, assertionResponse, challenge, stored } = setup();
          const verify = vi.spyOn(assertionResponse, "verify").mockReturnValue(true);

          publicKeyCredential.verify(challenge, { ...stored, userPresence: false });

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            null,
            expect.objectContaining({ userPresence: false }),
          );
        });
      });

      describe("is set to true", () => {
        it("correcly delegates its value to the response", () => {
          const { publicKeyCredential, assertionResponse, challenge, stored } = setup();
          const verify = vi.spyOn(assertionResponse, "verify").mockReturnValue(true);

          publicKeyCredential.verify(challenge, { ...stored, userPresence: true });

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            null,
            expect.objectContaining({ userPresence: true }),
          );
        });
      });
    });
  });
});
