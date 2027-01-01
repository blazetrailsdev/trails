import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ParameterFilter } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import { WebAuthn } from "@blazetrails/webauthn";
import "./spec-helper.js";
import { Devise } from "../lib/webauthn.js";
import { Account } from "./internal/app/models/account.js";
import { WebauthnCredential } from "./internal/app/models/webauthn-credential.js";
import { createAccount, PASSWORD, requestTest } from "./support/request-test.js";

describe("the engine", () => {
  it("registers both modules, and only the passkey strategy by default", () => {
    expect(Devise.ALL).toContain("passkeyAuthenticatable");
    expect(Devise.ALL).toContain("webauthnTwoFactorAuthenticatable");
    const defaults = Devise.mappings["account"].strategies;
    expect(defaults).toContain("passkeyAuthenticatable");
    expect(defaults).not.toContain("webauthnTwoFactorAuthenticatable");
  });

  it("filters the two-factor token from logs in both spellings", () => {
    const filter = new ParameterFilter(Trails.application!.config.filterParameters);
    expect(filter.filter({ twoFactorToken: "a", two_factor_token: "b", name: "c" })).toEqual({
      twoFactorToken: "[FILTERED]",
      two_factor_token: "[FILTERED]",
      name: "c",
    });
  });
});

describe("routes and URL helpers", () => {
  const spec = requestTest();

  it.each([
    ["passkeysPath", "POST", "/accounts/passkeys", "passkeys#create"],
    ["newPasskeyPath", "GET", "/accounts/passkeys/new", "passkeys#new"],
    ["passkeyPath", "DELETE", "/accounts/passkeys/7", "passkeys#destroy"],
    [
      "passkeyAuthenticationOptionsPath",
      "POST",
      "/accounts/passkey_authentication_options",
      "passkey_authentication_options#create",
    ],
    [
      "passkeyRegistrationOptionsPath",
      "POST",
      "/accounts/passkey_registration_options",
      "passkey_registration_options#create",
    ],
    [
      "newTwoFactorAuthenticationPath",
      "GET",
      "/accounts/two_factor_authentication/new",
      "two_factor_authentications#new",
    ],
    [
      "twoFactorAuthenticationPath",
      "POST",
      "/accounts/two_factor_authentication",
      "two_factor_authentications#create",
    ],
    [
      "newSecondFactorWebauthnCredentialPath",
      "GET",
      "/accounts/second_factor_webauthn_credentials/new",
      "second_factor_webauthn_credentials#new",
    ],
    [
      "secondFactorWebauthnCredentialsPath",
      "POST",
      "/accounts/second_factor_webauthn_credentials",
      "second_factor_webauthn_credentials#create",
    ],
    [
      "secondFactorWebauthnCredentialPath",
      "PATCH",
      "/accounts/second_factor_webauthn_credentials/7",
      "second_factor_webauthn_credentials#update",
    ],
    [
      "secondFactorWebauthnCredentialPath",
      "DELETE",
      "/accounts/second_factor_webauthn_credentials/7",
      "second_factor_webauthn_credentials#destroy",
    ],
    [
      "securityKeyAuthenticationOptionsPath",
      "POST",
      "/accounts/security_key_authentication_options",
      "security_key_authentication_options#create",
    ],
    [
      "securityKeyRegistrationOptionsPath",
      "POST",
      "/accounts/security_key_registration_options",
      "security_key_registration_options#create",
    ],
  ])("%s answers its path, which %s %s draws", async (helper, method, path, endpoint) => {
    const { t } = spec;
    const [controller, action] = endpoint.split("#");
    expect(Trails.application!.routes().recognizePath(path, { method })).toMatchObject({
      controller: `devise/${controller}`,
      action,
    });

    await t.get(t.newAccountSessionPath());
    const args = path.endsWith("/7") ? [7] : [];
    const view = t.controller as unknown as Record<string, (...args: unknown[]) => string>;
    expect(view[helper]("account", ...args)).toBe(path);
    expect(view[helper.replace(/Path$/, "Url")]("account", ...args)).toBe(
      `http://www.example.com${path}`,
    );
  });
});

describe("resource= beside set_resource", () => {
  it.each([
    "TwoFactorAuthenticationsController",
    "SecurityKeyAuthenticationOptionsController",
  ] as const)("assigns nil in %s", async (name) => {
    const controller = Object.assign(Object.create(Devise[name]!.prototype), {
      resourceName: () => "account",
    }) as { resource(): unknown; setResource(resource: unknown): Promise<unknown> };

    await controller.setResource("someone");
    expect(controller.resource()).toBe("someone");

    await controller.setResource(null);

    expect(controller.resource()).toBeNull();
  });
});

