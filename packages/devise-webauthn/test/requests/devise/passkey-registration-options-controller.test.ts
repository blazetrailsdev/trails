import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import { WebAuthn } from "@blazetrails/webauthn";
import "../../spec-helper.js";
import type { Account } from "../../internal/app/models/account.js";
import { createAccount, requestTest } from "../../support/request-test.js";

describe("Devise::PasskeyRegistrationOptionsController", () => {
  const spec = requestTest();
  let user: Account;

  beforeEach(async () => {
    user = await createAccount();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("POST #create", () => {
    describe("when user is not authenticated", () => {
      it("redirects to the sign-in page", async () => {
        const { t } = spec;
        await t.post(t.accountPasskeyRegistrationOptionsPath());
        t.assertRedirectedTo(t.newAccountSessionPath());
      });
    });

    describe("when user is authenticated", () => {
      beforeEach(() => {
        spec.t.signIn(user, { scope: "account" });
      });

      it("returns webauthn create options as json and stores the challenge in session", async () => {
        const { t } = spec;
        await t.post(t.accountPasskeyRegistrationOptionsPath());

        expect(t.response.status).toBe(200);

        const json = t.json();
        expect(isPresent(json["challenge"])).toBeTruthy();

        expect(await t.sessionValue("passkey_registration_challenge")).toBe(json["challenge"]);
      });

      it("names the user after the model's webauthn_user_name", async () => {
        const { t } = spec;
        vi.spyOn(user, "webauthnUserName").mockReturnValue("ana");

        await t.post(t.accountPasskeyRegistrationOptionsPath());

        expect((t.json()["user"] as { name: string }).name).toBe("ana");
      });

      it("generates a new challenge on each request", async () => {
        const { t } = spec;
        await t.post(t.accountPasskeyRegistrationOptionsPath());
        const firstChallenge = await t.sessionValue("passkey_registration_challenge");

        await t.post(t.accountPasskeyRegistrationOptionsPath());
        const secondChallenge = await t.sessionValue("passkey_registration_challenge");

        expect(isPresent(firstChallenge)).toBeTruthy();
        expect(isPresent(secondChallenge)).toBeTruthy();
        expect(secondChallenge).not.toBe(firstChallenge);
      });

      it("generates and persists a webauthn_id for a user without one", async () => {
        const { t } = spec;
        await expect(() => t.post(t.accountPasskeyRegistrationOptionsPath())).toChange(
          async () => (await user.reload()).webauthn_id,
          { from: null },
        );

        expect((t.json()["user"] as { id: string }).id).toBe(user.webauthn_id);
      });

      it("does not replace an existing webauthn_id", async () => {
        const { t } = spec;
        await user.updateBang({ webauthn_id: WebAuthn.generateUserId() });

        await expect(() => t.post(t.accountPasskeyRegistrationOptionsPath())).not.toChange(
          async () => (await user.reload()).webauthn_id,
        );
      });
    });
  });
});
