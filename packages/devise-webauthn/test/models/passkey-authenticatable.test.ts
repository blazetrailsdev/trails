import { describe, expect, it } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import { WebAuthn } from "@blazetrails/webauthn";
import "../spec-helper.js";
import { Account } from "../internal/app/models/account.js";
import { WebauthnCredential } from "../internal/app/models/webauthn-credential.js";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";

describe("Devise::Models::PasskeyAuthenticatable", () => {
  fixtures({});

  const createUser = async (attributes: Record<string, unknown> = {}): Promise<Account> =>
    (await Account.createBang({
      email: "user@example.com",
      password: "password",
      passwordConfirmation: "password",
      ...attributes,
    })) as Account;

  describe("#ensure_webauthn_id!", () => {
    it("does not generate a webauthn_id on create", async () => {
      const user = await createUser();
      expect(user.webauthn_id).toBeNull();
    });

    it("generates and persists a webauthn_id when missing", async () => {
      const user = await createUser();

      const webauthnId = await user.ensureWebauthnIdBang();

      expect(isPresent(webauthnId)).toBeTruthy();
      expect((await user.reload()).webauthn_id).toBe(webauthnId);
    });

    it("does not replace an existing webauthn_id", async () => {
      const user = await createUser({ webauthn_id: "custom" });

      expect(await user.ensureWebauthnIdBang()).toBe("custom");
      expect((await user.reload()).webauthn_id).toBe("custom");
    });
  });

  describe("associations", () => {
    it("has many passkeys", async () => {
      const user = await createUser({ email: "user2@example.com" });
      const passkey = await WebauthnCredential.createBang({
        account: user,
        external_id: "ext",
        public_key: "pk",
        name: "My Passkey",
        authentication_factor: "first_factor",
        sign_count: 0,
      });
      expect(await user.passkeys.toArray()).toEqual([passkey]);
    });
  });

  describe("validations", () => {
    it("validates uniqueness of webauthn_id", async () => {
      const existing = await createUser({
        email: "existing@example.com",
        webauthn_id: WebAuthn.generateUserId(),
      });
      const user = new Account({ email: "new@example.com", webauthn_id: existing.webauthn_id });
      expect(await user.isValid()).toBeFalsy();
      expect(user.errors.get("webauthn_id")).toContain("has already been taken");
    });
  });
});
