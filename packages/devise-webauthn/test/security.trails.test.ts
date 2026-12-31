import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStore } from "@blazetrails/activesupport/cache/memory-store";
import { NullStore } from "@blazetrails/activesupport/cache/null-store";
import { seconds, type CacheStore } from "@blazetrails/activesupport";
import { travelBack, travelTo } from "@blazetrails/activesupport/testing/time-helpers";
import { RecordNotFound } from "@blazetrails/activerecord";
import { SignCountVerificationError, WebAuthn } from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import "./spec-helper.js";
import { Devise, type WebauthnCredentialRecord } from "../lib/webauthn.js";
import { PasskeyAuthenticatable } from "../lib/strategies/passkey-authenticatable.js";
import { Account } from "./internal/app/models/account.js";
import { WebauthnCredential } from "./internal/app/models/webauthn-credential.js";
import {
  createAccount,
  decode,
  origin,
  PASSWORD,
  randomChallenge,
  requestTest,
  type RequestTest,
  translate,
} from "./support/request-test.js";

type Assertion = ReturnType<FakeClient["get"]>;
type Raw = Record<string, unknown> & { response: Record<string, unknown> };

const SESSION_COOKIE = "_internal_session";

describe("sign-in security", () => {
  const spec = requestTest();
  const { Cache } = Devise.Webauthn.ChallengeStores;
  let user: Account;
  let client: FakeClient;

  beforeEach(async () => {
    user = await createAccount({ webauthn_id: WebAuthn.generateUserId() });
    client = new FakeClient(origin());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    travelBack();
    Devise.Webauthn.challengeStore = "session";
    Cache!.cache = null;
    (Account as unknown as { httpAuthenticatable: unknown }).httpAuthenticatable = false;
  });

  function useCache(cache: CacheStore): void {
    Devise.Webauthn.challengeStore = "cache";
    Cache!.cache = cache;
  }

  async function register(
    factor: "first_factor" | "second_factor",
    signCount = 0,
  ): Promise<WebauthnCredentialRecord> {
    const credential = WebAuthn.Credential.fromCreate(
      client.create({ challenge: randomChallenge() }),
    );
    return await WebauthnCredential.createBang({
      account: user,
      authentication_factor: factor,
      external_id: credential.id,
      name: "Key",
      public_key: credential.publicKey(),
      sign_count: signCount,
    });
  }

  async function isSignedIn(t = spec.t): Promise<boolean> {
    return (await t.sessionValue("warden.user.account.key")) != null;
  }

  async function signInWithPassword(): Promise<void> {
    const { t } = spec;
    await t.post(t.accountSessionPath(), {
      params: { account: { email: user.email, password: PASSWORD } },
    });
  }

  interface Ceremony {
    factor: "first_factor" | "second_factor";
    failure: string;
    begin(): Promise<string>;
    finish(credential: unknown, t?: RequestTest): Promise<void>;
  }

  const ceremonies: Record<string, Ceremony> = {
    passkey: {
      factor: "first_factor",
      failure: "passkey_verification_failed",
      async begin() {
        const { t } = spec;
        await t.post(t.accountPasskeyAuthenticationOptionsPath(), { as: ":json" });
        return t.json()["challenge"] as string;
      },
      async finish(publicKeyCredential, t = spec.t) {
        await t.post(t.accountSessionPath(), { params: { publicKeyCredential } });
      },
    },
    "second-factor": {
      factor: "second_factor",
      failure: "webauthn_credential_verification_failed",
      async begin() {
        const { t } = spec;
        await signInWithPassword();
        await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), { as: ":json" });
        return t.json()["challenge"] as string;
      },
      async finish(publicKeyCredential, t = spec.t) {
        await t.post(t.accountTwoFactorAuthenticationPath(), { params: { publicKeyCredential } });
      },
    },
  };

  describe.each(Object.entries(ceremonies))("the %s strategy", (_name, ceremony) => {
    let credential: WebauthnCredentialRecord;

    beforeEach(async () => {
      credential = await register(ceremony.factor, 5);
    });

    function assertion(
      challenge: string,
      options: Parameters<FakeClient["get"]>[0] = {},
      from = client,
    ): Assertion {
      return from.get({
        challenge,
        allowCredentials: [credential.external_id],
        userVerified: true,
        userHandle: decode(user.webauthn_id!),
        signCount: 6,
        ...options,
      });
    }

    async function assertRefused(): Promise<void> {
      expect(await isSignedIn()).toBe(false);
      expect(await spec.t.flashValue("alert")).toBe(
        translate(`devise.failure.${ceremony.failure}`),
      );
      expect(Number((await credential.reload()).sign_count)).toBe(5);
    }

    it("signs in with a good credential, so that the refusals below mean something", async () => {
      await ceremony.finish(JSON.stringify(assertion(await ceremony.begin())));

      expect(await isSignedIn()).toBe(true);
      expect((await credential.reload()).sign_count).toBe(6);
    });

    it("refuses a wrong origin", async () => {
      const { authenticator } = client as unknown as { authenticator: never };
      const elsewhere = new FakeClient("http://evil.example", { authenticator });
      await ceremony.finish(
        JSON.stringify(assertion(await ceremony.begin(), { rpId: "localhost" }, elsewhere)),
      );

      await assertRefused();
    });

    it("refuses a wrong RP ID", async () => {
      const challenge = await ceremony.begin();
      const { authenticator } = client as unknown as {
        authenticator: { credentials: Map<string, unknown> };
      };
      authenticator.credentials.set("evil.example", authenticator.credentials.get("localhost"));
      await ceremony.finish(JSON.stringify(assertion(challenge, { rpId: "evil.example" })));

      await assertRefused();
    });

    it("refuses a signature made by another key", async () => {
      const other = new FakeClient(origin());
      const { id } = other.create({ challenge: randomChallenge() });
      const forged = other.get({
        challenge: await ceremony.begin(),
        allowCredentials: [id],
        userVerified: true,
        userHandle: decode(user.webauthn_id!),
        signCount: 6,
      });
      await ceremony.finish(
        JSON.stringify({ ...forged, id: credential.external_id, rawId: credential.external_id }),
      );

      await assertRefused();
    });

    it.each([4, 5])("refuses a sign count of %i, which did not rise", async (signCount) => {
      await ceremony.finish(JSON.stringify(assertion(await ceremony.begin(), { signCount })));

      await assertRefused();
    });

    it("uses up the challenge when verification fails", async () => {
      const challenge = await ceremony.begin();
      await ceremony.finish(JSON.stringify(assertion(challenge, { signCount: 1 })));
      await ceremony.finish(JSON.stringify(assertion(challenge)));

      expect(await isSignedIn()).toBe(false);
    });

    it.each(["locked", "unconfirmed"])("refuses a user who is %s", async (message) => {
      const challenge = await ceremony.begin();
      vi.spyOn(
        Account.prototype as unknown as { isActiveForAuthentication(): boolean },
        "isActiveForAuthentication",
      ).mockReturnValue(false);
      vi.spyOn(
        Account.prototype as unknown as { inactiveMessage(): string },
        "inactiveMessage",
      ).mockReturnValue(`:${message}`);

      await ceremony.finish(JSON.stringify(assertion(challenge)));

      expect(await isSignedIn()).toBe(false);
      expect(await spec.t.flashValue("alert")).toBe(translate(`devise.failure.${message}`));
    });

    it("waits for the sign count to be saved before it signs in", async () => {
      const challenge = await ceremony.begin();
      vi.spyOn(
        WebauthnCredential.prototype as unknown as { updateBang(): Promise<never> },
        "updateBang",
      ).mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        throw new SignCountVerificationError("not saved");
      });

      await ceremony.finish(JSON.stringify(assertion(challenge)));

      await assertRefused();
    });

    it("signs in once when two requests share a :cache challenge", async () => {
      useCache(new MemoryStore());
      const params = JSON.stringify(assertion(await ceremony.begin(), { signCount: 0 }));
      await credential.updateBang({ sign_count: 0 });
      const { t } = spec;
      const cookies = Object.entries(t.cookies.toHash() as Record<string, string>);
      const sessions = [t.openSession(), t.openSession()];
      for (const session of sessions) {
        for (const [name, value] of cookies) session.cookies.set(name, value);
      }

      await Promise.all(sessions.map((session) => ceremony.finish(params, session)));

      const signedIn = await Promise.all(sessions.map((session) => isSignedIn(session)));
      expect(signedIn.filter(Boolean)).toHaveLength(1);
    });

    it("refuses the request that loses the race to delete a :cache challenge", async () => {
      const cache = new MemoryStore();
      useCache(cache);
      const params = JSON.stringify(assertion(await ceremony.begin()));
      vi.spyOn(cache, "delete").mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return false;
      });

      await ceremony.finish(params);

      await assertRefused();
    });

    it("refuses every challenge when the cache is a NullStore", async () => {
      useCache(new NullStore());

      await ceremony.finish(JSON.stringify(assertion(await ceremony.begin())));

      expect(await isSignedIn()).toBe(false);
    });

    async function replay(params: string): Promise<[first: boolean, again: boolean]> {
      const { t } = spec;
      const stolen = t.cookies.toHash() as Record<string, string>;

      await ceremony.finish(params);
      const first = await isSignedIn();

      t.resetBang();
      for (const [name, value] of Object.entries(stolen)) t.cookies.set(name, value);
      await ceremony.finish(params);
      return [first, await isSignedIn()];
    }

    it("replays a stolen session cookie and response, with a zero sign count and :session", async () => {
      await credential.updateBang({ sign_count: 0 });
      const params = JSON.stringify(assertion(await ceremony.begin(), { signCount: 0 }));

      expect(spec.t.cookies.get(SESSION_COOKIE)).toBeDefined();
      expect(await replay(params)).toEqual([true, true]);
    });

    it("refuses that replay with :cache", async () => {
      useCache(new MemoryStore());
      await credential.updateBang({ sign_count: 0 });
      const params = JSON.stringify(assertion(await ceremony.begin(), { signCount: 0 }));

      expect(await replay(params)).toEqual([true, false]);
    });

    describe("with a malformed credential", () => {
      const signature = (raw: Raw, value: unknown): Raw => ({
        ...raw,
        response: { ...raw.response, signature: value },
      });
      const refused: Record<string, (raw: Raw) => string> = {
        "bad JSON": () => "{",
        "a string for the credential": () => '"x"',
        "no response": (raw) => JSON.stringify({ ...raw, response: undefined }),
      };
      const raised: Record<string, (raw: Raw) => Raw> = {
        "a wrong type": (raw) => ({ ...raw, type: "password" }),
        "bad base64": (raw) => ({
          ...raw,
          response: { ...raw.response, authenticatorData: "%%%" },
        }),
        "a mismatched id": (raw) => ({ ...raw, rawId: "AAAA" }),
        "a malformed ECDSA signature": (raw) => signature(raw, "AAAA"),
      };

      async function assertSignedOut(): Promise<void> {
        const { t } = spec;
        expect((await credential.reload()).sign_count).toBe(5);
        await t.get(t.newAccountPasskeyPath());
        t.assertRedirectedTo(t.newAccountSessionPath());
      }

      it.each(Object.entries(refused))("refuses %s", async (_name, mangle) => {
        await ceremony.finish(mangle(assertion(await ceremony.begin()) as unknown as Raw));

        await assertSignedOut();
      });

      it.each(Object.entries(raised))(
        "raises for %s, as upstream, and signs nobody in",
        async (_name, mangle) => {
          const params = JSON.stringify(
            mangle(assertion(await ceremony.begin()) as unknown as Raw),
          );

          await expect(ceremony.finish(params)).rejects.toThrow();

          await assertSignedOut();
        },
      );
    });
  });

  describe("the passkey strategy", () => {
    it("refuses a passkey that did not verify the user", async () => {
      const passkey = await register("first_factor");
      const { begin, finish } = ceremonies["passkey"];
      const challenge = await begin();

      await finish(
        JSON.stringify(
          client.get({
            challenge,
            allowCredentials: [passkey.external_id],
            userHandle: decode(user.webauthn_id!),
          }),
        ),
      );

      expect(await isSignedIn()).toBe(false);
      expect(await spec.t.flashValue("alert")).toBe(
        translate("devise.failure.passkey_verification_failed"),
      );
    });

    it.each([
      ["session", () => undefined],
      ["cache", () => useCache(new MemoryStore())],
    ])("does not run on a password sign-in with the :%s store", async (_store, configure) => {
      configure();
      const authenticate = vi.spyOn(PasskeyAuthenticatable.prototype, "authenticateBang");
      await ceremonies["passkey"].begin();

      await signInWithPassword();

      expect(await isSignedIn()).toBe(true);
      expect(authenticate).not.toHaveBeenCalled();
    });
  });

  describe("a password with a second factor to come", () => {
    beforeEach(async () => {
      await register("second_factor");
    });

    it.each(["html", "json"])("does not sign in with %s", async (format) => {
      const { t } = spec;
      const afterDatabaseAuthentication = vi.spyOn(
        Account.prototype as unknown as { afterDatabaseAuthentication(): void },
        "afterDatabaseAuthentication",
      );
      await t.post(t.accountSessionPath(), {
        params: { account: { email: user.email, password: PASSWORD } },
        ...(format === "json" ? { as: ":json" } : {}),
      });

      expect(t.response.status).toBe(format === "json" ? 401 : 302);
      expect(await isSignedIn()).toBe(false);
      expect(afterDatabaseAuthentication).not.toHaveBeenCalled();
    });

    it("does not sign in with HTTP Basic", async () => {
      const { t } = spec;
      (Account as unknown as { httpAuthenticatable: unknown }).httpAuthenticatable = true;
      const headers = { Authorization: `Basic ${btoa(`${user.email}:${PASSWORD}`)}` };

      await t.get(t.newAccountPasskeyPath(), { headers });

      t.assertRedirectedTo(t.newAccountTwoFactorAuthenticationPath());
      expect(await isSignedIn()).toBe(false);
    });

    it("is not asked for after a password reset, as upstream", async () => {
      const { t } = spec;
      const token = await (
        user as unknown as { sendResetPasswordInstructions(): Promise<string> }
      ).sendResetPasswordInstructions();

      await t.put("/accounts/password", {
        params: {
          account: {
            reset_password_token: token,
            password: "another-password",
            password_confirmation: "another-password",
          },
        },
      });

      expect(await isSignedIn()).toBe(true);
    });

    it("is off again once the last security key is removed, as upstream", async () => {
      await user.secondFactorWebauthnCredentials.destroyAll();

      await signInWithPassword();

      expect(await isSignedIn()).toBe(true);
    });

    it("refuses a token that was changed, has expired or is for another scope", async () => {
      const { TwoFactorToken } = Devise.Webauthn;
      const token = TwoFactorToken!.generate(user, { scope: "account", rememberMe: false });

      expect(TwoFactorToken!.read(token, { scope: "account" })?.id).toBe(user.id);
      expect(TwoFactorToken!.read(`${token.slice(0, -2)}AA`, { scope: "account" })).toBeNull();
      expect(TwoFactorToken!.read(token, { scope: "admin" })).toBeNull();
      travelTo(TwoFactorToken!.expiresIn.fromNow().plus(seconds(1)));
      expect(TwoFactorToken!.read(token, { scope: "account" })).toBeNull();
    });
  });

  describe("registration", () => {
    const kinds = [
      ["passkey", "accountPasskeyRegistrationOptionsPath", "accountPasskeysPath"],
      [
        "security key",
        "accountSecurityKeyRegistrationOptionsPath",
        "accountSecondFactorWebauthnCredentialsPath",
      ],
    ] as const;

    it.each(kinds)("saves no %s when verification fails", async (_kind, options, create) => {
      const { t } = spec;
      t.signIn(user, { scope: "account" });
      await t.post(t[options](), { as: ":json" });
      const raw = client.create({ challenge: randomChallenge(), userVerified: true });

      await t.post(t[create](), { params: { name: "Key", publicKeyCredential: raw }, as: ":json" });

      expect(t.response.status).toBe(422);
      expect(await WebauthnCredential.count()).toBe(0);
    });

    it.each(kinds)("refuses a second %s with the same response", async (_kind, options, create) => {
      const { t } = spec;
      t.signIn(user, { scope: "account" });
      await t.post(t[options](), { as: ":json" });
      const raw = client.create({ challenge: t.json()["challenge"] as string, userVerified: true });
      const send = (): Promise<unknown> =>
        t.post(t[create](), { params: { name: "Key", publicKeyCredential: raw }, as: ":json" });

      await send();
      expect(t.response.status).toBe(201);
      await WebauthnCredential.deleteAll();
      await send();

      expect(t.response.status).toBe(422);
      expect(await WebauthnCredential.count()).toBe(0);
    });

    it.each(kinds)("saves no %s of malformed CBOR", async (_kind, options, create) => {
      const { t } = spec;
      t.signIn(user, { scope: "account" });
      await t.post(t[options](), { as: ":json" });
      const raw = client.create({ challenge: t.json()["challenge"] as string, userVerified: true });
      const publicKeyCredential = {
        ...raw,
        response: { ...(raw["response"] as object), attestationObject: "_w" },
      };

      await expect(
        t.post(t[create](), { params: { name: "Key", publicKeyCredential }, as: ":json" }),
      ).rejects.toThrow();

      expect(await WebauthnCredential.count()).toBe(0);
    });

    it("does not let a user remove another user's credentials", async () => {
      const { t } = spec;
      const passkey = await register("first_factor");
      const securityKey = await register("second_factor");
      const other = await createAccount({ email: "other@example.com" });

      t.signIn(other, { scope: "account" });
      await expect(t.delete(t.accountPasskeyPath(passkey))).rejects.toThrow(RecordNotFound);

      t.signIn(other, { scope: "account" });
      await expect(
        t.delete(t.accountSecondFactorWebauthnCredentialPath(securityKey)),
      ).rejects.toThrow(RecordNotFound);

      expect(await WebauthnCredential.count()).toBe(2);
    });
  });
});
