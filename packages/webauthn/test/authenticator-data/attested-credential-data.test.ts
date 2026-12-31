import { CBOR } from "@blazetrails/cbor";
import { pack } from "@blazetrails/ruby-compat/array";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { concat } from "@blazetrails/tpm-key-attestation/bin-data";
import { describe, expect, it } from "vitest";
import { AuthenticatorData, COSE } from "../../lib/index.js";
import { bytes, fakeCoseCredentialKey } from "../spec-helper.js";

const { AttestedCredentialData } = AuthenticatorData;

describe("WebAuthn::AuthenticatorData::AttestedCredentialData", () => {
  const coseKeyData = fakeCoseCredentialKey();

  const rawAttestedCredentialData = ({
    aaguid = SecureRandom.randomBytes(16),
    id = SecureRandom.randomBytes(16),
    publicKey = coseKeyData,
  }: { aaguid?: Uint8Array; id?: Uint8Array; publicKey?: Uint8Array } = {}) =>
    concat(aaguid, pack([id.length], "n*"), id, publicKey);

  describe("#valid?", () => {
    it("returns false if public key is missing", () => {
      const rawData = rawAttestedCredentialData({ publicKey: CBOR.encode("") });

      const attestedCredentialData = AttestedCredentialData.deserialize(rawData);

      expect(() => attestedCredentialData.isValid()).toThrow(COSE.UnknownKeyType);
      expect(() => attestedCredentialData.credential()).toThrow(COSE.UnknownKeyType);
    });

    it("returns false if public key doesn't contain the alg parameter", () => {
      const rawData = rawAttestedCredentialData({
        publicKey: fakeCoseCredentialKey({ algorithm: null }),
      });

      const attestedCredentialData = AttestedCredentialData.deserialize(rawData);

      expect(attestedCredentialData.isValid()).toBeFalsy();
      expect(attestedCredentialData.credential()).toBe(null);
    });

    it("returns true if all data is present", () => {
      const rawData = rawAttestedCredentialData({ id: bytes("this-is-a-credential-id") });
      const attestedCredentialData = AttestedCredentialData.deserialize(rawData);

      expect(attestedCredentialData.isValid()).toBeTruthy();
      expect(attestedCredentialData.credential()!.id).toEqual(bytes("this-is-a-credential-id"));
      expect(attestedCredentialData.credential()!.publicKey).toEqual(coseKeyData);
    });
  });
});
