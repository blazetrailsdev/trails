import { CBOR } from "@blazetrails/cbor";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { describe, expect, it } from "vitest";
import { FakeAuthenticator } from "../lib/fake-authenticator.js";
import { AuthenticatorData } from "../lib/index.js";
import "./spec-helper.js";

describe("WebAuthn::AuthenticatorData", () => {
  const rpIdHash = Uint8Array.from(OpenSSL.Digest.digest("SHA256", "localhost"));
  const signCount = 42;
  const serializedAuthenticatorData = (options: object = {}) =>
    new FakeAuthenticator.AuthenticatorData({
      rpIdHash,
      signCount,
      userPresent: true,
      userVerified: false,
      backupEligibility: false,
      backupState: false,
      ...options,
    }).serialize();

  const authenticatorData = (options: object = {}) =>
    AuthenticatorData.deserialize(serializedAuthenticatorData(options));

  describe("#valid?", () => {
    it("returns true", () => {
      expect(authenticatorData().isValid()).toBeTruthy();
    });

    it("returns false if leftover bytes", () => {
      const data = serializedAuthenticatorData({ extensions: null });

      const authenticatorData = AuthenticatorData.deserialize(
        concat(data, CBOR.encode({ k: "v" })),
      );

      expect(authenticatorData.isValid()).toBeFalsy();
    });
  });

  describe("#rp_id_hash", () => {
    it("is expected to eq(rp_id_hash)", () => {
      expect(authenticatorData().rpIdHash).toEqual(rpIdHash);
    });
  });

  describe("#sign_count", () => {
    it("is expected to eq(42)", () => {
      expect(authenticatorData().signCount).toBe(42);
    });
  });

  describe("#user_present?", () => {
    describe("when UP flag is set", () => {
      it("is expected to be_truthy", () => {
        expect(authenticatorData({ userPresent: true }).isUserPresent()).toBeTruthy();
      });
    });

    describe("when UP flag is not set", () => {
      it("is expected to be_falsy", () => {
        expect(authenticatorData({ userPresent: false }).isUserPresent()).toBeFalsy();
      });
    });
  });

  describe("#user_verified?", () => {
    describe("when UV flag is set", () => {
      it("is expected to be_truthy", () => {
        expect(authenticatorData({ userVerified: true }).isUserVerified()).toBeTruthy();
      });
    });

    describe("when UV flag is not set", () => {
      it("is expected to be_falsy", () => {
        expect(authenticatorData({ userVerified: false }).isUserVerified()).toBeFalsy();
      });
    });
  });

  describe("#user_flagged?", () => {
    describe("when both UP and UV flag are set", () => {
      it("is expected to be_truthy", () => {
        const options = { userPresent: true, userVerified: true };
        expect(authenticatorData(options).isUserFlagged()).toBeTruthy();
      });
    });

    describe("when only UP is set", () => {
      it("is expected to be_truthy", () => {
        const options = { userPresent: true, userVerified: false };
        expect(authenticatorData(options).isUserFlagged()).toBeTruthy();
      });
    });

    describe("when only UV flag is set", () => {
      it("is expected to be_truthy", () => {
        const options = { userPresent: false, userVerified: true };
        expect(authenticatorData(options).isUserFlagged()).toBeTruthy();
      });
    });

    describe("when both UP and UV flag are not set", () => {
      it("is expected to be_falsy", () => {
        const options = { userPresent: false, userVerified: false };
        expect(authenticatorData(options).isUserFlagged()).toBeFalsy();
      });
    });
  });

  describe("#credential_backup_eligible?", () => {
    describe("when BE flag is set", () => {
      it("is expected to be_truthy", () => {
        expect(
          authenticatorData({ backupEligibility: true }).isCredentialBackupEligible(),
        ).toBeTruthy();
      });
    });

    describe("when BE flag is not set", () => {
      it("is expected to be_falsy", () => {
        expect(
          authenticatorData({ backupEligibility: false }).isCredentialBackupEligible(),
        ).toBeFalsy();
      });
    });
  });

  describe("#credential_backed_up?", () => {
    describe("when BS flag is set", () => {
      it("is expected to be_truthy", () => {
        expect(authenticatorData({ backupState: true }).isCredentialBackedUp()).toBeTruthy();
      });
    });

    describe("when BS flag is not set", () => {
      it("is expected to be_falsy", () => {
        expect(authenticatorData({ backupState: false }).isCredentialBackedUp()).toBeFalsy();
      });
    });
  });
});
