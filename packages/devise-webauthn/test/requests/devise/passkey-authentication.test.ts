import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { WebAuthn } from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import "../../spec-helper.js";
import { Devise, type WebauthnCredentialRecord } from "../../../lib/webauthn.js";
import { Account } from "../../internal/app/models/account.js";
import { MemoryChallengeStore } from "../../support/memory-challenge-store.js";
import {
  createAccount,
  decode,
  encode,
  origin,
  randomChallenge,
  requestTest,
  translate,
} from "../../support/request-test.js";

describe("Passkey authentication flow", () => {
  const spec = requestTest();
  let user: Account;
  let client: FakeClient;
  let passkey: WebauthnCredentialRecord;
  const originalStore = Devise.Webauthn.challengeStore;

  beforeEach(async () => {
    Devise.Webauthn.challengeStore = MemoryChallengeStore;
    client = new FakeClient(origin());
    user = await createAccount();
    passkey = await createPasskeyFor(user, client);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Devise.Webauthn.challengeStore = originalStore;
    MemoryChallengeStore.reset();
  });

  function storedChallenge(): string {
    return MemoryChallengeStore.challenges.get("passkeyAuthentication")!;
  }

  async function createPasskeyFor(
    account: Account,
    fakeClient: FakeClient,
  ): Promise<WebauthnCredentialRecord> {
    await account.updateBang({ webauthn_id: WebAuthn.generateUserId() });
    const rawCredential = fakeClient.create({ challenge: randomChallenge() });
    const webauthnCredential = WebAuthn.Credential.fromCreate(rawCredential);

    return await account.passkeys.createBang({
      external_id: webauthnCredential.id,
      name: "My Passkey",
      public_key: webauthnCredential.publicKey(),
      sign_count: webauthnCredential.signCount(),
    });
  }

  function generateAssertion(
    fakeClient: FakeClient,
    {
      challenge,
      credential,
      userHandle = null,
    }: {
      challenge: string;
      credential: WebauthnCredentialRecord;
      userHandle?: Uint8Array | null;
    },
  ): ReturnType<FakeClient["get"]> {
    return fakeClient.get({
      challenge,
      allowCredentials: [credential.external_id],
      userVerified: true,
      userHandle,
    });
  }

  describe("sign-in with passkeys", () => {
    beforeEach(async () => {
      await spec.t.post(spec.t.accountPasskeyAuthenticationOptionsPath());
    });

    it("completes authentication with valid credential", async () => {
      const { t } = spec;
      await t.get(t.newAccountSessionPath());

      const assertion = generateAssertion(client, {
        challenge: storedChallenge(),
        credential: passkey,
        userHandle: decode(user.webauthn_id!),
      });

      await assertDifference(
        async () => (await passkey.reload()).sign_count,
        1,
        async () => {
          await t.post(t.accountSessionPath(), {
            params: { publicKeyCredential: JSON.stringify(assertion) },
          });

          t.assertRedirectedTo(t.rootPath());
          expect(await t.flashValue("notice")).toBe(translate("devise.sessions.signed_in"));
          expect(await t.currentAccount()).toEqual(user);
          expect(storedChallenge()).toBeUndefined();
        },
      );
    });

    it("consumes the challenge so it cannot be used twice", async () => {
      const { t } = spec;
      const assertion = generateAssertion(client, {
        challenge: storedChallenge(),
        credential: passkey,
        userHandle: decode(user.webauthn_id!),
      });
      const params = { publicKeyCredential: JSON.stringify(assertion) };

      await t.post(t.accountSessionPath(), { params });
      expect(await t.currentAccount()).toEqual(user);
      await t.delete(t.destroyAccountSessionPath());

      await t.post(t.accountSessionPath(), { params });

      expect(await t.currentAccount()).toBeNull();
    });

    it("rejects sign-in with non-existent credential", async () => {
      const { t } = spec;
      await t.get(t.newAccountSessionPath());

      const assertion = generateAssertion(client, {
        challenge: storedChallenge(),
        credential: passkey,
        userHandle: decode(user.webauthn_id!),
      });
      await passkey.destroyBang();

      await t.post(t.accountSessionPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(t.response.status).toBe(422);
      expect(t.response.body).toContain("Log in");
      expect(await t.flashValue("alert")).toBe(translate("devise.failure.passkey_not_found"));
      expect(await t.currentAccount()).toBeNull();
    });

    it("fails with invalid challenge", async () => {
      const { t } = spec;
      await t.get(t.newAccountSessionPath());

      const assertion = client.get({
        challenge: encode("invalid_challenge"),
        allowCredentials: [passkey.external_id],
        userHandle: decode(user.webauthn_id!),
      });

      await t.post(t.accountSessionPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(t.response.status).toBe(422);
      expect(t.response.body).toContain("Log in");
      expect(await t.flashValue("alert")).toBe(
        translate("devise.failure.passkey_verification_failed"),
      );
      expect(await t.currentAccount()).toBeNull();
    });

    it("rejects sign-in when userHandle is missing from the response", async () => {
      const { t } = spec;
      await t.get(t.newAccountSessionPath());

      const assertion = client.get({
        challenge: storedChallenge(),
        allowCredentials: [passkey.external_id],
        userVerified: true,
      });

      await t.post(t.accountSessionPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(t.response.status).toBe(422);
      expect(await t.flashValue("alert")).toBe(translate("devise.failure.passkey_not_found"));
      expect(await t.currentAccount()).toBeNull();
    });

    it("rejects sign-in when userHandle does not match the passkey owner", async () => {
      const { t } = spec;
      const otherUser = await createAccount({
        email: "other@example.com",
        webauthn_id: WebAuthn.generateUserId(),
      });

      await t.get(t.newAccountSessionPath());

      const assertion = client.get({
        challenge: storedChallenge(),
        allowCredentials: [passkey.external_id],
        userVerified: true,
        userHandle: decode(otherUser.webauthn_id!),
      });

      await t.post(t.accountSessionPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(t.response.status).toBe(422);
      expect(await t.flashValue("alert")).toBe(translate("devise.failure.passkey_not_found"));
      expect(await t.currentAccount()).toBeNull();
    });

    it("fails when credential param is missing", async () => {
      const { t } = spec;
      await t.post(t.accountSessionPath(), { params: {} });

      expect(t.response.status).toBe(422);
      expect(t.response.body).toContain("Log in");
      expect(await t.flashValue("alert")).toMatch(/Invalid email or password/i);
      expect(await t.currentAccount()).toBeNull();
    });
  });

  describe("a passkey sent to an endpoint that does not allow authentication", () => {
    describe("with the :session challenge store", () => {
      beforeEach(() => {
        Devise.Webauthn.challengeStore = "session";
      });

      it("does not sign in", async () => {
        const { t } = spec;
        await t.post(t.accountPasskeyAuthenticationOptionsPath());
        const assertion = generateAssertion(client, {
          challenge: (await t.sessionValue("authentication_challenge")) as string,
          credential: passkey,
          userHandle: decode(user.webauthn_id!),
        });

        await t.get(t.newAccountPasskeyPath(), {
          params: { publicKeyCredential: JSON.stringify(assertion) },
        });

        t.assertRedirectedTo(t.newAccountSessionPath());
        expect(await t.sessionValue("warden.user.account.key")).toBeNull();
      });
    });
  });

  describe("with a JSON request", () => {
    async function publicKeyCredential(): Promise<ReturnType<FakeClient["get"]>> {
      const { t } = spec;
      await t.post(t.accountPasskeyAuthenticationOptionsPath(), { as: ":json" });
      return generateAssertion(client, {
        challenge: t.json()["challenge"] as string,
        credential: passkey,
        userHandle: decode(user.webauthn_id!),
      });
    }

    it("signs in with the credential sent as a JSON object and stores the user in the session", async () => {
      const { t } = spec;
      await t.post(t.accountSessionPath(), {
        params: { publicKeyCredential: await publicKeyCredential() },
        as: ":json",
      });

      expect(t.response.status).toBe(201);
      expect(t.json()["email"]).toBe(user.email);
      expect(isPresent(await t.sessionValue("warden.user.account.key"))).toBeTruthy();
    });

    describe("when skip_session_storage includes :params_auth", () => {
      beforeEach(() => {
        vi.spyOn(
          Account as unknown as { skipSessionStorage: string[] },
          "skipSessionStorage",
          "get",
        ).mockReturnValue(["httpAuth", "paramsAuth"]);
      });

      it("signs in without storing the user in the session", async () => {
        const { t } = spec;
        await t.post(t.accountSessionPath(), {
          params: { publicKeyCredential: await publicKeyCredential() },
          as: ":json",
        });

        expect(t.response.status).toBe(201);
        expect(await t.sessionValue("warden.user.account.key")).toBeNull();
      });
    });
  });
});
