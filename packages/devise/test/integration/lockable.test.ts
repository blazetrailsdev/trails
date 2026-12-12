import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryAllByRole } from "@testing-library/dom";
import { ActionMailer } from "@blazetrails/actionmailer";
import { ActionController } from "@blazetrails/actionpack";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { storeTranslations, swap } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";
import { User } from "../trails-app/app/active-record/user.js";
import { Mailer } from "../trails-app/app/mailers/users/mailer.js";

useDeviseSchema();

let t: IntegrationTest & RouteHelpers;

const text = () => t.doc.documentElement.textContent.replace(/\s+/g, " ");

beforeEach(async ({ task }) => {
  t = new IntegrationTest(task.name) as IntegrationTest & RouteHelpers;
  await t.beforeSetup();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await t.beforeTeardown();
});

describe("LockTest", () => {
  async function visitUserUnlockWithToken(unlockToken: string): Promise<void> {
    const path = t.userUnlockPath({ unlock_token: unlockToken });
    await t.get(path, { headers: t.requestHeaders() });
    await t.followRedirects(path);
  }

  async function sendUnlockRequest(): Promise<void> {
    const user = await t.createUser({ locked: true });
    ActionMailer.Base.deliveries.length = 0;

    await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
    await t.followRedirects(t.newUserSessionPath());
    const { href } = t.findLink("Didn't receive unlock instructions?");
    await t.get(href, { headers: t.requestHeaders() });
    await t.followRedirects(href);

    vi.spyOn(Devise, "friendlyToken").mockReturnValue("abcdef");
    t.findField("email").setAttribute("value", user.email!);
    await t.submitForm(t.findButton("Resend unlock instructions"));
  }

  it("user should be able to request a new unlock token", async () => {
    await sendUnlockRequest();

    t.assertTemplate("devise/sessions/new");
    expect(text()).toContain(
      "You will receive an email with instructions for how to unlock your account in a few minutes",
    );

    const mail = ActionMailer.Base.deliveries.at(-1)!;
    expect(ActionMailer.Base.deliveries.length).toEqual(1);
    expect(Array.from(mail.from() as string[])).toEqual([
      "please-change-me@config-initializers-devise.com",
    ]);
    expect(mail.body().encoded()).toMatch(t.userUnlockPath({ unlock_token: "abcdef" }));
  });

  it("user should receive the instructions from a custom mailer", async () => {
    vi.spyOn(User.prototype, "deviseMailer").mockReturnValue(Mailer);

    await sendUnlockRequest();

    expect(Array.from(ActionMailer.Base.deliveries[0].from() as string[])).toEqual([
      "custom@example.com",
    ]);
  });

  it("unlocked user should not be able to request a unlock token", async () => {
    const user = await t.createUser({ locked: false });
    ActionMailer.Base.deliveries.length = 0;

    await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
    await t.followRedirects(t.newUserSessionPath());
    const { href } = t.findLink("Didn't receive unlock instructions?");
    await t.get(href, { headers: t.requestHeaders() });
    await t.followRedirects(href);

    t.findField("email").setAttribute("value", user.email!);
    await t.submitForm(t.findButton("Resend unlock instructions"));

    t.assertTemplate("devise/unlocks/new");
    expect(text()).toContain("not locked");
    expect(ActionMailer.Base.deliveries.length).toEqual(0);
  });

  it("unlocked pages should not be available if email strategy is disabled", async () => {
    await t.get("/admin_area/sign-in", { headers: t.requestHeaders() });
    await t.followRedirects("/admin_area/sign-in");

    expect(
      queryAllByRole(t.doc.body, "link", { name: /Didn't receive unlock instructions\?/i }),
    ).toBeEmpty();

    await expect(async () =>
      t.get(t.newAdminUnlockPath(), { headers: t.requestHeaders() }),
    ).rejects.toThrow(TypeError);

    await expect(t.get("/admin_area/unlock/new", { headers: t.requestHeaders() })).rejects.toThrow(
      ActionController.RoutingError,
    );
  });

  it("user with invalid unlock token should not be able to unlock an account", async () => {
    await visitUserUnlockWithToken("invalid_token");

    t.assertResponse(":success");
    t.assertCurrentUrl("/users/unlock?unlock_token=invalid_token");
    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(t.doc.documentElement.textContent).toMatch(/Unlock token(.*)invalid/);
  });

  it("locked user should be able to unlock account", async () => {
    const user = await t.createUser();
    const raw = (await user.lockAccessBang()) as string;
    await visitUserUnlockWithToken(raw);

    t.assertCurrentUrl("/users/sign-in");
    expect(text()).toContain(
      "Your account has been unlocked successfully. Please sign in to continue.",
    );
    expect((await user.reload()).isAccessLocked()).toBeFalsy();
  });

  it("user should not send a new e-mail if already locked", async () => {
    const user = await t.createUser({ locked: true });
    user.failed_attempts = User.maximumAttempts + 1;
    await user.saveBang();

    ActionMailer.Base.deliveries.length = 0;

    await t.signInAsUser({ password: "invalid" });
    expect(text()).toContain("Your account is locked.");
    expect(ActionMailer.Base.deliveries).toBeEmpty();
  });

  it("error message is configurable by resource name", async () => {
    await storeTranslations(
      "en",
      { devise: { failure: { user: { locked: "You are locked!" } } } },
      async () => {
        const user = await t.createUser({ locked: true });
        user.failed_attempts = User.maximumAttempts + 1;
        await user.saveBang();

        await t.signInAsUser({ password: "invalid" });
        expect(text()).toContain("You are locked!");
      },
    );
  });

  it("user should not be able to sign in when locked", async () => {
    await storeTranslations(
      "en",
      { devise: { failure: { user: { locked: "You are locked!" } } } },
      async () => {
        const user = await t.createUser({ locked: true });
        user.failed_attempts = User.maximumAttempts + 1;
        await user.saveBang();

        await t.signInAsUser({ password: "123456" });
        expect(text()).toContain("You are locked!");
      },
    );
  });

  it("user should be able to request a new unlock token via JSON request and should return empty and valid response", async () => {
    const user = await t.createUser({ locked: true });
    ActionMailer.Base.deliveries.length = 0;

    await t.post(t.userUnlockPath({ format: "json" }), { params: { user: { email: user.email } } });
    t.assertResponse(":success");
    expect(t.response.body).toEqual(JSON.stringify({}));
    expect(ActionMailer.Base.deliveries.length).toEqual(1);
  });

  it("unlocked user should not be able to request a unlock token via JSON request", async () => {
    const user = await t.createUser({ locked: false });
    ActionMailer.Base.deliveries.length = 0;

    await t.post(t.userUnlockPath({ format: "json" }), { params: { user: { email: user.email } } });
    t.assertResponse(":unprocessable_entity");
    expect(t.response.body).toContain('{"errors":{');
    expect(ActionMailer.Base.deliveries.length).toEqual(0);
  });

  it("user with valid unlock token should be able to unlock account via JSON request", async () => {
    const user = await t.createUser();
    const raw = await user.lockAccessBang();
    expect(user.isAccessLocked()).toBeTruthy();
    await t.get(t.userUnlockPath({ format: "json", unlock_token: raw }));
    t.assertResponse(":success");
    expect(t.response.body).toContain('{"user":{');
  });

  it("user with invalid unlock token should not be able to unlock the account via JSON request", async () => {
    await t.get(t.userUnlockPath({ format: "json", unlock_token: "invalid_token" }));
    t.assertResponse(":unprocessable_entity");
    expect(t.response.body).toContain('{"unlock_token":[');
  });

  it("in paranoid mode, when trying to unlock a user that exists it should not say that it exists if it is locked", async () => {
    await swap(Devise, { paranoid: true }, async () => {
      const user = await t.createUser({ locked: true });

      await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
      await t.followRedirects(t.newUserSessionPath());
      const { href } = t.findLink("Didn't receive unlock instructions?");
      await t.get(href, { headers: t.requestHeaders() });
      await t.followRedirects(href);

      t.findField("email").setAttribute("value", user.email!);
      await t.submitForm(t.findButton("Resend unlock instructions"));

      t.assertCurrentUrl("/users/sign-in");
      expect(text()).toContain(
        "If your account exists, you will receive an email with instructions for how to unlock it in a few minutes.",
      );
    });
  });

  it("in paranoid mode, when trying to unlock a user that exists it should not say that it exists if it is not locked", async () => {
    await swap(Devise, { paranoid: true }, async () => {
      const user = await t.createUser({ locked: false });

      await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
      await t.followRedirects(t.newUserSessionPath());
      const { href } = t.findLink("Didn't receive unlock instructions?");
      await t.get(href, { headers: t.requestHeaders() });
      await t.followRedirects(href);

      t.findField("email").setAttribute("value", user.email!);
      await t.submitForm(t.findButton("Resend unlock instructions"));

      t.assertCurrentUrl("/users/sign-in");
      expect(text()).toContain(
        "If your account exists, you will receive an email with instructions for how to unlock it in a few minutes.",
      );
    });
  });

  it("in paranoid mode, when trying to unlock a user that does not exists it should not say that it does not exists", async () => {
    await swap(Devise, { paranoid: true }, async () => {
      await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
      await t.followRedirects(t.newUserSessionPath());
      const { href } = t.findLink("Didn't receive unlock instructions?");
      await t.get(href, { headers: t.requestHeaders() });
      await t.followRedirects(href);

      t.findField("email").setAttribute("value", "arandomemail@hotmail.com");
      await t.submitForm(t.findButton("Resend unlock instructions"));

      expect(text()).not.toContain("1 error prohibited this user from being saved:");
      expect(text()).not.toContain("Email not found");
      t.assertCurrentUrl("/users/sign-in");

      expect(text()).toContain(
        "If your account exists, you will receive an email with instructions for how to unlock it in a few minutes.",
      );
    });
  });

  it("in paranoid mode, when locking a user that exists it should not say that the user was locked", async () => {
    await swap(Devise, { paranoid: true, maximumAttempts: 1 }, async () => {
      const user = await t.createUser({ locked: false });

      await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
      await t.followRedirects(t.newUserSessionPath());
      t.findField("email").setAttribute("value", user.email!);
      t.findField("password").value = "abadpassword";
      await t.submitForm(t.findButton("Log in"));

      t.findField("email").setAttribute("value", user.email!);
      t.findField("password").value = "abadpassword";
      await t.submitForm(t.findButton("Log in"));

      t.assertCurrentUrl("/users/sign-in");
      expect(text()).not.toContain("locked");
    });
  });
});
