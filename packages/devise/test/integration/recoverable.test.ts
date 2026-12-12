import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionMailer } from "@blazetrails/actionmailer";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown, swap, swapModelConfig } from "../support/helpers.js";
import { IntegrationTest } from "../support/http-method-compatibility.js";
import type { RouteHelpers } from "../support/integration.js";
import "../support/integration.js";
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

describe("PasswordTest", () => {
  async function visitNewPasswordPath(): Promise<void> {
    await t.get(t.newUserSessionPath(), { headers: t.requestHeaders() });
    await t.followRedirects(t.newUserSessionPath());
    const { href } = t.findLink("Forgot your password?");
    await t.get(href, { headers: t.requestHeaders() });
    await t.followRedirects(href);
  }

  async function requestForgotPassword(block?: () => void): Promise<void> {
    await visitNewPasswordPath();
    t.assertResponse(":success");
    expect(await isAuthenticated("user")).toBeFalsy();

    t.findField("email").setAttribute("value", "user@test.com");
    block?.();

    vi.spyOn(Devise, "friendlyToken").mockReturnValue("abcdef");
    await t.submitForm(t.findButton("Send me password reset instructions"));
  }

  async function resetPassword(
    options: { visit?: boolean; resetPasswordToken?: string } = {},
    block?: () => void,
  ): Promise<void> {
    if (options.visit !== false) {
      const path = t.editUserPasswordPath({
        reset_password_token: options.resetPasswordToken ?? "abcdef",
      });
      await t.get(path, { headers: t.requestHeaders() });
      await t.followRedirects(path);
      t.assertResponse(":success");
    }

    t.findField("New password").value = "987654321";
    t.findField("Confirm new password").value = "987654321";
    block?.();
    await t.submitForm(t.findButton("Change my password"));
  }

  it("reset password should send to user record email and avoid case mapping collisions", async () => {
    await t.createUser({ email: "user@github.com" });

    await requestForgotPassword(() => {
      t.findField("email").setAttribute("value", "user@gıthub.com");
    });

    const mail = ActionMailer.Base.deliveries.at(-1)!;
    expect(Array.from(mail.to() as string[])).toEqual(["user@github.com"]);
  });

  it("reset password with email of different case should succeed when email is in the list of case insensitive keys", async () => {
    await t.createUser({ email: "Foo@Bar.com" });

    await requestForgotPassword(() => {
      t.findField("email").setAttribute("value", "foo@bar.com");
    });

    t.assertCurrentUrl("/users/sign-in");
    expect(text()).toContain(
      "You will receive an email with instructions on how to reset your password in a few minutes.",
    );
  });

  it("reset password with email should send an email from a custom mailer", async () => {
    await t.createUser({ email: "Foo@Bar.com" });

    vi.spyOn(User.prototype, "deviseMailer").mockReturnValue(Mailer);
    await requestForgotPassword(() => {
      t.findField("email").setAttribute("value", "foo@bar.com");
    });

    const mail = ActionMailer.Base.deliveries.at(-1)!;
    expect(Array.from(mail.from() as string[])).toEqual(["custom@example.com"]);
    expect(mail.body().encoded()).toMatch(
      t.editUserPasswordPath({ reset_password_token: "abcdef" }),
    );
  });

  it("reset password with email of different case should fail when email is NOT the list of case insensitive keys", async () => {
    await swap(Devise, { caseInsensitiveKeys: [] }, async () => {
      await t.createUser({ email: "Foo@Bar.com" });

      await requestForgotPassword(() => {
        t.findField("email").setAttribute("value", "foo@bar.com");
      });

      t.assertResponse(":success");
      t.assertCurrentUrl("/users/password");
      expect(t.doc.querySelector("input[type=email][value='foo@bar.com']")).not.toBeNull();
      expect(text()).toContain("not found");
    });
  });

  it("reset password with email with extra whitespace should succeed when email is in the list of strip whitespace keys", async () => {
    await t.createUser({ email: "foo@bar.com" });

    await requestForgotPassword(() => {
      t.findField("email").setAttribute("value", " foo@bar.com ");
    });

    t.assertCurrentUrl("/users/sign-in");
    expect(text()).toContain(
      "You will receive an email with instructions on how to reset your password in a few minutes.",
    );
  });

  it("reset password with email with extra whitespace should fail when email is NOT the list of strip whitespace keys", async () => {
    await swap(Devise, { stripWhitespaceKeys: [] }, async () => {
      await t.createUser({ email: "foo@bar.com" });

      await requestForgotPassword(() => {
        t.findField("email").setAttribute("value", " foo@bar.com ");
      });

      t.assertResponse(":success");
      t.assertCurrentUrl("/users/password");
      expect(t.doc.querySelector("input[type=email][value=' foo@bar.com ']")).not.toBeNull();
      expect(text()).toContain("not found");
    });
  });

  it("authenticated user should not be able to visit forgot password page", async () => {
    await t.signInAsUser();
    expect(await isAuthenticated("user")).toBeTruthy();

    await t.get(t.newUserPasswordPath());

    t.assertResponse(":redirect");
    t.assertRedirectedTo(t.rootPath());
  });

  it("not authenticated user should be able to request a forgot password", async () => {
    await t.createUser();
    await requestForgotPassword();

    t.assertCurrentUrl("/users/sign-in");
    expect(text()).toContain(
      "You will receive an email with instructions on how to reset your password in a few minutes.",
    );
  });

  it("not authenticated user with invalid email should receive an error message", async () => {
    await requestForgotPassword(() => {
      t.findField("email").setAttribute("value", "invalid.test@test.com");
    });

    t.assertResponse(":success");
    t.assertCurrentUrl("/users/password");
    expect(t.doc.querySelector("input[type=email][value='invalid.test@test.com']")).not.toBeNull();
    expect(text()).toContain("not found");
  });

  it("authenticated user should not be able to visit edit password page", async () => {
    await t.signInAsUser();
    await t.get(t.editUserPasswordPath());
    t.assertResponse(":redirect");
    t.assertRedirectedTo(t.rootPath());
    expect(await isAuthenticated("user")).toBeTruthy();
  });

  it("not authenticated user without a reset password token should not be able to visit the page", async () => {
    await t.get(t.editUserPasswordPath());
    t.assertResponse(":redirect");
    t.assertRedirectedTo("/users/sign-in");
  });

  it("not authenticated user with invalid reset password token should not be able to change their password", async () => {
    const user = await t.createUser();
    await resetPassword({ resetPasswordToken: "invalid_reset_password" });

    t.assertResponse(":success");
    t.assertCurrentUrl("/users/password");
    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(t.doc.documentElement.textContent).toMatch(/Reset password token(.*)invalid/);
    expect(await (await user.reload()).isValidPassword("987654321")).toBeFalsy();
  });

  it("not authenticated user with valid reset password token but invalid password should not be able to change their password", async () => {
    const user = await t.createUser();
    await requestForgotPassword();
    await resetPassword({}, () => {
      t.findField("Confirm new password").value = "other_password";
    });

    t.assertResponse(":success");
    t.assertCurrentUrl("/users/password");
    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(t.doc.documentElement.textContent).toMatch(
      /Password confirmation doesn['’]t match Password/,
    );
    expect(await (await user.reload()).isValidPassword("987654321")).toBeFalsy();
  });

  it("not authenticated user with valid data should be able to change their password", async () => {
    const user = await t.createUser();
    await requestForgotPassword();
    await resetPassword();

    t.assertCurrentUrl("/");
    expect(text()).toContain("Your password has been changed successfully. You are now signed in.");
    expect(await (await user.reload()).isValidPassword("987654321")).toBeTruthy();
  });

  it("after entering invalid data user should still be able to change their password", async () => {
    const user = await t.createUser();
    await requestForgotPassword();

    await resetPassword({}, () => {
      t.findField("Confirm new password").value = "other_password";
    });
    t.assertResponse(":success");
    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(await (await user.reload()).isValidPassword("987654321")).toBeFalsy();

    await resetPassword({ visit: false });
    expect(text()).toContain("Your password has been changed successfully.");
    expect(await (await user.reload()).isValidPassword("987654321")).toBeTruthy();
  });

  it("sign in user automatically after changing its password", async () => {
    await t.createUser();
    await requestForgotPassword();
    await resetPassword();

    expect(await isAuthenticated("user")).toBeTruthy();
  });

  it("does not sign in user automatically after changing its password if config.sign_in_after_reset_password is false", async () => {
    await swap(Devise, { signInAfterResetPassword: false }, async () => {
      await t.createUser();
      await requestForgotPassword();
      await resetPassword();

      expect(text()).toContain("Your password has been changed successfully.");
      expect(text()).not.toContain("You are now signed in.");
      expect(t.request.path).toEqual(t.newUserSessionPath());
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("does not sign in user automatically after changing its password if resource_class.sign_in_after_reset_password is false", async () => {
    await swapModelConfig(User, { signInAfterResetPassword: false }, async () => {
      await t.createUser();
      await requestForgotPassword();
      await resetPassword();

      expect(text()).toContain("Your password has been changed successfully");
      expect(text()).not.toContain("You are now signed in.");
      expect(t.request.path).toEqual(t.newUserSessionPath());
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("sign in user automatically after changing its password if resource_class.sign_in_after_reset_password is true", async () => {
    await swap(Devise, { signInAfterResetPassword: false }, async () => {
      await swapModelConfig(User, { signInAfterResetPassword: true }, async () => {
        await t.createUser();
        await requestForgotPassword();
        await resetPassword();

        expect(await isAuthenticated("user")).toBeTruthy();
      });
    });
  });

  it("does not sign in user automatically after changing its password if it's locked and unlock strategy is :none or :time", async () => {
    for (const strategy of ["none", "time"]) {
      await swap(Devise, { unlockStrategy: strategy }, async () => {
        await t.createUser({ locked: true });
        await requestForgotPassword();
        await resetPassword();

        expect(text()).toContain("Your password has been changed successfully.");
        expect(text()).not.toContain("You are now signed in.");
        expect(t.request.path).toEqual(t.newUserSessionPath());
        expect(await isAuthenticated("user")).toBeFalsy();
      });
    }
  });

  it("unlocks and signs in locked user automatically after changing it's password if unlock strategy is :email", async () => {
    await swap(Devise, { unlockStrategy: "email" }, async () => {
      const user = await t.createUser({ locked: true });
      await requestForgotPassword();
      await resetPassword();

      expect(text()).toContain("Your password has been changed successfully.");
      expect((await user.reload()).isAccessLocked()).toBeFalsy();
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });

  it("unlocks and signs in locked user automatically after changing it's password if unlock strategy is :both", async () => {
    await swap(Devise, { unlockStrategy: "both" }, async () => {
      const user = await t.createUser({ locked: true });
      await requestForgotPassword();
      await resetPassword();

      expect(text()).toContain("Your password has been changed successfully.");
      expect((await user.reload()).isAccessLocked()).toBeFalsy();
      expect(await isAuthenticated("user")).toBeTruthy();
    });
  });

  it("reset password request with valid e-mail in JSON format should return empty and valid response", async () => {
    await t.createUser();
    await t.post(t.userPasswordPath({ format: "json" }), {
      params: { user: { email: "user@test.com" } },
    });
    t.assertResponse(":success");
    expect(t.response.body).toEqual(JSON.stringify({}));
  });

  it("reset password request with invalid e-mail in JSON format should return valid response", async () => {
    await t.createUser();
    await t.post(t.userPasswordPath({ format: "json" }), {
      params: { user: { email: "invalid.test@test.com" } },
    });
    t.assertResponse(":unprocessable_entity");
    expect(t.response.body).toContain('{"errors":{');
  });

  it("reset password request with invalid e-mail in JSON format should return empty and valid response in paranoid mode", async () => {
    await swap(Devise, { paranoid: true }, async () => {
      await t.createUser();
      await t.post(t.userPasswordPath({ format: "json" }), {
        params: { user: { email: "invalid@test.com" } },
      });
      t.assertResponse(":success");
      expect(t.response.body).toEqual(JSON.stringify({}));
    });
  });

  it("change password with valid parameters in JSON format should return valid response", async () => {
    await t.createUser();
    await requestForgotPassword();
    const user = {
      reset_password_token: "abcdef",
      password: "987654321",
      passwordConfirmation: "987654321",
    };
    await t.put(t.userPasswordPath({ format: "json" }), { params: { user } });
    t.assertResponse(":success");
    expect(await isAuthenticated("user")).toBeTruthy();
  });

  it("change password with invalid token in JSON format should return invalid response", async () => {
    await t.createUser();
    await requestForgotPassword();
    const user = {
      reset_password_token: "invalid.token",
      password: "987654321",
      passwordConfirmation: "987654321",
    };
    await t.put(t.userPasswordPath({ format: "json" }), { params: { user } });
    t.assertResponse(":unprocessable_entity");
    expect(t.response.body).toContain('{"errors":{');
  });

  it("change password with invalid new password in JSON format should return invalid response", async () => {
    const user = await t.createUser();
    await requestForgotPassword();
    const { reset_password_token } = await user.reload();
    await t.put(t.userPasswordPath({ format: "json" }), {
      params: { user: { reset_password_token, password: "", passwordConfirmation: "987654321" } },
    });
    t.assertResponse(":unprocessable_entity");
    expect(t.response.body).toContain('{"errors":{');
  });

  it("when in paranoid mode and with an invalid e-mail, asking to reset a password should display a message that does not indicates that the e-mail does not exists in the database", async () => {
    await swap(Devise, { paranoid: true }, async () => {
      await visitNewPasswordPath();
      t.findField("email").setAttribute("value", "arandomemail@test.com");
      await t.submitForm(t.findButton("Send me password reset instructions"));

      expect(text()).not.toContain("1 error prohibited this user from being saved:");
      expect(text()).not.toContain("Email not found");
      expect(text()).toContain(
        "If your email address exists in our database, you will receive a password recovery link at your email address in a few minutes.",
      );
      t.assertCurrentUrl("/users/sign-in");
    });
  });

  it("when in paranoid mode and with a valid e-mail, asking to reset password should display a message that does not indicates that the email exists in the database and redirect to the failure route", async () => {
    await swap(Devise, { paranoid: true }, async () => {
      const user = await t.createUser();
      await visitNewPasswordPath();
      t.findField("email").setAttribute("value", user.email!);
      await t.submitForm(t.findButton("Send me password reset instructions"));

      expect(text()).toContain(
        "If your email address exists in our database, you will receive a password recovery link at your email address in a few minutes.",
      );
      t.assertCurrentUrl("/users/sign-in");
    });
  });

  it("after recovering a password, should set failed attempts to 0", async () => {
    const user = await t.createUser();
    await user.updateAttribute("failed_attempts", 10);

    expect(user.failed_attempts).toEqual(10);
    await requestForgotPassword();
    await resetPassword();

    expect(await isAuthenticated("user")).toBeTruthy();
    await user.reload();
    expect(user.failed_attempts).toEqual(0);
  });
});
