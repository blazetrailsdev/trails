import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import { MemoryStore } from "@blazetrails/activesupport/cache/memory-store";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { CGI } from "@blazetrails/ruby-compat/cgi";
import { WebAuthn } from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import "../../spec-helper.js";
import { Devise, type WebauthnCredentialRecord } from "../../../lib/webauthn.js";
import { Account } from "../../internal/app/models/account.js";
import {
  createAccount,
  decode,
  encode,
  origin,
  PASSWORD,
  randomChallenge,
  requestTest,
  translate,
} from "../../support/request-test.js";

describe("Two-Factor authentication flow", () => {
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

  async function createSecurityKeyFor(
    account: Account,
    fakeClient: FakeClient,
  ): Promise<WebauthnCredentialRecord> {
    await account.updateBang({ webauthn_id: WebAuthn.generateUserId() });

    const creationOptions = WebAuthn.Credential.optionsForCreate({
      user: { id: account.webauthn_id!, name: account.email },
    });

    const rawCredential = fakeClient.create({ challenge: creationOptions.challenge() });
    const webauthnCredential = WebAuthn.Credential.fromCreate(rawCredential);

    return await account.secondFactorWebauthnCredentials.createBang({
      external_id: webauthnCredential.id,
      name: "Test Security Key",
      public_key: webauthnCredential.publicKey(),
      sign_count: webauthnCredential.signCount(),
    });
  }

  async function pendingSignInId(): Promise<unknown> {
    const token = await spec.t.sessionValue("two_factor_token");
    return Devise.Webauthn.TwoFactorToken!.read(token, { scope: "account" })?.id ?? null;
  }

  function generateAssertion(
    fakeClient: FakeClient,
    { challenge, credential }: { challenge: string; credential: WebauthnCredentialRecord },
  ): ReturnType<FakeClient["get"]> {
    return fakeClient.get({ challenge, allowCredentials: [credential.external_id] });
  }

  async function twoFactorChallenge(): Promise<string> {
    return (await spec.t.sessionValue("two_factor_authentication_challenge")) as string;
  }

  async function signInWithPassword(options: Record<string, unknown> = {}): Promise<void> {
    const { t } = spec;
    await t.post(t.accountSessionPath(), {
      params: { account: { email: user.email, password: PASSWORD } },
      ...options,
    });
  }

  describe("sign-in with 2FA enabled", () => {
    let securityKey: WebauthnCredentialRecord;

    beforeEach(async () => {
      securityKey = await createSecurityKeyFor(user, client);
    });

    it("completes authentication with valid password and valid credential", async () => {
      const { t } = spec;
      await signInWithPassword();

      t.assertRedirectedTo(t.newAccountTwoFactorAuthenticationPath());

      await t.followRedirectBang();

      expect(t.response.status).toBe(200);
      expect(await t.flashValue("notice")).toBe(translate("devise.failure.two_factor_required"));
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());
      expect(await pendingSignInId()).toBe(user.id);
      expect(await twoFactorChallenge()).not.toBeNull();

      const assertion = generateAssertion(client, {
        challenge: await twoFactorChallenge(),
        credential: securityKey,
      });

      await assertDifference(
        async () => (await securityKey.reload()).sign_count,
        1,
        async () => {
          await t.post(t.accountTwoFactorAuthenticationPath(), {
            params: { publicKeyCredential: JSON.stringify(assertion) },
          });

          t.assertRedirectedTo(t.rootPath());
          expect(await t.flashValue("notice")).toBe(translate("devise.sessions.signed_in"));
          expect(await t.currentAccount()).toEqual(user);
          expect(await twoFactorChallenge()).toBeNull();
          expect(await t.sessionValue("two_factor_token")).toBeNull();
        },
      );
    });

    it("rejects sign-in with invalid password", async () => {
      const { t } = spec;
      await t.post(t.accountSessionPath(), {
        params: { account: { email: user.email, password: "wrong password" } },
      });

      expect(t.response.status).toBe(422);
      expect(await t.sessionValue("two_factor_token")).toBeNull();
      expect(await twoFactorChallenge()).toBeNull();
    });

    it("rejects 2FA with non-existent credential", async () => {
      const { t } = spec;
      await signInWithPassword();

      t.assertRedirectedTo(t.newAccountTwoFactorAuthenticationPath());

      await t.followRedirectBang();

      expect(t.response.status).toBe(200);
      expect(await t.flashValue("notice")).toContain(
        translate("devise.failure.two_factor_required"),
      );
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());
      expect(await pendingSignInId()).toBe(user.id);
      expect(await twoFactorChallenge()).not.toBeNull();

      const assertion = generateAssertion(client, {
        challenge: await twoFactorChallenge(),
        credential: securityKey,
      });
      await securityKey.destroyBang();

      await t.post(t.accountTwoFactorAuthenticationPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(t.response.status).toBe(422);
      expect(t.response.body).toContain("Use security key");
      expect(await t.flashValue("alert")).toBe(
        translate("devise.failure.webauthn_credential_not_found"),
      );
      expect(await t.currentAccount()).toBeNull();
    });

    it("rejects 2FA with invalid challenge", async () => {
      const { t } = spec;
      await signInWithPassword();

      t.assertRedirectedTo(t.newAccountTwoFactorAuthenticationPath());

      await t.followRedirectBang();

      expect(t.response.status).toBe(200);
      expect(await t.flashValue("notice")).toContain(
        translate("devise.failure.two_factor_required"),
      );
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());
      expect(await pendingSignInId()).toBe(user.id);
      expect(await twoFactorChallenge()).not.toBeNull();

      const assertion = client.get({
        challenge: encode("invalid_challenge"),
        allowCredentials: [securityKey.external_id],
      });

      await t.post(t.accountTwoFactorAuthenticationPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(t.response.status).toBe(422);
      expect(t.response.body).toContain("Use security key");
      expect(await t.flashValue("alert")).toBe(
        translate("devise.failure.webauthn_credential_verification_failed"),
      );
      expect(await t.currentAccount()).toBeNull();
    });

    it("rejects 2FA with credential from different user", async () => {
      const { t } = spec;
      const otherUser = await createAccount({ email: "other@example.com" });
      const otherCredential = await createSecurityKeyFor(otherUser, client);

      await signInWithPassword();

      t.assertRedirectedTo(t.newAccountTwoFactorAuthenticationPath());

      await t.followRedirectBang();

      expect(t.response.status).toBe(200);
      expect(await t.flashValue("notice")).toContain(
        translate("devise.failure.two_factor_required"),
      );
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());
      expect(await pendingSignInId()).toBe(user.id);
      expect(await twoFactorChallenge()).not.toBeNull();

      const assertion = client.get({
        challenge: await twoFactorChallenge(),
        allowCredentials: [otherCredential.external_id],
      });

      await t.post(t.accountTwoFactorAuthenticationPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(t.response.status).toBe(422);
      expect(t.response.body).toContain("Use security key");
      expect(await t.flashValue("alert")).toBe(
        translate("devise.failure.webauthn_credential_not_found"),
      );
      expect(await t.currentAccount()).toBeNull();
    });

    it("completes authentication when userHandle matches the authenticated user", async () => {
      const { t } = spec;
      await signInWithPassword();

      t.assertRedirectedTo(t.newAccountTwoFactorAuthenticationPath());

      await t.followRedirectBang();

      expect(t.response.status).toBe(200);
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());

      const assertion = client.get({
        challenge: await twoFactorChallenge(),
        allowCredentials: [securityKey.external_id],
        userHandle: decode(user.webauthn_id!),
      });

      await assertDifference(
        async () => (await securityKey.reload()).sign_count,
        1,
        async () => {
          await t.post(t.accountTwoFactorAuthenticationPath(), {
            params: { publicKeyCredential: JSON.stringify(assertion) },
          });

          t.assertRedirectedTo(t.rootPath());
          expect(await t.currentAccount()).toEqual(user);
        },
      );
    });

    it("rejects 2FA when userHandle does not match the authenticated user", async () => {
      const { t } = spec;
      const otherUser = await createAccount({
        email: "other@example.com",
        webauthn_id: WebAuthn.generateUserId(),
      });

      await signInWithPassword();

      t.assertRedirectedTo(t.newAccountTwoFactorAuthenticationPath());

      await t.followRedirectBang();

      expect(t.response.status).toBe(200);
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());

      const assertion = client.get({
        challenge: await twoFactorChallenge(),
        allowCredentials: [securityKey.external_id],
        userHandle: decode(otherUser.webauthn_id!),
      });

      await t.post(t.accountTwoFactorAuthenticationPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(t.response.status).toBe(422);
      expect(t.response.body).toContain("Use security key");
      expect(await t.flashValue("alert")).toBe(
        translate("devise.failure.webauthn_credential_verification_failed"),
      );
      expect(await t.currentAccount()).toBeNull();
    });

    it("re-renders 2FA page when credential param is missing", async () => {
      const { t } = spec;
      await signInWithPassword();

      t.assertRedirectedTo(t.newAccountTwoFactorAuthenticationPath());

      await t.followRedirectBang();

      expect(t.response.status).toBe(200);
      expect(await t.flashValue("notice")).toContain(
        translate("devise.failure.two_factor_required"),
      );
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());
      expect(await pendingSignInId()).toBe(user.id);
      expect(await twoFactorChallenge()).not.toBeNull();

      await t.post(t.accountTwoFactorAuthenticationPath(), { params: {} });

      expect(t.response.status).toBe(422);
      expect(t.response.body).toContain("Use security key");
      expect(await t.flashValue("alert")).toMatch(/Invalid email or password/i);
      expect(await t.currentAccount()).toBeNull();
    });

    it("leaves a pending passkey sign-in alone when no 2FA challenge is pending", async () => {
      const { t } = spec;
      await t.post(t.accountPasskeyAuthenticationOptionsPath());
      await signInWithPassword();

      const assertion = generateAssertion(client, {
        challenge: randomChallenge(),
        credential: securityKey,
      });
      await t.post(t.accountTwoFactorAuthenticationPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(t.response.status).toBe(422);
      expect(await t.flashValue("alert")).toMatch(/Invalid email or password/i);
      expect(isPresent(await t.sessionValue("authentication_challenge"))).toBeTruthy();
    });

    it("does not sign in on an endpoint other than two-factor authentication", async () => {
      const { t } = spec;
      await signInWithPassword();
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());
      const assertion = generateAssertion(client, {
        challenge: await twoFactorChallenge(),
        credential: securityKey,
      });

      await t.get(t.newAccountPasskeyPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      t.assertRedirectedTo(t.newAccountSessionPath());
      expect(await t.sessionValue("warden.user.account.key")).toBeNull();
    });

    it("does not sign in by sending the second factor to the password sign-in", async () => {
      const { t } = spec;
      await signInWithPassword();
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());
      const assertion = generateAssertion(client, {
        challenge: await twoFactorChallenge(),
        credential: securityKey,
      });

      await t.post(t.accountSessionPath(), {
        params: { publicKeyCredential: JSON.stringify(assertion) },
      });

      expect(await t.sessionValue("warden.user.account.key")).toBeNull();
    });

    describe("with a JSON request", () => {
      it("keeps the two-factor token in the session and completes authentication", async () => {
        const { t } = spec;
        await signInWithPassword({ as: ":json" });

        expect(t.response.status).toBe(401);
        expect(t.json()).toEqual({ error: translate("devise.failure.two_factor_required") });
        expect(await pendingSignInId()).toBe(user.id);

        await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), { as: ":json" });
        const assertion = generateAssertion(client, {
          challenge: t.json()["challenge"] as string,
          credential: securityKey,
        });

        await t.post(t.accountTwoFactorAuthenticationPath(), {
          params: { publicKeyCredential: assertion },
          as: ":json",
        });

        expect(t.response.status).toBe(201);
        expect(await t.currentAccount()).toEqual(user);
        expect(await t.sessionValue("two_factor_token")).toBeNull();
      });

      it("ignores a two-factor token in the request body", async () => {
        const { t } = spec;
        const token = Devise.Webauthn.TwoFactorToken!.generate(user, {
          scope: "account",
          rememberMe: false,
        });

        await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), {
          params: { twoFactorToken: token },
          as: ":json",
        });

        expect(t.response.status).toBe(401);
        expect(t.json()["error"]).toBe(translate("devise.failure.sign_in_not_initiated"));
      });

      describe("when skip_session_storage includes :params_auth", () => {
        beforeEach(() => {
          vi.spyOn(
            Account as unknown as { skipSessionStorage: string[] },
            "skipSessionStorage",
            "get",
          ).mockReturnValue(["httpAuth", "paramsAuth"]);
        });

        async function requestTwoFactorToken(): Promise<string> {
          await signInWithPassword({ as: ":json" });
          return spec.t.json()["twoFactorToken"] as string;
        }

        it("responds with a two-factor token and signs in without storing the user in the session", async () => {
          const { t } = spec;
          const token = await requestTwoFactorToken();

          await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), {
            params: { twoFactorToken: token },
            as: ":json",
          });
          const assertion = generateAssertion(client, {
            challenge: t.json()["challenge"] as string,
            credential: securityKey,
          });

          await t.post(t.accountTwoFactorAuthenticationPath(), {
            params: { twoFactorToken: token, publicKeyCredential: JSON.stringify(assertion) },
            as: ":json",
          });

          expect(t.response.status).toBe(201);
          expect(await t.sessionValue("warden.user.account.key")).toBeNull();
        });

        it("responds to the options step with 401 when the two-factor token is invalid", async () => {
          const { t } = spec;
          await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), {
            params: { twoFactorToken: `${await requestTwoFactorToken()}x` },
            as: ":json",
          });

          expect(t.response.status).toBe(401);
          expect(t.json()["error"]).toBe(translate("devise.failure.sign_in_not_initiated"));
        });

        it("ignores a two-factor token in the query string", async () => {
          const { t } = spec;
          const token = await requestTwoFactorToken();

          await t.post(
            `${t.accountSecurityKeyAuthenticationOptionsPath()}?twoFactorToken=${CGI.escape(token)}`,
            { as: ":json" },
          );

          expect(t.response.status).toBe(401);
          expect(t.json()["error"]).toBe(translate("devise.failure.sign_in_not_initiated"));
        });

        it("filters the two-factor token from the logged parameters", async () => {
          const { t } = spec;
          await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), {
            params: { twoFactorToken: await requestTwoFactorToken() },
            as: ":json",
          });

          expect(t.request.filteredParameters()["twoFactorToken"]).toBe("[FILTERED]");
        });

        it("rejects a tampered two-factor token", async () => {
          const { t } = spec;
          const token = await requestTwoFactorToken();
          await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), {
            params: { twoFactorToken: token },
            as: ":json",
          });
          const assertion = generateAssertion(client, {
            challenge: t.json()["challenge"] as string,
            credential: securityKey,
          });

          await t.post(t.accountTwoFactorAuthenticationPath(), {
            params: { twoFactorToken: `${token}x`, publicKeyCredential: JSON.stringify(assertion) },
            as: ":json",
          });

          expect(t.response.status).toBe(401);
          expect(t.json()["error"]).toBe(translate("devise.failure.sign_in_not_initiated"));
        });
      });
    });

    describe("when the request sets devise.skip_storage", () => {
      const originalStore = Devise.Webauthn.challengeStore;
      const originalCache = Devise.Webauthn.ChallengeStores.Cache!.cache;
      const skipStorage = { "devise.skip_storage": true };

      beforeEach(() => {
        Devise.Webauthn.challengeStore = "cache";
        Devise.Webauthn.ChallengeStores.Cache!.cache = new MemoryStore();
      });

      afterEach(() => {
        Devise.Webauthn.challengeStore = originalStore;
        Devise.Webauthn.ChallengeStores.Cache!.cache = originalCache;
      });

      it("signs in with the two-factor token from the response and a security key", async () => {
        const { t } = spec;
        await signInWithPassword({ env: skipStorage, as: ":json" });
        const token = t.json()["twoFactorToken"];
        expect(isPresent(token)).toBeTruthy();
        expect(await t.sessionValue("two_factor_token")).toBeNull();

        await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), {
          params: { twoFactorToken: token },
          env: skipStorage,
          as: ":json",
        });
        const assertion = generateAssertion(client, {
          challenge: t.json()["challenge"] as string,
          credential: securityKey,
        });
        await t.post(t.accountTwoFactorAuthenticationPath(), {
          params: { twoFactorToken: token, publicKeyCredential: assertion },
          env: skipStorage,
          as: ":json",
        });

        expect(t.response.status).toBe(201);
        expect(await t.sessionValue("warden.user.account.key")).toBeNull();
      });
    });
  });

  describe("sign-in with 2FA disabled", () => {
    it("authenticates user directly with valid password", async () => {
      const { t } = spec;
      await signInWithPassword();

      t.assertRedirectedTo(t.rootPath());
      expect(await t.currentAccount()).toEqual(user);
    });

    it("does not redirect to 2FA page", async () => {
      const { t } = spec;
      await signInWithPassword();

      t.assertNotRedirectedTo(t.newAccountTwoFactorAuthenticationPath());
    });

    it("does not set 2FA session state", async () => {
      const { t } = spec;
      await signInWithPassword();

      expect(await t.sessionValue("two_factor_token")).toBeNull();
    });
  });

  describe("2FA page access control", () => {
    describe("when already authenticated", () => {
      beforeEach(() => {
        spec.t.signIn(user);
      });

      it("redirects away from 2FA page", async () => {
        const { t } = spec;
        await t.get(t.newAccountTwoFactorAuthenticationPath());

        t.assertRedirectedTo(t.rootPath());
      });
    });

    describe("when sign-in was not initiated", () => {
      it("redirects to sign-in page with flash message", async () => {
        const { t } = spec;
        await t.get(t.newAccountTwoFactorAuthenticationPath());

        t.assertRedirectedTo(t.newAccountSessionPath());
        expect(await t.flashValue("alert")).toBe(translate("devise.failure.sign_in_not_initiated"));
      });
    });
  });
});
