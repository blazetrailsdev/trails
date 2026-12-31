import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { None } from "../../lib/attestation-statement/none.js";
import { FakeAuthenticator } from "../../lib/fake-authenticator.js";
import { AuthenticatorData, configuration } from "../../lib/index.js";
import "../spec-helper.js";

describe("none attestation", () => {
  const authenticatorData = AuthenticatorData.deserialize(
    new FakeAuthenticator.AuthenticatorData({
      rpIdHash: OpenSSL.Digest.digest("SHA256", "localhost"),
      aaguid: new Uint8Array(16),
    }).serialize(),
  );
  const isValid = (statement: unknown) =>
    new None(statement as object).isValid(authenticatorData, null);

  describe("#valid?", () => {
    it("returns true if the statement is an empty map", () => {
      expect(isValid({})).toBeTruthy();
    });

    it("returns attestation info", () => {
      expect(isValid({})).toEqual(["None", null]);
    });

    it("returns false if the statement is something else", () => {
      expect(isValid(null)).toBeFalsy();
      expect(isValid("")).toBeFalsy();
      expect(isValid([])).toBeFalsy();
      expect(isValid({ a: "b" })).toBeFalsy();
    });

    it("returns false if None is not among the acceptable attestation types", () => {
      configuration().acceptableAttestationTypes = ["AttCA"];

      expect(isValid({})).toBeFalsy();
    });
  });
});
