import { beforeEach, describe, it } from "vitest";
import { TestCase } from "@blazetrails/actionview/test-case.js";
import type { Base } from "@blazetrails/actionview";
import { concat, type TextHelperHost } from "@blazetrails/actionview/helpers/text-helper.js";
import "../../../spec-helper.js";
import { Account } from "../../../internal/app/models/account.js";
import { assertButton, assertCss, string } from "../../../support/capybara-string.js";
import { fixtures } from "../../../../../activerecord/test/support/use-fixtures.js";

class CredentialsHelperTest extends TestCase {}

describe("Devise::Webauthn::CredentialsHelper", () => {
  fixtures({});
  let user: Account;
  let helper: Base;

  beforeEach(async ({ task }) => {
    user = (await Account.createBang({
      email: "testuser@example.com",
      password: "$3cretp@ssword123",
    })) as Account;
    const t = new CredentialsHelperTest(task.name);
    await t.beforeSetup();
    (t as unknown as { setup(): void }).setup();
    helper = (t as unknown as { view(): Base }).view();
  });

  const HIDDEN_CREDENTIAL_FIELD =
    "input[type='hidden'][name='publicKeyCredential'][data-webauthn-target='response']";

  describe("#passkey_creation_form_for", () => {
    it("renders a form with webauthn_create element and hidden credential field", async () => {
      const html = await helper.passkeyCreationFormFor(user, (form) =>
        form.submit("Create Passkey"),
      );

      const page = string(html);
      assertCss(page, "form");
      assertCss(page, "webauthn-create[data-options-url='/accounts/passkey_registration_options']");
      assertCss(page, HIDDEN_CREDENTIAL_FIELD);
      assertButton(page, "Create Passkey");
    });

    it("accepts options passed directly", async () => {
      const html = await helper.passkeyCreationFormFor(
        user,
        { class: "custom-form", id: "passkey-form", data: { turbo: false } },
        (form) => form.submit("Create"),
      );

      assertCss(string(html), 'form.custom-form#passkey-form[data-turbo="false"]');
    });

    it("allows custom content in the block", async () => {
      const html = await helper.passkeyCreationFormFor(user, (form) =>
        helper.contentTag("div", null, { class: "button-wrapper" }, true, () =>
          form.submit("Create", { class: "btn-primary" }),
        ),
      );

      const page = string(html);
      assertCss(page, "div.button-wrapper");
      assertCss(page, "input.btn-primary[type='submit']");
    });
  });

  describe("#login_with_passkey_form_for", () => {
    it("renders a form with webauthn_get element and hidden credential field", async () => {
      const html = await helper.loginWithPasskeyFormFor("account", (form) =>
        form.submit("Log in with passkeys"),
      );

      const page = string(html);
      assertCss(page, "form[action='/accounts/sign-in']");
      assertCss(page, "webauthn-get[data-options-url='/accounts/passkey_authentication_options']");
      assertCss(page, HIDDEN_CREDENTIAL_FIELD);
      assertButton(page, "Log in with passkeys");
    });

    it("accepts options passed directly", async () => {
      const html = await helper.loginWithPasskeyFormFor(
        "account",
        { class: "passkey-form", id: "passkey-login", data: { controller: "auth" } },
        (form) => form.submit("Login"),
      );

      assertCss(string(html), 'form.passkey-form#passkey-login[data-controller="auth"]');
    });

    it("allows custom content in the block", async () => {
      const html = await helper.loginWithPasskeyFormFor("account", (form) => {
        concat.call(helper as TextHelperHost, form.submit("Sign in", { class: "btn-primary" }));
        concat.call(helper as TextHelperHost, form.checkBox("rememberMe"));
        concat.call(helper as TextHelperHost, form.label("rememberMe", "Remember me"));
      });

      const page = string(html);

      assertCss(page, "input.btn-primary[type='submit']");
      assertCss(page, "input[type='checkbox'][name='account[rememberMe]']");
      assertCss(page, "label[for='account_rememberMe']", { text: "Remember me" });
    });
  });

  describe("#security_key_creation_form_for", () => {
    it("renders a form with webauthn_create element", async () => {
      const html = await helper.securityKeyCreationFormFor(user, (form) =>
        form.submit("Add Security Key"),
      );

      const page = string(html);
      assertCss(page, "form");
      assertCss(
        page,
        "webauthn-create[data-options-url='/accounts/security_key_registration_options']",
      );
      assertCss(page, HIDDEN_CREDENTIAL_FIELD);
      assertButton(page, "Add Security Key");
    });

    it("accepts options passed directly", async () => {
      const html = await helper.securityKeyCreationFormFor(
        user,
        { class: "security-key-form", id: "security-key-registration", data: { turbo: false } },
        (form) => form.submit("Add"),
      );

      assertCss(
        string(html),
        'form.security-key-form#security-key-registration[data-turbo="false"]',
      );
    });

    it("allows custom content in the block", async () => {
      const html = await helper.securityKeyCreationFormFor(user, (form) =>
        helper.contentTag("div", null, { class: "button-wrapper" }, true, () =>
          form.submit("Add", { class: "btn-primary" }),
        ),
      );

      const page = string(html);
      assertCss(page, "div.button-wrapper");
      assertCss(page, "input.btn-primary[type='submit']");
    });
  });

  describe("#login_with_security_key_form_for", () => {
    it("renders a form with webauthn_get element", async () => {
      const html = await helper.loginWithSecurityKeyFormFor("account", (form) =>
        form.submit("Use security key"),
      );

      const page = string(html);
      assertCss(page, "form");
      assertCss(
        page,
        "webauthn-get[data-options-url='/accounts/security_key_authentication_options']",
      );
      assertCss(page, HIDDEN_CREDENTIAL_FIELD);
      assertButton(page, "Use security key");
    });

    it("accepts options passed directly", async () => {
      const html = await helper.loginWithSecurityKeyFormFor(
        "account",
        { class: "two-factor-form", id: "security-key-auth", data: { turboMethod: "post" } },
        (form) => form.submit("Verify"),
      );

      assertCss(string(html), 'form.two-factor-form#security-key-auth[data-turbo-method="post"]');
    });

    it("allows custom content in the block", async () => {
      const html = await helper.loginWithSecurityKeyFormFor("account", (form) =>
        helper.safeJoin([
          helper.contentTag("p", "Authenticate with your security key"),
          form.submit("Authenticate"),
        ]),
      );

      const page = string(html);
      assertCss(page, "p", { text: "Authenticate with your security key" });
      assertButton(page, "Authenticate");
    });
  });
});
