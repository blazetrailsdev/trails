import "../test-helper.js";
import { assertBlank } from "../support/assertions.js";
import { describe, expect, it, vi } from "vitest";
import "@blazetrails/vitest-matchers";
import { include } from "@blazetrails/ruby-compat/include";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser, newUser } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";

describe("ValidatableTest", () => {
  useDeviseSchema();

  it("should require email to be set", async () => {
    const user = newUser({ email: null });
    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.get("email")).toBeTruthy();
    expect(user.errors.added("email", ":blank")).toBeTruthy();
  });

  it("should require uniqueness of email if email has changed, allowing blank", async () => {
    const existingUser = await createUser();

    const user = newUser({ email: "" });
    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.get("email").join("")).not.toMatch(/taken/);

    user.email = existingUser.email;
    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.get("email").join("")).toMatch(/taken/);

    await user.save({ validate: false });
    expect(await user.isValid()).toBeTruthy();
  });

  it("should require correct email format if email has changed, allowing blank", async () => {
    const user = newUser({ email: "" });
    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.get("email").join("")).not.toEqual("is invalid");

    for (const email of ["invalid_email_format", "123", "$$$", "()", "☃"]) {
      user.email = email;
      expect(await user.isInvalid(), `should be invalid with email ${email}`).toBeTruthy();
      expect(user.errors.get("email").join("")).toEqual("is invalid");
    }

    await user.save({ validate: false });
    expect(await user.isValid()).toBeTruthy();
  });

  it("should accept valid emails", async () => {
    for (const email of [
      "a.b.c@example.com",
      "test_mail@gmail.com",
      "any@any.net",
      "email@test.br",
      "123@mail.test",
      "1☃3@mail.test",
    ]) {
      const user = newUser({ email });
      expect(await user.isValid(), `should be valid with email ${email}`).toBeTruthy();
      assertBlank(user.errors.get("email"));
    }
  });

  it("should require password to be set when creating a new record", async () => {
    const user = newUser({ password: "", passwordConfirmation: "" });
    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.added("password", ":blank")).toBeTruthy();
  });

  it("should require confirmation to be set when creating a new record", async () => {
    const user = newUser({ password: "new_password", passwordConfirmation: "blabla" });
    expect(await user.isInvalid()).toBeTruthy();

    expect(
      user.errors.added("passwordConfirmation", ":confirmation", { attribute: "Password" }),
    ).toBeTruthy();
  });

  it("should require password when updating/resetting password", async () => {
    const user = await createUser();

    user.password = "";
    user.passwordConfirmation = "";

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.added("password", ":blank")).toBeTruthy();
  });

  it("should require confirmation when updating/resetting password", async () => {
    const user = await createUser();
    user.passwordConfirmation = "another_password";
    expect(await user.isInvalid()).toBeTruthy();

    expect(
      user.errors.added("passwordConfirmation", ":confirmation", { attribute: "Password" }),
    ).toBeTruthy();
  });

  it("should require a password with minimum of 7 characters", async () => {
    const user = newUser({ password: "12345", passwordConfirmation: "12345" });
    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.get("password").join("")).toEqual("is too short (minimum is 7 characters)");
  });

  it("should require a password with maximum of 72 characters long", async () => {
    const user = newUser({ password: "x".repeat(73), passwordConfirmation: "x".repeat(73) });
    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.get("password").join("")).toEqual("is too long (maximum is 72 characters)");
  });

  it("should not require password length when it's not changed", async () => {
    const user = await (await createUser()).reload();
    user.password = user.passwordConfirmation = null;
    expect(await user.isValid()).toBeTruthy();

    user.passwordConfirmation = "confirmation";
    expect(await user.isInvalid()).toBeTruthy();
    expect(/is too long/.test(user.errors.get("password").join(""))).toBeFalsy();
  });

  it("should complain about length even if password is not required", async () => {
    const user = newUser({ password: "x".repeat(73), passwordConfirmation: "x".repeat(73) });
    vi.spyOn(
      user as unknown as { isPasswordRequired(): boolean },
      "isPasswordRequired",
    ).mockReturnValue(false);
    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.get("password").join("")).toEqual("is too long (maximum is 72 characters)");
  });

  it("should not be included in objects with invalid API", () => {
    let exception!: Error;
    expect(() => {
      try {
        include(class {}, Devise.Models!.Validatable!);
      } catch (e) {
        exception = e as Error;
        throw e;
      }
    }).toThrow(RuntimeError);

    const expectedMessage =
      /Could not use :validatable module since .* does not respond to the following methods: validatesPresenceOf.*/;
    expect(exception.message).toMatch(expectedMessage);
  });

  it("required_fields should be an empty array", () => {
    expect(Devise.Models!.Validatable!.requiredFields(User)).toEqual([]);
  });
});
