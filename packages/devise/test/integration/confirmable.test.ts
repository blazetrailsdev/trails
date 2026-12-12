import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionMailer } from "@blazetrails/actionmailer";
import { TemplateError } from "@blazetrails/actionview";
import { days } from "@blazetrails/activesupport";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { Time } from "@blazetrails/date";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { ConfirmationsController } from "../../lib/app/controllers/devise/confirmations-controller.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown, storeTranslations, swap } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";
import { Admin } from "../trails-app/app/active-record/admin.js";
import { User } from "../trails-app/app/active-record/user.js";
import { Mailer } from "../trails-app/app/mailers/users/mailer.js";

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

const isAuthenticated = (scope: string) => (t.warden() as WardenProxy).isAuthenticated(scope);
const text = () => t.doc.documentElement.textContent.replace(/\s+/g, " ");

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await teardown(t);
});

describe("ConfirmationTest", () => {
  async function visitUserConfirmationWithToken(confirmationToken: string | null): Promise<void> {
    const path = t.userConfirmationPath({ confirmation_token: confirmationToken });
    await t.get(path, { headers: t.requestHeaders() });
    await t.followRedirects(path);
  }

  async function resendConfirmation(): Promise<void> {
    const user = await t.createUser({ confirm: false });
    ActionMailer.Base.deliveries.length = 0;

    await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
    await t.followRedirects(t.newUserSessionPath());
    const { href } = t.findLink("Didn't receive confirmation instructions?");
    await t.get(href, { headers: t.requestHeaders() });
    await t.followRedirects(href);

    t.findField("email").setAttribute("value", user.email!);
    await t.submitForm(t.findButton("Resend confirmation instructions"));
  }

  it("user should be able to request a new confirmation", async () => {
    await resendConfirmation();

    t.assertCurrentUrl("/users/sign-in");
    expect(text()).toContain(
      "You will receive an email with instructions for how to confirm your email address in a few minutes",
    );
    expect(ActionMailer.Base.deliveries.length).toEqual(1);
    expect(Array.from(ActionMailer.Base.deliveries[0].from() as string[])).toEqual([
      "please-change-me@config-initializers-devise.com",
    ]);
  });

  it("user should receive a confirmation from a custom mailer", async () => {
    vi.spyOn(User.prototype, "deviseMailer").mockReturnValue(Mailer);
    await resendConfirmation();
    expect(Array.from(ActionMailer.Base.deliveries[0].from() as string[])).toEqual([
      "custom@example.com",
    ]);
  });

  it("user with invalid confirmation token should not be able to confirm an account", async () => {
    await visitUserConfirmationWithToken("invalid_confirmation");
    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(t.doc.documentElement.textContent).toMatch(/Confirmation token(.*)invalid/);
  });

  it("user with valid confirmation token should not be able to confirm an account after the token has expired", async () => {
    await swap(Devise, { confirmWithin: days(3) }, async () => {
      const user = await t.createUser({ confirm: false, confirmation_sent_at: days(4).ago() });
      expect(user.isConfirmed()).toBeFalsy();
      await visitUserConfirmationWithToken(user.rawConfirmationToken());

      expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
      expect(t.doc.documentElement.textContent).toMatch(/needs to be confirmed within 3 days/);
      expect((await user.reload()).isConfirmed()).toBeFalsy();
      t.assertCurrentUrl(
        `/users/confirmation?confirmation_token=${String(user.rawConfirmationToken())}`,
      );
    });
  });

  it("user with valid confirmation token where the token has expired and with application router_name set to a different engine it should raise an error", async () => {
    const user = await t.createUser({ confirm: false, confirmation_sent_at: days(4).ago() });

    await swap(Devise, { confirmWithin: days(3), routerName: "fakeEngine" }, async () => {
      await expect(visitUserConfirmationWithToken(user.rawConfirmationToken())).rejects.toThrow(
        TemplateError,
      );
    });
  });

  it("user with valid confirmation token where the token has expired and with application router_name set to a different engine and route overrides back to main it shows the path", async () => {
    const user = await t.createUser({ confirm: false, confirmation_sent_at: days(4).ago() });

    await swap(Devise, { confirmWithin: days(3), routerName: "fakeEngine" }, async () => {
      const path = t.userOnMainAppConfirmationPath({
        confirmation_token: user.rawConfirmationToken(),
      });
      await t.get(path, { headers: t.requestHeaders() });
      await t.followRedirects(path);

      t.assertCurrentUrl(
        `/user_on_main_apps/confirmation?confirmation_token=${String(user.rawConfirmationToken())}`,
      );
    });
  });

  it("user with valid confirmation token where the token has expired with router overrides different engine it shows the path", async () => {
    const user = await t.createUser({ confirm: false, confirmation_sent_at: days(4).ago() });

    await swap(Devise, { confirmWithin: days(3) }, async () => {
      const path = t.userOnEngineConfirmationPath({
        confirmation_token: user.rawConfirmationToken(),
      });
      await t.get(path, { headers: t.requestHeaders() });
      await t.followRedirects(path);

      t.assertCurrentUrl(
        `/user_on_engines/confirmation?confirmation_token=${String(user.rawConfirmationToken())}`,
      );
    });
  });

  it("user with valid confirmation token should be able to confirm an account before the token has expired", async () => {
    await swap(Devise, { confirmWithin: days(3) }, async () => {
      const user = await t.createUser({ confirm: false, confirmation_sent_at: days(2).ago() });
      expect(user.isConfirmed()).toBeFalsy();
      await visitUserConfirmationWithToken(user.rawConfirmationToken());

      expect(text()).toContain("Your email address has been successfully confirmed.");
      t.assertCurrentUrl("/users/sign-in");
      expect((await user.reload()).isConfirmed()).toBeTruthy();
    });
  });

  it("user should be redirected to a custom path after confirmation", async () => {
    vi.spyOn(
      ConfirmationsController.prototype as unknown as {
        afterConfirmationPathFor(): Promise<string>;
      },
      "afterConfirmationPathFor",
    ).mockResolvedValue("/?custom=1");

    const user = await t.createUser({ confirm: false });
    await visitUserConfirmationWithToken(user.rawConfirmationToken());

    t.assertCurrentUrl("/?custom=1");
  });

  it("already confirmed user should not be able to confirm the account again", async () => {
    const user = await t.createUser({ confirm: false });
    user.confirmed_at = Time.now();
    await user.save();
    await visitUserConfirmationWithToken(user.rawConfirmationToken());

    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(text()).toContain("already confirmed");
  });

  it("already confirmed user should not be able to confirm the account again neither request confirmation", async () => {
    const user = await t.createUser({ confirm: false });
    user.confirmed_at = Time.now();
    await user.save();

    await visitUserConfirmationWithToken(user.rawConfirmationToken());
    expect(text()).toContain("already confirmed");

    t.findField("email").setAttribute("value", user.email!);
    await t.submitForm(t.findButton("Resend confirmation instructions"));
    expect(text()).toContain("already confirmed");
  });

  it("not confirmed user with setup to block without confirmation should not be able to sign in", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(0) }, async () => {
      await t.signInAsUser({ confirm: false });

      expect(text()).toContain("You have to confirm your email address before continuing");
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("not confirmed user redirect respects i18n locale set", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(0) }, async () => {
      await t.signInAsUser({ confirm: false, visit: t.newUserSessionPath({ locale: "pt-BR" }) });

      expect(text()).toContain("Você precisa confirmar seu email para continuar");
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("not confirmed user should not see confirmation message if invalid credentials are given", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(0) }, async () => {
      await t.signInAsUser({ confirm: false }, () => {
        t.findField("password").value = "invalid";
      });

      expect(text()).toContain("Invalid email or password");
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("not confirmed user but configured with some days to confirm should be able to sign in", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(1) }, async () => {
      await t.signInAsUser({ confirm: false });

      t.assertResponse(":success");
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });

  it("unconfirmed but signed in user should be redirected to their root path", async () => {
    await swap(Devise, { allowUnconfirmedAccessFor: days(1) }, async () => {
      const user = await t.signInAsUser({ confirm: false });

      await visitUserConfirmationWithToken(user.rawConfirmationToken());
      expect(text()).toContain("Your email address has been successfully confirmed.");
      t.assertCurrentUrl("/");
    });
  });

  it("user should be redirected to sign in page whenever signed in as another resource at same session already", async () => {
    await t.signInAsAdmin();

    const user = await t.createUser({ confirm: false });
    await visitUserConfirmationWithToken(user.rawConfirmationToken());

    t.assertCurrentUrl("/users/sign-in");
  });

  it("should not be able to confirm an email with a blank confirmation token", async () => {
    await visitUserConfirmationWithToken("");

    expect(t.doc.documentElement.textContent).toMatch(/Confirmation token can['’]t be blank/);
  });

  it("should not be able to confirm an email with a nil confirmation token", async () => {
    await visitUserConfirmationWithToken(null);

    expect(t.doc.documentElement.textContent).toMatch(/Confirmation token can['’]t be blank/);
  });

  it("should not be able to confirm user with blank confirmation token", async () => {
    const user = await t.createUser({ confirm: false });
    await user.updateAttribute("confirmation_token", "");

    await visitUserConfirmationWithToken("");

    expect(t.doc.documentElement.textContent).toMatch(/Confirmation token can['’]t be blank/);
  });

  it("should not be able to confirm user with nil confirmation token", async () => {
    const user = await t.createUser({ confirm: false });
    await user.updateAttribute("confirmation_token", null);

    await visitUserConfirmationWithToken(null);

    expect(t.doc.documentElement.textContent).toMatch(/Confirmation token can['’]t be blank/);
  });

  it("error message is configurable by resource name", async () => {
    await storeTranslations(
      "en",
      { devise: { failure: { user: { unconfirmed: "Not confirmed user" } } } },
      async () => {
        await t.signInAsUser({ confirm: false });
        expect(text()).toContain("Not confirmed user");
      },
    );
  });

  it("resent confirmation token with valid e-mail in JSON format should return empty and valid response", async () => {
    const user = await t.createUser({ confirm: false });
    await t.post(t.userConfirmationPath({ format: "json" }), {
      params: { user: { email: user.email } },
    });
    t.assertResponse(":success");
    expect(t.response.body).toEqual(JSON.stringify({}));
  });

  it("resent confirmation token with invalid e-mail in JSON format should return invalid response", async () => {
    await t.createUser({ confirm: false });
    await t.post(t.userConfirmationPath({ format: "json" }), {
      params: { user: { email: "invalid.test@test.com" } },
    });
    t.assertResponse(":unprocessable_entity");
    expect(t.response.body).toContain('{"errors":{');
  });

  it("confirm account with valid confirmation token in JSON format should return valid response", async () => {
    const user = await t.createUser({ confirm: false });
    await t.get(
      t.userConfirmationPath({ confirmation_token: user.rawConfirmationToken(), format: "json" }),
    );
    t.assertResponse(":success");
    expect(t.response.body).toContain('{"user":{');
  });

  it("confirm account with invalid confirmation token in JSON format should return invalid response", async () => {
    await t.createUser({ confirm: false });
    await t.get(
      t.userConfirmationPath({ confirmation_token: "invalid_confirmation", format: "json" }),
    );
    t.assertResponse(":unprocessable_entity");
    expect(t.response.body).toContain('{"confirmation_token":[');
  });

  it("when in paranoid mode and with a valid e-mail, should not say that the e-mail is valid", async () => {
    await swap(Devise, { paranoid: true }, async () => {
      const user = await t.createUser({ confirm: false });
      await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
      await t.followRedirects(t.newUserSessionPath());
      const { href } = t.findLink("Didn't receive confirmation instructions?");
      await t.get(href, { headers: t.requestHeaders() });
      await t.followRedirects(href);
      t.findField("email").setAttribute("value", user.email!);
      await t.submitForm(t.findButton("Resend confirmation instructions"));

      expect(text()).toContain(
        "If your email address exists in our database, you will receive an email with instructions for how to confirm your email address in a few minutes.",
      );
      t.assertCurrentUrl("/users/sign-in");
    });
  });

  it("when in paranoid mode and with a invalid e-mail, should not say that the e-mail is invalid", async () => {
    await swap(Devise, { paranoid: true }, async () => {
      await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
      await t.followRedirects(t.newUserSessionPath());
      const { href } = t.findLink("Didn't receive confirmation instructions?");
      await t.get(href, { headers: t.requestHeaders() });
      await t.followRedirects(href);
      t.findField("email").setAttribute("value", "idonthavethisemail@gmail.com");
      await t.submitForm(t.findButton("Resend confirmation instructions"));

      expect(text()).not.toContain("1 error prohibited this user from being saved:");
      expect(text()).not.toContain("Email not found");

      expect(text()).toContain(
        "If your email address exists in our database, you will receive an email with instructions for how to confirm your email address in a few minutes.",
      );
      t.assertCurrentUrl("/users/sign-in");
    });
  });
});

describe("ConfirmationOnChangeTest", () => {
  function createSecondAdmin(options: Record<string, unknown> = {}): Promise<Admin> {
    (t as unknown as { _admin: Admin | null })._admin = null;
    return t.createAdmin(options);
  }

  async function visitAdminConfirmationWithToken(confirmationToken: string | null): Promise<void> {
    const path = t.adminConfirmationPath({ confirmation_token: confirmationToken });
    await t.get(path, { headers: t.requestHeaders() });
    await t.followRedirects(path);
  }

  it("admin should be able to request a new confirmation after email changed", async () => {
    const admin = await t.createAdmin();
    await admin.update({ email: "new_test@example.com" });

    await t.get(t.newAdminSessionPath(), { headers: t.requestHeaders() });
    await t.followRedirects(t.newAdminSessionPath());
    const { href } = t.findLink("Didn't receive confirmation instructions?");
    await t.get(href, { headers: t.requestHeaders() });
    await t.followRedirects(href);

    t.findField("email").setAttribute("value", admin.unconfirmed_email!);
    await assertDifference(
      () => ActionMailer.Base.deliveries.length,
      1,
      () => t.submitForm(t.findButton("Resend confirmation instructions")),
    );

    t.assertCurrentUrl("/admin_area/sign-in");
    expect(text()).toContain(
      "You will receive an email with instructions for how to confirm your email address in a few minutes",
    );
  });

  it("admin with valid confirmation token should be able to confirm email after email changed", async () => {
    const admin = await t.createAdmin();
    await admin.update({ email: "new_test@example.com" });
    expect(admin.unconfirmed_email).toEqual("new_test@example.com");
    await visitAdminConfirmationWithToken(admin.rawConfirmationToken());

    expect(text()).toContain("Your email address has been successfully confirmed.");
    t.assertCurrentUrl("/admin_area/sign-in");
    expect((await admin.reload()).isConfirmed()).toBeTruthy();
    expect((await admin.reload()).isPendingReconfirmation()).toBeFalsy();
  });

  it("admin with previously valid confirmation token should not be able to confirm email after email changed again", async () => {
    let admin = await t.createAdmin();
    await admin.update({ email: "first_test@example.com" });
    expect(admin.unconfirmed_email).toEqual("first_test@example.com");

    const rawConfirmationToken = admin.rawConfirmationToken();
    admin = await Admin.find(admin.id);

    await admin.update({ email: "second_test@example.com" });
    expect(admin.unconfirmed_email).toEqual("second_test@example.com");

    await visitAdminConfirmationWithToken(rawConfirmationToken);
    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(t.doc.documentElement.textContent).toMatch(/Confirmation token(.*)invalid/);

    await visitAdminConfirmationWithToken(admin.rawConfirmationToken());
    expect(text()).toContain("Your email address has been successfully confirmed.");
    t.assertCurrentUrl("/admin_area/sign-in");
    expect((await admin.reload()).isConfirmed()).toBeTruthy();
    expect((await admin.reload()).isPendingReconfirmation()).toBeFalsy();
  });

  it("admin email should be unique also within unconfirmed_email", async () => {
    const admin = await t.createAdmin();
    await admin.update({ email: "new_admin_test@example.com" });
    expect(admin.unconfirmed_email).toEqual("new_admin_test@example.com");

    await createSecondAdmin({ email: "new_admin_test@example.com" });

    await visitAdminConfirmationWithToken(admin.rawConfirmationToken());
    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(t.doc.documentElement.textContent).toMatch(/Email.*already.*taken/);
    expect((await admin.reload()).isPendingReconfirmation()).toBeTruthy();
  });

  it('concurrent "update email" requests should not allow confirming a victim email address', async () => {
    const attackerEmail = "attacker@example.com";
    const victimEmail = "victim@example.com";

    let attacker = await t.createAdmin();
    await attacker.updateBang({ email: attackerEmail });

    attacker = (await Admin.findBy({ id: attacker.id })) as Admin;

    await Admin.where({ id: attacker.id }).updateAll({
      unconfirmed_email: victimEmail,
      confirmation_token: "different token",
    });

    await attacker.updateBang({ email: attackerEmail });
    const attackerToken = attacker.rawConfirmationToken();
    await visitAdminConfirmationWithToken(attackerToken);

    await attacker.reload();
    expect(attacker.isConfirmed()).toBeTruthy();
    expect(attacker.email).toEqual(attackerEmail);
  });
});
