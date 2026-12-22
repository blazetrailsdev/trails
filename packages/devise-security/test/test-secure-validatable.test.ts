import { describe, expect, it } from "vitest";
import { include } from "@blazetrails/activesupport";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import "./test-helper.js";
import { Devise } from "@blazetrails/devise";
import type { DeviseSecurityModel } from "./orm/active-record.js";
import { useDatabaseCleaner } from "./orm/active-record.js";

import { ApplicationRecord } from "./dummy/app/models/application-record.js";

describe("TestSecureValidatable", () => {
  useDatabaseCleaner();

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface User extends DeviseSecurityModel {}
  class User extends ApplicationRecord {
    static {
      this.devise("databaseAuthenticatable", "secureValidatable");
    }
  }

  class EmailNotRequiredUser extends User {
    protected isEmailRequired(): boolean {
      return false;
    }
  }

  it("email cannot be blank upon creation", async () => {
    const user = new User({
      password: "Password1!",
      passwordConfirmation: "Password1!",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Email can't be blank"]);
  });

  it("email can be blank upon creation if email not required", async () => {
    const user = new EmailNotRequiredUser({
      password: "Password1!",
      passwordConfirmation: "Password1!",
    });

    expect(await user.isValid()).toBeTruthy();
  });

  it("email cannot be updated to be blank", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "Password1!",
      passwordConfirmation: "Password1!",
    });

    expect(await user.isValid()).toBeTruthy();

    user.email = null;

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Email can't be blank"]);
  });

  it("email can be updated to be blank if email not required", async () => {
    const user = new EmailNotRequiredUser({
      email: "bob@microsoft.com",
      password: "Password1!",
      passwordConfirmation: "Password1!",
    });

    expect(await user.isValid()).toBeTruthy();

    user.email = null;

    expect(await user.isValid()).toBeTruthy();
  });

  it("email must be valid", async () => {
    const user = new User({
      email: "bob",
      password: "Password1!",
      passwordConfirmation: "Password1!",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Email is invalid"]);
  });

  it("validate both email and password", async () => {
    const user = new User({
      email: "bob",
      password: "password1!",
      passwordConfirmation: "password1!",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual([
      "Email is invalid",
      "Password must contain at least one upper-case letter",
    ]);
  });

  it("password cannot be blank upon creation", async () => {
    const user = new User({ email: "bob@microsoft.com" });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password can't be blank"]);
  });

  it("password cannot be updated to be blank", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "Password1!",
      passwordConfirmation: "Password1!",
    });

    expect(await user.isValid()).toBeTruthy();

    user.password = null;
    user.passwordConfirmation = null;

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password can't be blank"]);
  });

  it("password_confirmation must match password", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "Password1!",
      passwordConfirmation: "not the same password",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password confirmation doesn't match Password"]);
  });

  it("password_confirmation cannot be blank", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "Password1!",
      passwordConfirmation: "",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password confirmation doesn't match Password"]);
  });

  it("password_confirmation can be skipped", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "Password1!",
      passwordConfirmation: null,
    });

    expect(await user.isValid()).toBeTruthy();
  });

  it("password must have capital letter", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "password1",
      passwordConfirmation: "password1",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual([
      "Password must contain at least one upper-case letter",
    ]);
  });

  it("password must have lowercase letter", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "PASSWORD1",
      passwordConfirmation: "PASSWORD1",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual([
      "Password must contain at least one lower-case letter",
    ]);
  });

  it("password must have number", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "PASSword",
      passwordConfirmation: "PASSword",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password must contain at least one digit"]);
  });

  it("password must meet minimum length", async () => {
    const user = new User({
      email: "bob@microsoft.com",
      password: "Pa3zZ",
      passwordConfirmation: "Pa3zZ",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password is too short (minimum is 7 characters)"]);
  });

  it("new user can't use existing user's email", async () => {
    const options = {
      email: "bob@microsoft.com",
      password: "Password1!",
      passwordConfirmation: "Password1!",
    };
    await User.createBang(options);
    const user = new User(options);

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Email has already been taken"]);
  });

  it("new user can't use existing user's email with different casing", async () => {
    const options = {
      email: "bob@microsoft.com",
      password: "Password1!",
      passwordConfirmation: "Password1!",
    };
    await User.createBang(options);
    options.email = "BOB@MICROSOFT.COM";
    const user = new User(options);

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Email has already been taken"]);
  });

  it("password cannot equal email for new user", async () => {
    const user = new User({
      email: "Bob1@microsoft.com",
      password: "Bob1@microsoft.com",
      passwordConfirmation: "Bob1@microsoft.com",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password must be different than the email."]);
  });

  it("password cannot equal case sensitive version of email for new user", async () => {
    const user = new User({
      email: "bob1@microsoft.com",
      password: "BoB1@microsoft.com",
      passwordConfirmation: "BoB1@microsoft.com",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password must be different than the email."]);
  });

  it("password cannot equal email with spaces for new user", async () => {
    const user = new User({
      email: "Bob1@microsoft.com",
      password: "Bob1@microsoft.com    ",
      passwordConfirmation: "Bob1@microsoft.com    ",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password must be different than the email."]);
  });

  it("password cannot equal case sensitive version of email with spaces for new user", async () => {
    const user = new User({
      email: "Bob1@microsoft.com",
      password: "  boB1@microsoft.com   ",
      passwordConfirmation: "  boB1@microsoft.com   ",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password must be different than the email."]);
  });

  it("new password cannot equal current password", async () => {
    const user = await User.create({
      email: "bob@microsoft.com",
      password: "Password1!",
      passwordConfirmation: "Password1!",
    });

    user.password = "Password1!";

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual([
      "Password must be different than the current password.",
    ]);
  });

  it("should not be included in objects with invalid API", async () => {
    class Dog {}
    let error: RuntimeError | undefined;
    expect(() => {
      try {
        include(Dog, Devise.Models!.SecureValidatable!);
      } catch (e) {
        error = e as RuntimeError;
        throw e;
      }
    }).toThrow(RuntimeError);

    expect(error!.message).toEqual("Could not use SecureValidatable on Dog");
  });
});
