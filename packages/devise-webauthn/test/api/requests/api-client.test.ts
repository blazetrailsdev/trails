import { beforeEach, describe, expect, it } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { WebAuthn } from "@blazetrails/webauthn";
import { FakeClient } from "@blazetrails/webauthn/fake-client.js";
import "../../api-spec-helper.js";
import type { WebauthnCredentialRecord, WebauthnCredentials } from "../../../lib/webauthn.js";
import type { Account } from "../../internal/app/models/account.js";
import type { WebauthnCredential } from "../../internal/app/models/webauthn-credential.js";
import {
  createAccount,
  decode,
  origin,
  PASSWORD,
  requestTest,
  translate,
} from "../../support/request-test.js";
import { authenticateNextRequestAs, randomChallenge } from "../support/api-request-helpers.js";

describe("API client flows", () => {
  const spec = requestTest();
  let user: Account;
  let client: FakeClient;

  beforeEach(async () => {
    user = await createAccount({ webauthn_id: WebAuthn.generateUserId() });
    client = new FakeClient(origin());
  });

  async function registerCredential(
    credentials: WebauthnCredentials,
    attributes: Record<string, unknown> = {},
  ): Promise<WebauthnCredentialRecord> {
    const credential = WebAuthn.Credential.fromCreate(
      client.create({ challenge: randomChallenge() }),
    );
    return await credentials.createBang({
      external_id: credential.id,
      name: "My credential",
      public_key: credential.publicKey(),
      sign_count: credential.signCount(),
      ...attributes,
    });
  }

  async function registrationChallenge(optionsPath: string): Promise<string> {
    const { t } = spec;
    authenticateNextRequestAs(t, user);
    await t.post(optionsPath, { as: ":json" });
    return t.json()["challenge"] as string;
  }

  it("signs in with a passkey", async () => {
    const { t } = spec;
    const passkey = await registerCredential(user.passkeys);
    await t.post(t.accountPasskeyAuthenticationOptionsPath(), { as: ":json" });
    const assertion = client.get({
      challenge: t.json()["challenge"] as string,
      allowCredentials: [passkey.external_id],
      userVerified: true,
      userHandle: decode(user.webauthn_id!),
    });

    await t.post(t.accountSessionPath(), {
      params: { publicKeyCredential: assertion },
      as: ":json",
    });

    expect(t.response.status).toBe(201);
    expect(t.json()["email"]).toBe(user.email);
  });

  it("does not sign in with a passkey at an endpoint that does not allow authentication", async () => {
    const { t } = spec;
    const passkey = await registerCredential(user.passkeys);
    await t.post(t.accountPasskeyAuthenticationOptionsPath(), { as: ":json" });
    const assertion = client.get({
      challenge: t.json()["challenge"] as string,
      allowCredentials: [passkey.external_id],
      userVerified: true,
      userHandle: decode(user.webauthn_id!),
    });

    await t.post(t.accountPasskeyRegistrationOptionsPath(), {
      params: { publicKeyCredential: assertion },
      as: ":json",
    });

    expect(t.response.status).toBe(401);
  });

  it("responds to the password step with 401, an error and a two-factor token", async () => {
    const { t } = spec;
    await registerCredential(user.secondFactorWebauthnCredentials);

    await t.post(t.accountSessionPath(), {
      params: { account: { email: user.email, password: PASSWORD } },
      as: ":json",
    });

    expect(t.response.status).toBe(401);
    expect(t.json()).toInclude({
      error: translate("devise.failure.two_factor_required"),
      twoFactorToken: expect.toSatisfy(isPresent),
    });
  });

  it("signs in with a password, a two-factor token and a security key", async () => {
    const { t } = spec;
    const securityKey = await registerCredential(user.secondFactorWebauthnCredentials);
    await t.post(t.accountSessionPath(), {
      params: { account: { email: user.email, password: PASSWORD } },
      as: ":json",
    });
    const token = t.json()["twoFactorToken"];

    await t.post(t.accountSecurityKeyAuthenticationOptionsPath(), {
      params: { twoFactorToken: token },
      as: ":json",
    });
    const assertion = client.get({
      challenge: t.json()["challenge"] as string,
      allowCredentials: [securityKey.external_id],
    });
    await t.post(t.accountTwoFactorAuthenticationPath(), {
      params: { twoFactorToken: token, publicKeyCredential: assertion },
      as: ":json",
    });

    expect(t.response.status).toBe(201);
    expect(t.json()["email"]).toBe(user.email);
  });

  it("registers a passkey", async () => {
    const { t } = spec;
    const credential = client.create({
      challenge: await registrationChallenge(t.accountPasskeyRegistrationOptionsPath()),
      userVerified: true,
    });
    authenticateNextRequestAs(t, user);

    await assertDifference(
      async () => (await user.passkeys.count()) as number,
      1,
      async () => {
        await t.post(t.accountPasskeysPath(), {
          params: { name: "My phone", publicKeyCredential: credential },
          as: ":json",
        });
      },
    );
    expect(t.response.status).toBe(201);
  });

  it("rejects a passkey without a credential", async () => {
    const { t } = spec;
    authenticateNextRequestAs(t, user);

    await t.post(t.accountPasskeysPath(), { params: { name: "My phone" }, as: ":json" });

    expect(t.response.status).toBe(422);
  });

  it("registers a security key", async () => {
    const { t } = spec;
    const challenge = await registrationChallenge(t.accountSecurityKeyRegistrationOptionsPath());
    authenticateNextRequestAs(t, user);

    await assertDifference(
      async () => (await user.secondFactorWebauthnCredentials.count()) as number,
      1,
      async () => {
        await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
          params: { name: "My key", publicKeyCredential: client.create({ challenge }) },
          as: ":json",
        });
      },
    );
    expect(t.response.status).toBe(201);
  });

  it("rejects a security key without a credential", async () => {
    const { t } = spec;
    authenticateNextRequestAs(t, user);

    await t.post(t.accountSecondFactorWebauthnCredentialsPath(), {
      params: { name: "My key" },
      as: ":json",
    });

    expect(t.response.status).toBe(422);
  });

  it("deletes a passkey", async () => {
    const { t } = spec;
    const passkey = await registerCredential(user.passkeys);
    authenticateNextRequestAs(t, user);

    await t.delete(t.accountPasskeyPath(passkey), { as: ":json" });

    expect(t.response.status).toBe(204);
  });

  it("promotes a security key to a passkey", async () => {
    const { t } = spec;
    const securityKey = await registerCredential(user.secondFactorWebauthnCredentials, {
      discoverable: true,
      uv_initialized: true,
    });
    authenticateNextRequestAs(t, user);

    await t.patch(t.accountSecondFactorWebauthnCredentialPath(securityKey), { as: ":json" });

    expect(t.response.status).toBe(204);
    expect(((await securityKey.reload()) as WebauthnCredential).isFirstFactor()).toBeTruthy();
  });

  it("deletes a security key", async () => {
    const { t } = spec;
    const securityKey = await registerCredential(user.secondFactorWebauthnCredentials);
    authenticateNextRequestAs(t, user);

    await t.delete(t.accountSecondFactorWebauthnCredentialPath(securityKey), { as: ":json" });

    expect(t.response.status).toBe(204);
  });
});
