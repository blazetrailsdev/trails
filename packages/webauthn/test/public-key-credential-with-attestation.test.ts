import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeClient } from "../lib/fake-client.js";
import {
  AuthenticatorAttestationResponse,
  ChallengeVerificationError,
  configuration,
  Encoders,
  PublicKeyCredential,
  PublicKeyCredentialWithAttestation,
} from "../lib/index.js";
import { fakeChallenge, fakeOrigin, raw } from "./spec-helper.js";

type Arguments = Partial<
  ConstructorParameters<typeof PublicKeyCredentialWithAttestation>[0] & {
    extensions: object | null;
  }
>;

describe("PublicKeyCredentialWithAttestation", () => {
  describe("#verify", () => {
    const origin = fakeOrigin();

    beforeEach(() => {
      configuration().allowedOrigins = [origin];
    });

    const setup = ({ extensions = null, ...options }: Arguments = {}) => {
      const rawChallenge = fakeChallenge();
      const client = new FakeClient(origin, { encoding: false });
      const { response } = client.create({ challenge: rawChallenge, extensions });
      const attestationResponse = new AuthenticatorAttestationResponse({
        attestationObject: raw(response["attestationObject"]),
        clientDataJson: raw(response["clientDataJSON"]),
      });
      const rawId = SecureRandom.randomBytes(16);
      const publicKeyCredential = new PublicKeyCredentialWithAttestation({
        type: "public-key",
        id: Encoders.Base64UrlEncoder.encode(rawId),
        rawId,
        authenticatorAttachment: "platform",
        response: attestationResponse,
        ...options,
      });
      return {
        publicKeyCredential,
        attestationResponse,
        challenge: Encoders.Base64UrlEncoder.encode(rawChallenge),
      };
    };

    const verifying = (options: Arguments, invalidChallenge?: string | null) => () => {
      const { publicKeyCredential, challenge } = setup(options);
      publicKeyCredential.verify(
        invalidChallenge === undefined ? challenge : (invalidChallenge as string),
      );
    };

    it("works", () => {
      const { publicKeyCredential, challenge } = setup();
      expect(publicKeyCredential.verify(challenge)).toBeTruthy();

      expect(publicKeyCredential.id).not.toHaveLength(0);
      expect(publicKeyCredential.publicKey()).not.toHaveLength(0);
      expect(publicKeyCredential.signCount()).toBe(0);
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

    describe("when challenge value is invalid", () => {
      it("fails", () => {
        const challenge = Encoders.Base64UrlEncoder.encode("another challenge");
        expect(verifying({}, challenge)).toThrow(ChallengeVerificationError);
      });
    });

    describe("when clientExtensionResults", () => {
      describe("are not received", () => {
        it("works", () => {
          const { publicKeyCredential, challenge } = setup({ clientExtensionOutputs: null });
          expect(publicKeyCredential.verify(challenge)).toBeTruthy();

          expect(publicKeyCredential.clientExtensionOutputs).toBeNull();
        });
      });

      describe("are received", () => {
        it("works", () => {
          const { publicKeyCredential, challenge } = setup({
            clientExtensionOutputs: { appid: "true" },
          });
          expect(publicKeyCredential.verify(challenge)).toBeTruthy();

          expect(publicKeyCredential.clientExtensionOutputs).toEqual({ appid: "true" });
        });
      });
    });

    describe("when authentication extension input", () => {
      describe("is not received", () => {
        it("works", () => {
          const { publicKeyCredential, challenge } = setup({ extensions: null });
          expect(publicKeyCredential.verify(challenge)).toBeTruthy();

          expect(publicKeyCredential.authenticatorExtensionOutputs()).toBeNull();
        });
      });

      describe("is received", () => {
        it("works", () => {
          const { publicKeyCredential, challenge } = setup({
            extensions: { txAuthSimple: "Could you please verify yourself?" },
          });
          expect(publicKeyCredential.verify(challenge)).toBeTruthy();

          expect(publicKeyCredential.authenticatorExtensionOutputs()).toEqual({
            txAuthSimple: "Could you please verify yourself?",
          });
        });
      });
    });

    describe("when user_presence", () => {
      describe("is not set", () => {
        it("correcly delegates its value to the response", () => {
          const { publicKeyCredential, attestationResponse, challenge } = setup();
          const verify = vi.spyOn(attestationResponse, "verify").mockReturnValue(true);

          publicKeyCredential.verify(challenge);

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            null,
            expect.objectContaining({ userPresence: null }),
          );
        });
      });

      describe("is set to false", () => {
        it("correcly delegates its value to the response", () => {
          const { publicKeyCredential, attestationResponse, challenge } = setup();
          const verify = vi.spyOn(attestationResponse, "verify").mockReturnValue(true);

          publicKeyCredential.verify(challenge, { userPresence: false });

          expect(verify).toHaveBeenCalledWith(
            expect.anything(),
            null,
            expect.objectContaining({ userPresence: false }),
          );
        });
      });

      describe("is set to true", () => {
        it("correcly delegates its value to the response", () => {
          const { publicKeyCredential, attestationResponse, challenge } = setup();
          const verify = vi.spyOn(attestationResponse, "verify").mockReturnValue(true);

          publicKeyCredential.verify(challenge, { userPresence: true });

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
