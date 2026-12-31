import "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import {
  assertDifference,
  assertNoDifference,
} from "@blazetrails/activesupport/testing/assertions";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import "../../spec-helper.js";
import { type WebauthnCredentialRecord } from "../../../lib/webauthn.js";
import { SecondFactorWebauthnCredentialsController } from "../../../lib/app/controllers/devise/second-factor-webauthn-credentials-controller.js";
import type { Account } from "../../internal/app/models/account.js";
import type { WebauthnCredential } from "../../internal/app/models/webauthn-credential.js";
import {
  createAccount,
  encode,
  origin,
  requestTest,
  translate,
} from "../../support/request-test.js";

describe("Devise::SecondFactorWebauthnCredentialsController", () => {
  const spec = requestTest();
  let user: Account;
  let client: FakeClient;

  beforeEach(async () => {
    user = await createAccount();
    client = new FakeClient(origin());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const count = async (): Promise<number> =>
    (await user.secondFactorWebauthnCredentials.count()) as number;

  async function challenge(): Promise<string> {
    const { t } = spec;
    await t.post(t.accountSecurityKeyRegistrationOptionsPath(), { as: ":json" });
    return t.json()["challenge"] as string;
  }

  describe("GET #new", () => {
    describe("when user is not authenticated", () => {
      it("redirects to the sign-in page", async () => {
        const { t } = spec;
        await t.get(t.newAccountSecondFactorWebauthnCredentialPath());

        t.assertRedirectedTo(t.newAccountSessionPath());
      });
    });

    describe("when user is authenticated", () => {
      beforeEach(() => {
        spec.t.signIn(user);
      });

      it("renders the new template", async () => {
        const { t } = spec;
        await t.get(t.newAccountSecondFactorWebauthnCredentialPath());

        expect(t.response.status).toBe(200);
      });
    });
  });

  describe("POST #create", () => {
    describe("when user is not authenticated", () => {
      it("redirects to the sign-in page", async () => {
        const { t } = spec;
        await t.post(t.accountSecondFactorWebauthnCredentialsPath());

        t.assertRedirectedTo(t.newAccountSessionPath());
      });
    });

    describe("when user is authenticated", () => {
      let sessionChallenge: string;

      beforeEach(async () => {
        const { t } = spec;
        t.signIn(user);
        await t.post(t.accountSecurityKeyRegistrationOptionsPath());
        sessionChallenge = (await t.sessionValue("security_key_registration_challenge")) as string;
      });

      describe("with valid parameters", () => {
        it("creates a new security key and redirects", async () => {
          const { t } = spec;
          const credential = client.create({ challenge: sessionChallenge, userVerified: false });
          await assertDifference(count, 1, async () => {
            await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
              params: { publicKeyCredential: JSON.stringify(credential), name: "My Security Key" },
            });
          });

          t.assertRedirectedTo(t.newAccountSecondFactorWebauthnCredentialPath());
          expect(await t.flashValue("notice")).toBe("Security Key created successfully.");
          expect(await t.sessionValue("security_key_registration_challenge")).toBeNull();
        });
      });

      describe("with invalid credential", () => {
        it("does not create a new security key and redirects", async () => {
          const { t } = spec;
          const invalidCredential = client.create({
            challenge: sessionChallenge,
            userPresent: false,
          });
          await assertDifference(count, 0, async () => {
            await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
              params: {
                publicKeyCredential: JSON.stringify(invalidCredential),
                name: "My Security Key",
              },
            });
          });

          t.assertRedirectedTo(t.newAccountSecondFactorWebauthnCredentialPath());
          expect(await t.flashValue("alert")).toBe("Webauthn credential verification failed.");
          expect(await t.sessionValue("security_key_registration_challenge")).toBeNull();
        });
      });

      describe("with a blank name", () => {
        it("does not create a new security key and shows the failure alert", async () => {
          const { t } = spec;
          const credential = client.create({ challenge: sessionChallenge, userVerified: false });
          await assertDifference(count, 0, async () => {
            await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
              params: { publicKeyCredential: JSON.stringify(credential), name: "   " },
            });
          });

          t.assertRedirectedTo(t.newAccountSecondFactorWebauthnCredentialPath());
          expect(await t.flashValue("notice")).toBeNull();
          expect(await t.flashValue("alert")).toBe(
            translate("devise.failure.webauthn_credential_verification_failed"),
          );
        });
      });

      describe("when the credential cannot be parsed", () => {
        it("clears the challenge and redirects", async () => {
          const { t } = spec;
          await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
            params: { publicKeyCredential: "{}", name: "Key" },
          });

          t.assertRedirectedTo(t.newAccountSecondFactorWebauthnCredentialPath());
          expect(await t.sessionValue("security_key_registration_challenge")).toBeNull();
        });
      });
    });

    describe("the credential properties it stores", () => {
      async function securityKey({
        userVerified = false,
        extensionResults = { credProps: { rk: true } },
      }: {
        userVerified?: boolean;
        extensionResults?: Record<string, unknown> | null;
      } = {}): Promise<WebauthnCredentialRecord> {
        const { t } = spec;
        t.signIn(user);
        await t.post(t.accountSecurityKeyRegistrationOptionsPath());
        const challenge = (await t.sessionValue("security_key_registration_challenge")) as string;
        const credential = {
          ...client.create({ challenge, userVerified }),
          clientExtensionResults: extensionResults,
        };

        await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
          params: { publicKeyCredential: JSON.stringify(credential), name: "My Security Key" },
        });
        return (await user.secondFactorWebauthnCredentials.last())!;
      }

      it("stores the rk that the browser reports as discoverable", async () => {
        expect((await securityKey()).discoverable).toBe(true);
      });

      describe("when the browser reports rk as false", () => {
        it("expect(security_key.discoverable).to be(false)", async () => {
          const extensionResults = { credProps: { rk: false } };
          expect((await securityKey({ extensionResults })).discoverable).toBe(false);
        });
      });

      describe("when the browser does not report credProps", () => {
        it("expect(security_key.discoverable).to be(false)", async () => {
          expect((await securityKey({ extensionResults: null })).discoverable).toBe(false);
        });
      });

      describe("when credProps is malformed", () => {
        it("expect(security_key.discoverable).to be(false)", async () => {
          const extensionResults = { credProps: "unknown" };
          expect((await securityKey({ extensionResults })).discoverable).toBe(false);
        });
      });

      describe("when rk is not a boolean", () => {
        it("expect(security_key.discoverable).to be(false)", async () => {
          const extensionResults = { credProps: { rk: "yes" } };
          expect((await securityKey({ extensionResults })).discoverable).toBe(false);
        });
      });

      describe("when the key verifies the user", () => {
        it("expect(security_key.uv_initialized).to be(true)", async () => {
          expect((await securityKey({ userVerified: true })).uv_initialized).toBe(true);
        });
      });

      describe("when the key does not verify the user", () => {
        it("expect(security_key.uv_initialized).to be(false)", async () => {
          expect((await securityKey()).uv_initialized).toBe(false);
        });
      });
    });

    describe("with a JSON request", () => {
      beforeEach(() => {
        spec.t.signIn(user, { scope: "account" });
      });

      it("creates a security key and responds with 201 and no body", async () => {
        const { t } = spec;
        const publicKeyCredential = client.create({ challenge: await challenge() });
        await assertDifference(count, 1, async () => {
          await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
            params: { name: "My key", publicKeyCredential },
            as: ":json",
          });
        });

        expect(t.response.status).toBe(201);
        expect(t.response.body).toBeEmpty();
      });

      it("responds with 422 and the validation errors when the name is blank", async () => {
        const { t } = spec;
        const publicKeyCredential = client.create({ challenge: await challenge() });
        await assertNoDifference(count, null, async () => {
          await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
            params: { name: "", publicKeyCredential },
            as: ":json",
          });
        });

        expect(t.response.status).toBe(422);
        expect(t.json()["errors"]).toEqual({ name: [I18n.t("errors.messages.blank")] });
      });

      it("responds with 422 and an error message when verification fails", async () => {
        const { t } = spec;
        await challenge();
        const credential = client.create({ challenge: encode("wrong") });

        await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
          params: { name: "My key", publicKeyCredential: credential },
          as: ":json",
        });

        expect(t.response.status).toBe(422);
        expect(t.json()["errors"]).toEqual({
          base: [translate("devise.failure.webauthn_credential_verification_failed")],
        });
      });

      it("responds with 422 when the credential answers the passkey registration options", async () => {
        const { t } = spec;
        await t.post(t.accountPasskeyRegistrationOptionsPath(), { as: ":json" });
        const credential = client.create({
          challenge: t.json()["challenge"] as string,
          userVerified: true,
        });

        await assertNoDifference(count, null, async () => {
          await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
            params: { name: "My key", publicKeyCredential: credential },
            as: ":json",
          });
        });

        expect(t.response.status).toBe(422);
        expect(t.json()["errors"]).toEqual({
          base: [translate("devise.failure.webauthn_credential_verification_failed")],
        });
      });

      it("responds with 422 when the credential has no response", async () => {
        const { t } = spec;
        await challenge();

        await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
          params: { name: "My key", publicKeyCredential: { type: "public-key" } },
          as: ":json",
        });

        expect(t.response.status).toBe(422);
      });
    });
  });

  describe("PATCH #update", () => {
    let securityKey: WebauthnCredentialRecord;

    async function createSecurityKey(attributes: Record<string, unknown> = {}): Promise<void> {
      securityKey = await user.secondFactorWebauthnCredentials.createBang({
        external_id: "external-id",
        name: "My Security Key",
        public_key: "public-key",
        sign_count: 0,
        authentication_factor: "second_factor",
        discoverable: true,
        uv_initialized: true,
        ...attributes,
      });
    }

    const authenticationFactor = async (): Promise<string | null> =>
      (await securityKey.reload()).authentication_factor;

    describe("when user is not authenticated", () => {
      it("redirects to the sign-in page", async () => {
        const { t } = spec;
        await createSecurityKey();
        await t.patch(t.accountSecondFactorWebauthnCredentialPath(securityKey));

        t.assertRedirectedTo(t.newAccountSessionPath());
      });
    });

    describe("when user is authenticated", () => {
      beforeEach(() => {
        spec.t.signIn(user, { scope: "account" });
      });

      it("promotes the security key, sets a notice and redirects", async () => {
        const { t } = spec;
        await createSecurityKey();
        await t.patch(t.accountSecondFactorWebauthnCredentialPath(securityKey));

        t.assertRedirectedTo(t.newAccountSecondFactorWebauthnCredentialPath());
        expect(await t.flashValue("notice")).toBe(
          translate("devise.second_factor_webauthn_credentials.security_key_promoted"),
        );

        expect(await authenticationFactor()).toBe("first_factor");
      });

      describe("when the security key is not discoverable", () => {
        it("does not promote it, sets an alert and redirects", async () => {
          const { t } = spec;
          await createSecurityKey({ discoverable: false });
          await t.patch(t.accountSecondFactorWebauthnCredentialPath(securityKey));

          t.assertRedirectedTo(t.newAccountSecondFactorWebauthnCredentialPath());
          expect(await t.flashValue("alert")).toBe(
            translate("devise.failure.security_key_promotion_failed"),
          );
          expect(
            ((await securityKey.reload()) as WebauthnCredential).isSecondFactor(),
          ).toBeTruthy();
        });
      });

      describe("when the security key did not verify the user when it was added", () => {
        it("does not promote it", async () => {
          const { t } = spec;
          await createSecurityKey({ uv_initialized: false });
          await t.patch(t.accountSecondFactorWebauthnCredentialPath(securityKey));

          expect(
            ((await securityKey.reload()) as WebauthnCredential).isSecondFactor(),
          ).toBeTruthy();
        });
      });
    });

    describe("with a JSON request", () => {
      beforeEach(() => {
        spec.t.signIn(user, { scope: "account" });
      });

      it("promotes the security key and responds with 204", async () => {
        const { t } = spec;
        await createSecurityKey();
        await t.patch(t.accountSecondFactorWebauthnCredentialPath(securityKey), { as: ":json" });

        expect(t.response.status).toBe(204);
        expect(((await securityKey.reload()) as WebauthnCredential).isFirstFactor()).toBeTruthy();
      });

      describe("when the security key is not discoverable", () => {
        it("responds with 422 and an error message", async () => {
          const { t } = spec;
          await createSecurityKey({ discoverable: false });
          await t.patch(t.accountSecondFactorWebauthnCredentialPath(securityKey), { as: ":json" });

          expect(t.response.status).toBe(422);
          expect(t.json()["errors"]).toEqual({
            base: [translate("devise.failure.security_key_promotion_failed")],
          });
          expect(
            ((await securityKey.reload()) as WebauthnCredential).isSecondFactor(),
          ).toBeTruthy();
        });
      });

      describe("when the security key did not verify the user when it was added", () => {
        it("responds with 422 and an error message", async () => {
          const { t } = spec;
          await createSecurityKey({ uv_initialized: false });
          await t.patch(t.accountSecondFactorWebauthnCredentialPath(securityKey), { as: ":json" });

          expect(t.response.status).toBe(422);
          expect(t.json()["errors"]).toEqual({
            base: [translate("devise.failure.security_key_promotion_failed")],
          });
          expect(
            ((await securityKey.reload()) as WebauthnCredential).isSecondFactor(),
          ).toBeTruthy();
        });
      });
    });
  });

  describe("DELETE #destroy", () => {
    describe("when user is not authenticated", () => {
      it("redirects to the sign-in page", async () => {
        const { t } = spec;
        await t.delete(t.accountSecondFactorWebauthnCredentialPath(1));

        t.assertRedirectedTo(t.newAccountSessionPath());
      });
    });

    describe("when user is authenticated", () => {
      let securityKey: WebauthnCredentialRecord;

      beforeEach(async () => {
        securityKey = await user.secondFactorWebauthnCredentials.createBang({
          external_id: "external-id",
          name: "My Passkey",
          public_key: "public-key",
          sign_count: 0,
        });
        spec.t.signIn(user, { scope: "account" });
      });

      it("deletes the security key and redirects", async () => {
        const { t } = spec;
        await assertDifference(count, -1, async () => {
          await t.delete(t.accountSecondFactorWebauthnCredentialPath(securityKey));
          expect(await t.flashValue("notice")).toBe(
            translate("devise.second_factor_webauthn_credentials.security_key_deleted"),
          );
          t.assertRedirectedTo(t.newAccountSecondFactorWebauthnCredentialPath());
        });
      });
    });

    describe("with a JSON request", () => {
      it("deletes the security key and responds with 204", async () => {
        const { t } = spec;
        const securityKey = await user.secondFactorWebauthnCredentials.createBang({
          external_id: "external-id",
          name: "My Key",
          public_key: "public-key",
          sign_count: 0,
        });
        t.signIn(user, { scope: "account" });
        await t.delete(t.accountSecondFactorWebauthnCredentialPath(securityKey), { as: ":json" });

        expect(t.response.status).toBe(204);
        expect(await user.secondFactorWebauthnCredentials.reload()).toBeEmpty();
      });
    });
  });

  describe("when the app lists JSON before HTML and the client accepts any format", () => {
    beforeEach(() => {
      vi.spyOn(
        SecondFactorWebauthnCredentialsController,
        "mimesForRespondTo",
        "get",
      ).mockReturnValue({
        json: {},
        html: {},
      });
      spec.t.signIn(user, { scope: "account" });
    });

    it("responds to POST #create with 201 and the security keys page as the location", async () => {
      const { t } = spec;
      const credential = client.create({ challenge: await challenge() });

      await assertDifference(count, 1, async () => {
        await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
          params: { name: "My key", publicKeyCredential: JSON.stringify(credential) },
          headers: { Accept: "*/*" },
        });
      });

      expect(t.response.status).toBe(201);
      expect(t.response.location).toBe(t.newAccountSecondFactorWebauthnCredentialPath());
    });
  });
});
