import "../test-helper.js";
import { ActionMailer } from "@blazetrails/actionmailer";
import { isBlank } from "@blazetrails/activesupport";
import { describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { Range } from "@blazetrails/ruby-compat/range";
import { Devise, ParameterFilter } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import {
  assertBlank,
  assertEmailNotSent,
  assertEmailSent,
  assertPresent,
} from "../support/assertions.js";
import { createUser, newUser, swap, validAttributes } from "../support/helpers.js";
import {
  UserWithCustomHashing,
  UserWithValidation,
  UserWithVirtualAttributes,
} from "../test-models.js";
import { User } from "../trails-app/app/active-record/user.js";

describe("DatabaseAuthenticatableTest", () => {
  useDeviseSchema();

  it("should downcase case insensitive keys when saving", async () => {
    const email = "Foo@Bar.com";
    const user = newUser({ email });

    expect(user.email).toEqual(email);
    await user.saveBang();
    expect(user.email).toEqual(email.toLowerCase());
  });

  it("should downcase case insensitive keys that refer to virtual attributes when saving", async () => {
    const email = "Foo@Bar1.com";
    const confirmation = "Foo@Bar1.com";
    const attributes = validAttributes({ email, emailConfirmation: confirmation });
    const user = new UserWithVirtualAttributes(attributes);

    expect(user.emailConfirmation).toEqual(confirmation);
    await user.saveBang();
    expect(user.emailConfirmation).toEqual(confirmation.toLowerCase());
  });

  it("should not mutate value assigned to case insensitive key", async () => {
    const email = "Foo@Bar.com";
    const originalEmail = email;
    const user = newUser({ email });

    await user.saveBang();
    expect(email).toEqual(originalEmail);
  });

  it("should remove whitespace from strip whitespace keys when saving", async () => {
    const email = " foo@bar.com ";
    const user = newUser({ email });

    expect(user.email).toEqual(email);
    await user.saveBang();
    expect(user.email).toEqual(email.trim());
  });

  it("should not mutate value assigned to string whitespace key", async () => {
    const email = " foo@bar.com ";
    const originalEmail = email;
    const user = newUser({ email });

    await user.saveBang();
    expect(email).toEqual(originalEmail);
  });

  it("doesn't throw exception when globally configured strip_whitespace_keys are not present on a model", async () => {
    await swap(Devise, { stripWhitespaceKeys: ["fakeKey"] }, async () => {
      await expect(createUser()).resolves.not.toThrow();
    });
  });

  it("doesn't throw exception when globally configured case_insensitive_keys are not present on a model", async () => {
    await swap(Devise, { caseInsensitiveKeys: ["fakeKey"] }, async () => {
      await expect(createUser()).resolves.not.toThrow();
    });
  });

  it("param filter should not convert booleans and integer to strings", () => {
    let conditions: object = {
      login: "foo@bar.com",
      bool1: true,
      bool2: false,
      fixnum: 123,
      will_be_converted: new Range(1, 10),
    };
    conditions = new ParameterFilter([], []).filter(conditions as never);
    expect(conditions).toEqual({
      login: "foo@bar.com",
      bool1: "true",
      bool2: "false",
      fixnum: "123",
      will_be_converted: "1..10",
    });
  });

  it("param filter should filter case_insensitive_keys as insensitive", () => {
    let conditions: object = { insensitive: "insensitive_VAL", sensitive: "sensitive_VAL" };
    conditions = new ParameterFilter(["insensitive"], []).filter(conditions as never);
    expect(conditions).toEqual({ insensitive: "insensitive_val", sensitive: "sensitive_VAL" });
  });

  it("param filter should filter strip_whitespace_keys stripping whitespaces", () => {
    let conditions: object = {
      strip_whitespace: " strip_whitespace_val ",
      do_not_strip_whitespace: " do_not_strip_whitespace_val ",
    };
    conditions = new ParameterFilter([], ["strip_whitespace"]).filter(conditions as never);
    expect(conditions).toEqual({
      strip_whitespace: "strip_whitespace_val",
      do_not_strip_whitespace: " do_not_strip_whitespace_val ",
    });
  });

  it("param filter should not add keys to filtered hash", () => {
    let conditions: object = { present: "present_val" };
    conditions = new ParameterFilter(["not_present"], []).filter(conditions as never);
    expect(conditions).toEqual({ present: "present_val" });
  });

  it("should respond to password and password confirmation", () => {
    const user = newUser();
    expect(user).toRespondTo("password");
    expect(user).toRespondTo("passwordConfirmation");
  });

  it("should generate a hashed password while setting password", () => {
    const user = newUser();
    assertPresent(user.encrypted_password);
  });

  it("should support custom hashing methods", () => {
    const user = new UserWithCustomHashing({ password: "654321" });
    expect(user.encrypted_password).toEqual("123456");
  });

  it("allow authenticatable_salt to work even with nil hashed password", () => {
    const user = new User();
    user.encrypted_password = null;
    expect(user.authenticatableSalt()).toBeNull();
  });

  it("should not generate a hashed password if password is blank", () => {
    assertBlank(newUser({ password: null }).encrypted_password);
    assertBlank(newUser({ password: "" }).encrypted_password);
  });

  it("should hash password again if password has changed", async () => {
    const user = await createUser();
    const encryptedPassword = user.encrypted_password;
    user.password = user.passwordConfirmation = "new_password";
    await user.saveBang();
    expect(user.encrypted_password).not.toEqual(encryptedPassword);
  });

  it("should test for a valid password", async () => {
    const user = await createUser();
    expect(user.isValidPassword("12345678")).toBeTruthy();
    expect(user.isValidPassword("654321")).toBeFalsy();
  });

  it("should not raise error with an empty password", async () => {
    const user = await createUser();
    user.encrypted_password = "";
    expect(() => user.isValidPassword("12345678")).not.toThrow();
  });

  it("should be an invalid password if the user has an empty password", async () => {
    const user = await createUser();
    user.encrypted_password = "";
    expect(user.isValidPassword("654321")).toBeFalsy();
  });

  it("should respond to current password", () => {
    expect(newUser()).toRespondTo("currentPassword");
  });

  it("should update password with valid current password", async () => {
    const user = await createUser();
    expect(
      await user.updateWithPassword({
        currentPassword: "12345678",
        password: "pass4321",
        passwordConfirmation: "pass4321",
      }),
    ).toBeTruthy();
    expect((await user.reload()).isValidPassword("pass4321")).toBeTruthy();
  });

  it("should add an error to current password when it is invalid", async () => {
    const user = await createUser();
    expect(
      await user.updateWithPassword({
        currentPassword: "other",
        password: "pass4321",
        passwordConfirmation: "pass4321",
      }),
    ).toBeFalsy();
    expect((await user.reload()).isValidPassword("12345678")).toBeTruthy();
    expect(user.errors.get("currentPassword").join("")).toMatch("is invalid");
  });

  it("should add an error to current password when it is blank", async () => {
    const user = await createUser();
    expect(
      await user.updateWithPassword({ password: "pass4321", passwordConfirmation: "pass4321" }),
    ).toBeFalsy();
    expect((await user.reload()).isValidPassword("12345678")).toBeTruthy();
    expect(user.errors.added("currentPassword", ":blank")).toBeTruthy();
  });

  it("should run validations even when current password is invalid or blank", async () => {
    const user = await UserWithValidation.createBang(validAttributes());
    await user.save();
    expect(user.isPersisted()).toBeTruthy();
    expect(await user.updateWithPassword({ username: "" })).toBeFalsy();
    expect((await user.reload()).username).toMatch("usertest");
    expect(user.errors.added("username", ":blank")).toBeTruthy();
  });

  it("should ignore password and its confirmation if they are blank", async () => {
    const user = await createUser();
    expect(
      await user.updateWithPassword({ currentPassword: "12345678", email: "new@example.com" }),
    ).toBeTruthy();
    expect(user.email).toEqual("new@example.com");
  });

  it("should not update password with invalid confirmation", async () => {
    const user = await createUser();
    expect(
      await user.updateWithPassword({
        currentPassword: "12345678",
        password: "pass4321",
        passwordConfirmation: "other",
      }),
    ).toBeFalsy();
    expect((await user.reload()).isValidPassword("12345678")).toBeTruthy();
  });

  it("should clean up password fields on failure", async () => {
    const user = await createUser();
    expect(
      await user.updateWithPassword({
        currentPassword: "12345678",
        password: "pass4321",
        passwordConfirmation: "other",
      }),
    ).toBeFalsy();
    expect(isBlank(user.password)).toBeTruthy();
    expect(isBlank(user.passwordConfirmation)).toBeTruthy();
  });

  it("should update the user without password", async () => {
    const user = await createUser();
    await user.updateWithoutPassword({ email: "new@example.com" });
    expect(user.email).toEqual("new@example.com");
  });

  it("should not update password without password", async () => {
    const user = await createUser();
    await user.updateWithoutPassword({ password: "pass4321", passwordConfirmation: "pass4321" });
    expect((await user.reload()).isValidPassword("pass4321")).toBeFalsy();
    expect(user.isValidPassword("12345678")).toBeTruthy();
  });

  it("should destroy user if current password is valid", async () => {
    const user = await createUser();
    expect(await user.destroyWithPassword("12345678")).toBeTruthy();
    expect(user.isPersisted()).toBeFalsy();
  });

  it("should not destroy user with invalid password", async () => {
    const user = await createUser();
    expect(await user.destroyWithPassword("other")).toBeFalsy();
    expect(user.isPersisted()).toBeTruthy();
    expect(user.errors.get("currentPassword").join("")).toMatch("is invalid");
  });

  it("should not destroy user with blank password", async () => {
    const user = await createUser();
    expect(await user.destroyWithPassword(null)).toBeFalsy();
    expect(user.isPersisted()).toBeTruthy();
    expect(user.errors.added("currentPassword", ":blank")).toBeTruthy();
  });

  it("should not email on password change", async () => {
    const user = await createUser();
    await assertEmailNotSent(async () => {
      expect(
        await user.update({ password: "newpass", passwordConfirmation: "newpass" }),
      ).toBeTruthy();
    });
  });

  // BLOCKED: devise-mailer
  it.skip("should notify previous email on email change when configured", async () => {
    await swap(Devise, { sendEmailChangedNotification: true }, async () => {
      const user = await createUser();
      const originalEmail = user.email;
      await assertEmailSent(originalEmail, async () => {
        expect(await user.update({ email: "new-email@example.com" })).toBeTruthy();
      });
      expect(ActionMailer.Base.deliveries.at(-1)!.body().encoded()).toMatch(originalEmail!);
    });
  });

  // BLOCKED: devise-mailer
  it.skip("should notify email on password change when configured", async () => {
    await swap(Devise, { sendPasswordChangeNotification: true }, async () => {
      const user = await createUser();
      await assertEmailSent(user.email, async () => {
        expect(
          await user.update({ password: "newpass", passwordConfirmation: "newpass" }),
        ).toBeTruthy();
      });
      expect(ActionMailer.Base.deliveries.at(-1)!.body().encoded()).toMatch(user.email!);
    });
  });

  it("should not notify email on password change even when configured if skip_password_change_notification! is invoked", async () => {
    await swap(Devise, { sendPasswordChangeNotification: true }, async () => {
      const user = await createUser();
      user.skipPasswordChangeNotificationBang();
      await assertEmailNotSent(async () => {
        expect(
          await user.update({ password: "newpass", passwordConfirmation: "newpass" }),
        ).toBeTruthy();
      });
    });
  });

  it("should not notify email on email change even when configured if skip_email_changed_notification! is invoked", async () => {
    await swap(Devise, { sendEmailChangedNotification: true }, async () => {
      const user = await createUser();
      user.skipEmailChangedNotificationBang();
      await assertEmailNotSent(async () => {
        expect(await user.update({ email: "new-email@example.com" })).toBeTruthy();
      });
    });
  });

  it("downcase_keys with validation", async () => {
    await User.create({ email: "HEllO@example.com", password: "123456" });
    const user = await User.create({ email: "HEllO@example.com", password: "123456" });
    expect(await user.isValid()).toBeFalsy();
  });

  it("required_fields should be encryptable_password and the email field by default", () => {
    expect(Devise.Models!.DatabaseAuthenticatable!.requiredFields(User as never)).toEqual([
      "encrypted_password",
      "email",
    ]);
  });

  it("required_fields should be encryptable_password and the login when the login is on authentication_keys", async () => {
    await swap(Devise, { authenticationKeys: ["login"] }, () => {
      expect(Devise.Models!.DatabaseAuthenticatable!.requiredFields(User as never)).toEqual([
        "encrypted_password",
        "login",
      ]);
    });
  });
});