describe("Devise::Webauthn::Test", () => {
  it("autoloads AuthenticatorHelpers through the package's own export", async () => {
    const { exports } = JSON.parse(
      readFileSync(join(import.meta.dirname, "../package.json"), "utf8"),
    ) as { exports: Record<string, { default: string }> };
    expect(exports["./webauthn/test/authenticator-helpers"].default).toBe(
      "./dist/webauthn/test/authenticator-helpers.js",
    );

    await Devise.Webauthn.Test.loadPath["devise/webauthn/test/authenticator_helpers"]();

    expect(Devise.Webauthn.Test.AuthenticatorHelpers!.prototype).toHaveProperty(
      "addVirtualAuthenticator",
    );
  });
});

describe("a database written by the Rails gems", () => {
  const spec = requestTest();
  const { origin, ceremonies } = JSON.parse(
    readFileSync(
      join(import.meta.dirname, "../../webauthn/test/fixtures/ruby-written/ceremonies.json"),
      "utf8",
    ),
  );
  const { allowedOrigins, rpId } = WebAuthn.configuration();

  afterEach(() => {
    vi.restoreAllMocks();
    const configuration = WebAuthn.configuration();
    configuration.allowedOrigins = allowedOrigins;
    configuration.rpId = rpId;
    configuration.algorithms = ["ES256", "PS256", "RS256"];
  });

  it.each(["ES256", "RS256", "EdDSA"])(
    "signs in with a %s credential and leaves its row as it is",
    async (algorithm) => {
      const { t } = spec;
      const ceremony = ceremonies[algorithm];
      const configuration = WebAuthn.configuration();
      configuration.allowedOrigins = [origin];
      configuration.rpId = "auth.example.com";
      configuration.algorithms = [algorithm];
      const user = await createAccount({
        webauthn_id: ceremony.sign_in.response.userHandle,
      });
      const row = {
        account_id: user.id,
        authentication_factor: "second_factor",
        external_id: ceremony.id,
        name: "From Rails",
        public_key: ceremony.public_key,
        sign_count: 0,
      };
      const credential = await WebauthnCredential.createBang(row);

      await t.post(t.accountSessionPath(), {
        params: { account: { email: user.email, password: PASSWORD } },
      });
      const { Session } = Devise.Webauthn.ChallengeStores;
      vi.spyOn(Session!.prototype, "consume").mockResolvedValue(ceremony.sign_in_challenge);
      await t.post(t.accountSecurityKeyAuthenticationOptionsPath());
      await t.post(t.accountTwoFactorAuthenticationPath(), {
        params: { publicKeyCredential: JSON.stringify(ceremony.sign_in) },
      });

      expect(await t.currentAccount()).toEqual(user);
      expect((await credential.reload()).attributes).toMatchObject({ ...row, sign_count: 7 });
    },
  );

  it("signs in with a passkey and leaves its row as it is", async () => {
    const { t } = spec;
    const passkey = JSON.parse(
      readFileSync(join(import.meta.dirname, "fixtures/ruby-written/passkey.json"), "utf8"),
    );
    WebAuthn.configuration().allowedOrigins = [passkey.origin];
    const connection = await Account.leaseConnection();
    const now = passkey.webauthn_credential.created_at;
    await connection.insertFixturesSet({
      accounts: [{ ...passkey.account, created_at: now, updated_at: now }],
    });
    const user = (await Account.findBy({ email: passkey.account.email }))!;
    await connection.insertFixturesSet({
      webauthn_credentials: [{ ...passkey.webauthn_credential, account_id: user.id }],
    });
    const credential = (await WebauthnCredential.findBy({ account_id: user.id }))!;
    const written = credential.attributes;
    expect(written).toMatchObject({
      external_id: passkey.sign_in.id,
      name: "From Rails",
      sign_count: 0,
      authentication_factor: "first_factor",
      discoverable: true,
      uv_initialized: true,
    });

    await t.post(t.accountPasskeyAuthenticationOptionsPath(), { as: ":json" });
    const { Session } = Devise.Webauthn.ChallengeStores;
    vi.spyOn(Session!.prototype, "consume").mockResolvedValue(passkey.challenge);
    await t.post(t.accountSessionPath(), {
      params: { publicKeyCredential: JSON.stringify(passkey.sign_in) },
    });

    expect(await t.currentAccount()).toEqual(user);
    const { attributes } = await credential.reload();
    expect(attributes).toEqual({
      ...written,
      sign_count: 7,
      updated_at: attributes["updated_at"],
    });
  });

  it("reads a sign count back as a number", async () => {
    const user = await createAccount();
    const credential = await WebauthnCredential.createBang({
      account: user,
      authentication_factor: "first_factor",
      external_id: "id",
      name: "Key",
      public_key: "key",
      sign_count: 4_294_967_295,
    });

    expect((await credential.reload()).sign_count).toBe(4_294_967_295);
    expect(await Account.count()).toBe(1);
  });
});
