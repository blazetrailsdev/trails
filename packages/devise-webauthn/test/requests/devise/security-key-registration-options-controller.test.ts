import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import { WebAuthn } from "@blazetrails/webauthn";
import "../../spec-helper.js";
import type { Account } from "../../internal/app/models/account.js";
import { createAccount, requestTest } from "../../support/request-test.js";

describe("Devise::SecurityKeyRegistrationOptionsController", () => {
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
        await t.post(t.accountSecurityKeyRegistrationOptionsPath());
        t.assertRedirectedTo(t.newAccountSessionPath());
      });
    });

    describe("when user is authenticated", () => {
      beforeEach(() => {
        spec.t.signIn(user, { scope: "account" });
      });

      it("stores the challenge in session and returns it as json", async () => {
        const { t } = spec;
        await t.post(t.accountSecurityKeyRegistrationOptionsPath());

        expect(t.response.status).toBe(200);

        const json = t.json();
        expect(isPresent(json["challenge"])).toBeTruthy();

        expect(await t.sessionValue("security_key_registration_challenge")).toBe(json["challenge"]);
      });

      it("sets the credProps extension to true", async () => {
        const { t } = spec;
        await t.post(t.accountSecurityKeyRegistrationOptionsPath());

        expect(t.json()["extensions"]).toEqual({ credProps: true });
      });

      it("sets user_verification to 'preferred'", async () => {
        const { t } = spec;
        await t.post(t.accountSecurityKeyRegistrationOptionsPath());

        expect(
          (t.json()["authenticatorSelection"] as { userVerification: string }).userVerification,
        ).toBe("preferred");
      });

      it("names the user after the model's webauthn_user_name", async () => {
        const { t } = spec;
        vi.spyOn(user, "webauthnUserName").mockReturnValue("ana");

        await t.post(t.accountSecurityKeyRegistrationOptionsPath());

        expect((t.json()["user"] as { name: string }).name).toBe("ana");
      });

      it("generates a new challenge on each request", async () => {
        const { t } = spec;
        await t.post(t.accountSecurityKeyRegistrationOptionsPath());
        const firstChallenge = await t.sessionValue("security_key_registration_challenge");

        await t.post(t.accountSecurityKeyRegistrationOptionsPath());
        const secondChallenge = await t.sessionValue("security_key_registration_challenge");

        expect(isPresent(firstChallenge)).toBeTruthy();
        expect(secondChallenge).not.toBe(firstChallenge);
      });

      it("generates and persists a webauthn_id for a user without one", async () => {
        const { t } = spec;
        await expect(() => t.post(t.accountSecurityKeyRegistrationOptionsPath())).toChange(
          async () => (await user.reload()).webauthn_id,
          { from: null },
        );

        expect((t.json()["user"] as { id: string }).id).toBe(user.webauthn_id);
      });

      it("does not replace an existing webauthn_id", async () => {
        const { t } = spec;
        await user.updateBang({ webauthn_id: WebAuthn.generateUserId() });

        await expect(() => t.post(t.accountSecurityKeyRegistrationOptionsPath())).not.toChange(
          async () => (await user.reload()).webauthn_id,
        );
      });
    });
  });
});
