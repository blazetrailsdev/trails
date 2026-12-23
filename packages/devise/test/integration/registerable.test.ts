import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActionMailer } from "@blazetrails/actionmailer";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import "../test-helper.js";
import { Devise } from "../../lib/index.js";
import { RegistrationsController } from "../../lib/app/controllers/devise/registrations-controller.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { teardown, swap, swapModelConfig } from "../support/helpers.js";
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

describe("RegistrationTest", () => {
  it("a guest admin should be able to sign in successfully", async () => {
    await t.get(t.newAdminSessionPath());
    const { href } = t.findLink("Sign up");
    await t.get(href, { headers: t.requestHeaders() });
    await t.followRedirects(href);

    t.assertTemplate("registrations/new");

    t.findField("email").setAttribute("value", "new_user@test.com");
    t.findField("password").value = "new_user123";
    t.findField("password confirmation").value = "new_user123";
    await t.submitForm(t.findButton("Sign up"));

    expect(text()).toContain("You have signed up successfully");
    expect(await isAuthenticated("admin")).toBeTruthy();
    t.assertCurrentUrl("/admin_area/home");

    const admin = (await Admin.toAdapter().findFirst({ order: ["id", "desc"] }))!;
    expect(admin.email).toEqual("new_user@test.com");
  });

  it("a guest admin should be able to sign in and be redirected to a custom location", async () => {
    vi.spyOn(
      RegistrationsController.prototype as unknown as Record<string, () => unknown>,
      "afterSignUpPathFor",
    ).mockReturnValue("/?custom=1");
    await t.get(t.newAdminSessionPath());
    const { href } = t.findLink("Sign up");
    await t.get(href, { headers: t.requestHeaders() });
    await t.followRedirects(href);

    t.findField("email").setAttribute("value", "new_user@test.com");
    t.findField("password").value = "new_user123";
    t.findField("password confirmation").value = "new_user123";
    await t.submitForm(t.findButton("Sign up"));

    expect(text()).toContain("Welcome! You have signed up successfully.");
    expect(await isAuthenticated("admin")).toBeTruthy();
    t.assertCurrentUrl("/?custom=1");
  });

  it("a guest admin should not see a warning about minimum password length", async () => {
    await t.get(t.newAdminSessionPath());
    expect(text()).not.toContain("characters minimum");
  });

  async function userSignUp(): Promise<void> {
    ActionMailer.Base.deliveries.length = 0;

    await t.get(t.newUserRegistrationPath());

    t.findField("email").setAttribute("value", "new_user@test.com");
    t.findField("password").value = "new_user123";
    t.findField("password confirmation").value = "new_user123";
    await t.submitForm(t.findButton("Sign up"));
  }

  it("a guest user should see a warning about minimum password length", async () => {
    await t.get(t.newUserRegistrationPath());
    expect(text()).toContain("7 characters minimum");
  });

  it("a guest user should be able to sign up successfully and be blocked by confirmation", async () => {
    await userSignUp();

    expect(text()).toContain(
      "A message with a confirmation link has been sent to your email address. Please follow the link to activate your account.",
    );
    expect(text()).not.toContain("You have to confirm your account before continuing");
    t.assertCurrentUrl("/");

    expect(await isAuthenticated("user")).toBeFalsy();

    const user = (await User.toAdapter().findFirst({ order: ["id", "desc"] }))!;
    expect(user.email).toEqual("new_user@test.com");
    expect(user.isConfirmed()).toBeFalsy();
  });

  it("a guest user should receive the confirmation instructions from the default mailer", async () => {
    await userSignUp();
    expect(Array.from(ActionMailer.Base.deliveries[0].from() as string[])).toEqual([
      "please-change-me@config-initializers-devise.com",
    ]);
  });

  it("a guest user should receive the confirmation instructions from a custom mailer", async () => {
    vi.spyOn(
      User.prototype as unknown as Record<string, () => unknown>,
      "deviseMailer",
    ).mockReturnValue(Mailer);
    await userSignUp();
    expect(Array.from(ActionMailer.Base.deliveries[0].from() as string[])).toEqual([
      "custom@example.com",
    ]);
  });

  it("a guest user should be blocked by confirmation and redirected to a custom path", async () => {
    vi.spyOn(
      RegistrationsController.prototype as unknown as Record<string, () => unknown>,
      "afterInactiveSignUpPathFor",
    ).mockReturnValue("/?custom=1");
    await t.get(t.newUserRegistrationPath());

    t.findField("email").setAttribute("value", "new_user@test.com");
    t.findField("password").value = "new_user123";
    t.findField("password confirmation").value = "new_user123";
    await t.submitForm(t.findButton("Sign up"));

    t.assertCurrentUrl("/?custom=1");
    expect(await isAuthenticated("user")).toBeFalsy();
  });

  it("a guest user cannot sign up with invalid information", async () => {
    await t.get(t.newUserRegistrationPath());

    t.findField("email").setAttribute("value", "invalid_email");
    t.findField("password").value = "new_user123";
    t.findField("password confirmation").value = "new_user321";
    await t.submitForm(t.findButton("Sign up"));

    t.assertTemplate("registrations/new");
    expect(t.doc.querySelector("#error_explanation")).not.toBeNull();
    expect(text()).toContain("Email is invalid");
    expect(t.doc.documentElement.textContent).toMatch(
      /Password confirmation doesn['’]t match Password/,
    );
    expect(text()).toContain("2 errors prohibited");
    expect(await User.toAdapter().findFirst()).toBeNil();

    expect(await isAuthenticated("user")).toBeFalsy();
  });

  it("a guest should not sign up with email/password that already exists", async () => {
    await t.createUser();
    await t.get(t.newUserRegistrationPath());

    t.findField("email").setAttribute("value", "user@test.com");
    t.findField("password").value = "123456";
    t.findField("password confirmation").value = "123456";
    await t.submitForm(t.findButton("Sign up"));

    t.assertCurrentUrl("/users");
    expect(t.doc.documentElement.textContent).toMatch(/Email.*already.*taken/);

    expect(await isAuthenticated("user")).toBeFalsy();
  });

  it("a guest should not be able to change account", async () => {
    await t.get(t.editUserRegistrationPath());
    t.assertRedirectedTo(t.newUserSessionPath());
    await t.followRedirectBang();
    expect(text()).toContain("You need to sign in or sign up before continuing.");
  });

  it("a signed in user should not be able to access sign up", async () => {
    await t.signInAsUser();
    await t.get(t.newUserRegistrationPath());
    t.assertRedirectedTo(t.rootPath());
  });

  it("a signed in user should be able to edit their account", async () => {
    await t.signInAsUser();
    await t.get(t.editUserRegistrationPath());

    t.findField("email").setAttribute("value", "user.new@example.com");
    t.findField("current password").value = "12345678";
    await t.submitForm(t.findButton("Update"));

    t.assertCurrentUrl("/");
    expect(text()).toContain("Your account has been updated successfully.");

    expect((await User.toAdapter().findFirst())!.email).toEqual("user.new@example.com");
  });

  it("a signed in user should still be able to use the website after changing their password", async () => {
    await t.signInAsUser();
    await t.get(t.editUserRegistrationPath());

    t.findField("password").value = "1234567890";
    t.findField("password confirmation").value = "1234567890";
    t.findField("current password").value = "12345678";
    await t.submitForm(t.findButton("Update"));

    expect(text()).toContain("Your account has been updated successfully.");
    await t.get(t.usersPath());
    expect(await isAuthenticated("user")).toBeTruthy();
  });

  it("a signed in user should not be able to use the website after changing their password if config.sign_in_after_change_password is false", async () => {
    await swap(Devise, { signInAfterChangePassword: false }, async () => {
      await t.signInAsUser();
      await t.get(t.editUserRegistrationPath());

      t.findField("password").value = "1234567890";
      t.findField("password confirmation").value = "1234567890";
      t.findField("current password").value = "12345678";
      await t.submitForm(t.findButton("Update"));

      expect(text()).toContain(
        "Your account has been updated successfully, but since your password was changed, you need to sign in again.",
      );
      expect(t.request.path).toEqual(t.newUserSessionPath());
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("a signed in user should not be able to use the website after changing their password if resource_class.sign_in_after_change_password is false", async () => {
    await swapModelConfig(User, { signInAfterChangePassword: false }, async () => {
      await t.signInAsUser();
      await t.get(t.editUserRegistrationPath());

      t.findField("password").value = "1234567890";
      t.findField("password confirmation").value = "1234567890";
      t.findField("current password").value = "12345678";
      await t.submitForm(t.findButton("Update"));

      expect(text()).toContain(
        "Your account has been updated successfully, but since your password was changed, you need to sign in again.",
      );
      expect(t.request.path).toEqual(t.newUserSessionPath());
      expect(await isAuthenticated("user")).toBeFalsy();
    });
  });

  it("a signed in user should be able to use the website after changing its email with config.sign_in_after_change_password is false", async () => {
    await swap(Devise, { signInAfterChangePassword: false }, async () => {
      await t.signInAsUser();
      await t.get(t.editUserRegistrationPath());

      t.findField("email").setAttribute("value", "user.new@example.com");
      t.findField("current password").value = "12345678";
      await t.submitForm(t.findButton("Update"));

      t.assertCurrentUrl("/");
      expect(text()).toContain("Your account has been updated successfully.");

      expect(await isAuthenticated("user")).toBeTruthy();
      expect((await User.toAdapter().findFirst())!.email).toEqual("user.new@example.com");
    });
  });

  it("a signed in user should not change their current user with invalid password", async () => {
    await t.signInAsUser();
    await t.get(t.editUserRegistrationPath());

    t.findField("email").setAttribute("value", "user.new@example.com");
    t.findField("current password").value = "invalid";
    await t.submitForm(t.findButton("Update"));

    t.assertTemplate("registrations/edit");
    expect(text()).toContain("user@test.com");
    expect(t.doc.querySelector('form input[value="user.new@example.com"]')).not.toBeNull();

    expect((await User.toAdapter().findFirst())!.email).toEqual("user@test.com");
  });

  it("a signed in user should be able to edit their password", async () => {
    await t.signInAsUser();
    await t.get(t.editUserRegistrationPath());

    t.findField("password").value = "pass1234";
    t.findField("password confirmation").value = "pass1234";
    t.findField("current password").value = "12345678";
    await t.submitForm(t.findButton("Update"));

    t.assertCurrentUrl("/");
    expect(text()).toContain("Your account has been updated successfully.");

    expect(await (await User.toAdapter().findFirst())!.isValidPassword("pass1234")).toBeTruthy();
  });

  it("a signed in user should not be able to edit their password with invalid confirmation", async () => {
    await t.signInAsUser();
    await t.get(t.editUserRegistrationPath());

    t.findField("password").value = "pas123";
    t.findField("password confirmation").value = "";
    t.findField("current password").value = "12345678";
    await t.submitForm(t.findButton("Update"));

    expect(t.doc.documentElement.textContent).toMatch(
      /Password confirmation doesn['’]t match Password/,
    );
    expect(await (await User.toAdapter().findFirst())!.isValidPassword("pas123")).toBeFalsy();
  });

  it("a signed in user should see a warning about minimum password length", async () => {
    await t.signInAsUser();
    await t.get(t.editUserRegistrationPath());
    expect(text()).toContain("characters minimum");
  });

  it("a signed in user should be able to cancel their account", async () => {
    await t.signInAsUser();
    await t.get(t.editUserRegistrationPath());

    await t.submitForm(t.findButton("Cancel my account"));
    expect(text()).toContain(
      "Bye! Your account has been successfully cancelled. We hope to see you again soon.",
    );

    expect(await User.toAdapter().findAll()).toBeEmpty();
  });

  it("a user should be able to cancel sign up by deleting data in the session", async () => {
    await t.get("/set");
    expect(await t.request.session.get("devise.foo_bar")).toEqual("something");

    await t.get("/users/sign-up");
    expect(await t.request.session.get("devise.foo_bar")).toEqual("something");

    await t.get("/users/cancel");
    expect(await t.request.session.get("devise.foo_bar")).toBeNil();
    t.assertRedirectedTo(t.newUserRegistrationPath());
  });

  it("a user with JSON sign up stub", async () => {
    await t.get(t.newUserRegistrationPath({ format: "json" }));
    t.assertResponse(":success");
    expect(t.response.body).toMatch('{"user":');
    expect(t.response.body).not.toMatch(/"confirmation_token"/);
  });

  it("an admin sign up with valid information in JSON format should return valid response", async () => {
    await t.post(t.adminRegistrationPath({ format: "json" }), {
      params: {
        admin: {
          email: "new_user@test.com",
          password: "new_user123",
          passwordConfirmation: "new_user123",
        },
      },
    });
    t.assertResponse(":success");
    expect(t.response.body).toContain('{"admin":{');

    const admin = (await Admin.toAdapter().findFirst({ order: ["id", "desc"] }))!;
    expect(admin.email).toEqual("new_user@test.com");
  });

  it("a user sign up with valid information in JSON format should return valid response", async () => {
    await t.post(t.userRegistrationPath({ format: "json" }), {
      params: {
        user: {
          email: "new_user@test.com",
          password: "new_user123",
          passwordConfirmation: "new_user123",
        },
      },
    });
    t.assertResponse(":success");
    expect(t.response.body).toContain('{"user":{');

    const user = (await User.toAdapter().findFirst({ order: ["id", "desc"] }))!;
    expect(user.email).toEqual("new_user@test.com");
  });

  it("a user sign up with invalid information in JSON format should return invalid response", async () => {
    await t.post(t.userRegistrationPath({ format: "json" }), {
      params: {
        user: {
          email: "new_user@test.com",
          password: "new_user123",
          passwordConfirmation: "invalid",
        },
      },
    });
    t.assertResponse(":unprocessable_entity");
    expect(t.response.body).toContain('{"errors":{');
  });

  it("a user update information with valid data in JSON format should return valid response", async () => {
    const user = await t.signInAsUser();
    await t.put(t.userRegistrationPath({ format: "json" }), {
      params: { user: { currentPassword: "12345678", email: "user.new@test.com" } },
    });
    t.assertResponse(":success");
    expect((await user.reload()).email).toEqual("user.new@test.com");
  });

  it("a user update information with invalid data in JSON format should return invalid response", async () => {
    const user = await t.signInAsUser();
    await t.put(t.userRegistrationPath({ format: "json" }), {
      params: { user: { currentPassword: "invalid", email: "user.new@test.com" } },
    });
    t.assertResponse(":unprocessable_entity");
    expect((await user.reload()).email).toEqual("user@test.com");
  });

  it("a user cancel their account in JSON format should return valid response", async () => {
    await t.signInAsUser();
    await t.delete(t.userRegistrationPath({ format: "json" }));
    t.assertResponse(":success");
    expect(await User.toAdapter().findAll().size()).toEqual(0);
  });
});

describe("ReconfirmableRegistrationTest", () => {
  it("a signed in admin should see a more appropriate flash message when editing their account if reconfirmable is enabled", async () => {
    await t.signInAsAdmin();
    await t.get(t.editAdminRegistrationPath());

    t.findField("email").setAttribute("value", "admin.new@example.com");
    t.findField("current password").value = "123456";
    await t.submitForm(t.findButton("Update"));

    t.assertCurrentUrl("/admin_area/home");
    expect(text()).toContain("but we need to verify your new email address");
    expect((await Admin.toAdapter().findFirst())!.unconfirmed_email).toEqual(
      "admin.new@example.com",
    );

    await t.get(t.editAdminRegistrationPath());
    expect(text()).toContain("Currently waiting confirmation for: admin.new@example.com");
  });

  it("a signed in admin should not see a reconfirmation message if they did not change their password", async () => {
    await t.signInAsAdmin();
    await t.get(t.editAdminRegistrationPath());

    t.findField("password").value = "pas123";
    t.findField("password confirmation").value = "pas123";
    t.findField("current password").value = "123456";
    await t.submitForm(t.findButton("Update"));

    t.assertCurrentUrl("/admin_area/home");
    expect(text()).toContain("Your account has been updated successfully.");

    expect(await (await Admin.toAdapter().findFirst())!.isValidPassword("pas123")).toBeTruthy();
  });

  it("a signed in admin should not see a reconfirmation message if they did not change their email, despite having an unconfirmed email", async () => {
    await t.signInAsAdmin();

    await t.get(t.editAdminRegistrationPath());
    t.findField("email").setAttribute("value", "admin.new@example.com");
    t.findField("current password").value = "123456";
    await t.submitForm(t.findButton("Update"));

    await t.get(t.editAdminRegistrationPath());
    t.findField("password").value = "pas123";
    t.findField("password confirmation").value = "pas123";
    t.findField("current password").value = "123456";
    await t.submitForm(t.findButton("Update"));

    t.assertCurrentUrl("/admin_area/home");
    expect(text()).toContain("Your account has been updated successfully.");

    expect((await Admin.toAdapter().findFirst())!.unconfirmed_email).toEqual(
      "admin.new@example.com",
    );
    expect(await (await Admin.toAdapter().findFirst())!.isValidPassword("pas123")).toBeTruthy();
  });
});
