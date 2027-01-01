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
import { PasskeysController } from "../../../lib/app/controllers/devise/passkeys-controller.js";
import type { Account } from "../../internal/app/models/account.js";
import {
  createAccount,
  encode,
  origin,
  requestTest,
  translate,
} from "../../support/request-test.js";

describe("Devise::PasskeysController", () => {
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

  const count = async (): Promise<number> => (await user.passkeys.count()) as number;

  async function challenge(): Promise<string> {
    const { t } = spec;
    await t.post(t.accountPasskeyRegistrationOptionsPath(), { as: ":json" });
    return t.json()["challenge"] as string;
  }

  describe("GET #new", () => {
    describe("when user is not authenticated", () => {
      it("redirects to the sign-in page", async () => {
        const { t } = spec;
        await t.get(t.newAccountPasskeyPath());

        t.assertRedirectedTo(t.newAccountSessionPath());
      });
    });

    describe("when user is authenticated", () => {
      beforeEach(() => {
        spec.t.signIn(user, { scope: "account" });
      });

      it("renders the new template", async () => {
        const { t } = spec;
        await t.get(t.newAccountPasskeyPath());

        expect(t.response.status).toBe(200);
      });
    });
  });

  describe("POST #create", () => {
    describe("when user is authenticated", () => {
      let sessionChallenge: string;

      beforeEach(async () => {
        const { t } = spec;
        t.signIn(user, { scope: "account" });
        await t.post(t.accountPasskeyRegistrationOptionsPath());
        sessionChallenge = (await t.sessionValue("passkey_registration_challenge")) as string;
      });

      describe("with valid parameters", () => {
        it("creates a new passkey and redirects", async () => {
          const { t } = spec;
          const credential = client.create({ challenge: sessionChallenge, userVerified: true });
          await assertDifference(count, 1, async () => {
            await t.post(t.accountPasskeysPath(), {
              params: { publicKeyCredential: JSON.stringify(credential), name: "My Passkey" },
            });
          });

          t.assertRedirectedTo(t.newAccountPasskeyPath());
          expect(await t.flashValue("notice")).toBe(translate("devise.passkeys.passkey_created"));
          expect(await t.sessionValue("passkey_registration_challenge")).toBeNull();
        });

        it("stores the passkey as discoverable", async () => {
          const { t } = spec;
          const credential = client.create({ challenge: sessionChallenge, userVerified: true });
          await t.post(t.accountPasskeysPath(), {
            params: { publicKeyCredential: JSON.stringify(credential), name: "My Passkey" },
          });

          expect(await user.passkeys.last()).toMatchObject({
            discoverable: true,
            uv_initialized: true,
          });
        });
      });

      describe("with invalid credential", () => {
        it("does not create a new passkey and redirects", async () => {
          const { t } = spec;
          const invalidCredential = client.create({
            challenge: sessionChallenge,
            userVerified: false,
          });
          await assertDifference(count, 0, async () => {
            await t.post(t.accountPasskeysPath(), {
              params: {
                publicKeyCredential: JSON.stringify(invalidCredential),
                name: "My Passkey",
              },
            });
          });

          t.assertRedirectedTo(t.newAccountPasskeyPath());
          expect(await t.flashValue("alert")).toBe(
            translate("devise.failure.passkey_verification_failed"),
          );
          expect(await t.sessionValue("passkey_registration_challenge")).toBeNull();
        });
      });

      describe("with a blank name", () => {
        it("does not create a new passkey and shows the failure alert", async () => {
          const { t } = spec;
          const credential = client.create({ challenge: sessionChallenge, userVerified: true });
          await assertDifference(count, 0, async () => {
            await t.post(t.accountPasskeysPath(), {
              params: { publicKeyCredential: JSON.stringify(credential), name: "   " },
            });
          });

          t.assertRedirectedTo(t.newAccountPasskeyPath());
          expect(await t.flashValue("notice")).toBeNull();
          expect(await t.flashValue("alert")).toBe(
            translate("devise.failure.passkey_verification_failed"),
          );
        });
      });

      describe("when the credential cannot be parsed", () => {
        it("clears the challenge and redirects", async () => {
          const { t } = spec;
          await t.post(t.accountPasskeysPath(), {
            params: { publicKeyCredential: "{}", name: "My Passkey" },
          });

          t.assertRedirectedTo(t.newAccountPasskeyPath());
          expect(await t.sessionValue("passkey_registration_challenge")).toBeNull();
        });
      });
    });

    describe("when user is not authenticated", () => {
      it("redirects to the sign-in page", async () => {
        const { t } = spec;
        await t.post(t.accountPasskeysPath(), { params: { publicKeyCredential: "{}" } });

        t.assertRedirectedTo(t.newAccountSessionPath());
      });
    });

    describe("with a JSON request", () => {
      beforeEach(() => {
        spec.t.signIn(user, { scope: "account" });
      });

      it("creates a passkey and responds with 201 and no body", async () => {
        const { t } = spec;
        const publicKeyCredential = client.create({
          challenge: await challenge(),
          userVerified: true,
        });
        await assertDifference(count, 1, async () => {
          await t.post(t.accountPasskeysPath(), {
            params: { name: "My phone", publicKeyCredential },
            as: ":json",
          });
        });

        expect(t.response.status).toBe(201);
        expect(t.response.body).toBeEmpty();
      });

      it("responds with 422 and the validation errors when the name is blank", async () => {
        const { t } = spec;
        const publicKeyCredential = client.create({
          challenge: await challenge(),
          userVerified: true,
        });
        await assertNoDifference(count, null, async () => {
          await t.post(t.accountPasskeysPath(), {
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
        const credential = client.create({ challenge: encode("wrong"), userVerified: true });

        await t.post(t.accountPasskeysPath(), {
          params: { name: "My phone", publicKeyCredential: credential },
          as: ":json",
        });

        expect(t.response.status).toBe(422);
        expect(t.json()["errors"]).toEqual({
          base: [translate("devise.failure.passkey_verification_failed")],
        });
      });

      it("responds with 422 when the credential answers the security key registration options", async () => {
        const { t } = spec;
        await t.post(t.accountSecurityKeyRegistrationOptionsPath(), { as: ":json" });
        const credential = client.create({
          challenge: t.json()["challenge"] as string,
          userVerified: true,
        });

        await assertNoDifference(count, null, async () => {
          await t.post(t.accountPasskeysPath(), {
            params: { name: "My phone", publicKeyCredential: credential },
            as: ":json",
          });
        });

        expect(t.response.status).toBe(422);
        expect(t.json()["errors"]).toEqual({
          base: [translate("devise.failure.passkey_verification_failed")],
        });
      });

      it("responds with 422 and an error message when the credential has no response", async () => {
        const { t } = spec;
        await challenge();

        await t.post(t.accountPasskeysPath(), {
          params: { name: "My phone", publicKeyCredential: { type: "public-key" } },
          as: ":json",
        });

        expect(t.response.status).toBe(422);
        expect(t.json()["errors"]).toEqual({
          base: [translate("devise.failure.passkey_verification_failed")],
        });
      });

      it("responds with 422 when the credential is missing", async () => {
        const { t } = spec;
        await challenge();

        await t.post(t.accountPasskeysPath(), { params: { name: "My phone" }, as: ":json" });

        expect(t.response.status).toBe(422);
      });
    });
  });

  describe("DELETE #destroy", () => {
    describe("when user is authenticated", () => {
      let passkey: WebauthnCredentialRecord;

      beforeEach(async () => {
        passkey = await user.passkeys.createBang({
          external_id: "external-id",
          name: "My Passkey",
          public_key: "public-key",
          sign_count: 0,
        });
        spec.t.signIn(user, { scope: "account" });
      });

      it("deletes the passkey and redirects", async () => {
        const { t } = spec;
        await assertDifference(count, -1, async () => {
          await t.delete(t.accountPasskeyPath(passkey));
          expect(await t.flashValue("notice")).toBe(translate("devise.passkeys.passkey_deleted"));
          t.assertRedirectedTo(t.newAccountPasskeyPath());
        });
      });
    });

    describe("when user is not authenticated", () => {
      it("redirects to the sign-in page", async () => {
        const { t } = spec;
        await t.delete(t.accountPasskeyPath(1));

        t.assertRedirectedTo(t.newAccountSessionPath());
      });
    });

    describe("with a JSON request", () => {
      it("deletes the passkey and responds with 204", async () => {
        const { t } = spec;
        const passkey = await user.passkeys.createBang({
          external_id: "external-id",
          name: "My Passkey",
          public_key: "public-key",
          sign_count: 0,
        });
        t.signIn(user, { scope: "account" });
        await t.delete(t.accountPasskeyPath(passkey), { as: ":json" });

        expect(t.response.status).toBe(204);
        expect(await user.passkeys.reload()).toBeEmpty();
      });
    });
  });

  describe("when the app lists JSON before HTML and the client accepts any format", () => {
    beforeEach(() => {
      vi.spyOn(PasskeysController, "mimesForRespondTo", "get").mockReturnValue({
        json: {},
        html: {},
      });
      spec.t.signIn(user, { scope: "account" });
    });

    it("responds to POST #create with 201 and the passkeys page as the location", async () => {
      const { t } = spec;
      const credential = client.create({ challenge: await challenge(), userVerified: true });

      await assertDifference(count, 1, async () => {
        await t.post(t.accountPasskeysPath(), {
          params: { name: "My phone", publicKeyCredential: JSON.stringify(credential) },
          headers: { Accept: "*/*" },
        });
      });

      expect(t.response.status).toBe(201);
      expect(t.response.location).toBe(t.newAccountPasskeyPath());
    });
  });
});
