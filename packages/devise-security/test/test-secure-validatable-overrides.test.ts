import { describe, expect, it } from "vitest";
import type { Devise } from "@blazetrails/devise";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import "./test-helper.js";
import { DeviseSecurity } from "../lib/index.js";
import type { DeviseSecurityModel } from "./orm/active-record.js";
import { useDatabaseCleaner } from "./orm/active-record.js";

import { ApplicationRecord } from "./dummy/app/models/application-record.js";

describe("TestSecureValidatableOverrides", () => {
  useDatabaseCleaner();

  class CustomClassPasswordValidator extends DeviseSecurity.PasswordComplexityValidator! {
    override patterns(): Record<string, RegExp> {
      return { ...super.patterns(), letter: /\p{Alphabetic}/u };
    }
  }
  constSet(TopLevel, "CustomClassPasswordValidator", CustomClassPasswordValidator);

  class CustomInstancePasswordValidator extends DeviseSecurity.PasswordComplexityValidator! {
    override patterns(): Record<string, RegExp> {
      return { ...super.patterns(), alnum: /\p{Alphabetic}|\p{M}|\p{Nd}/u };
    }
  }
  constSet(TopLevel, "CustomInstancePasswordValidator", CustomInstancePasswordValidator);

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface User extends DeviseSecurityModel {}
  class User extends ApplicationRecord {
    declare static allowPasswordsEqualToEmail: Devise.Models.SecureValidatable.ClassMethods["allowPasswordsEqualToEmail"];
    declare static emailValidation: Devise.Models.SecureValidatable.ClassMethods["emailValidation"];
    declare static passwordComplexity: Devise.Models.SecureValidatable.ClassMethods["passwordComplexity"];
    declare static passwordComplexityValidator: Devise.Models.SecureValidatable.ClassMethods["passwordComplexityValidator"];
    declare static passwordLength: Devise.Models.SecureValidatable.ClassMethods["passwordLength"];

    static {
      this.devise("databaseAuthenticatable", "secureValidatable");
    }
  }

  class ClassLevelOverrideUser extends User {
    static {
      this.allowPasswordsEqualToEmail = true;
      this.emailValidation = false;
      this.passwordComplexity = { symbol: 1, letter: 1 };
      this.passwordComplexityValidator = "custom_class_password_validator";
      this.passwordLength = new Range(10, 100);
    }
  }

  class InstanceLevelOverrideUser extends ClassLevelOverrideUser {
    get allowPasswordsEqualToEmail(): boolean {
      return true;
    }

    get emailValidation(): boolean {
      return false;
    }

    get passwordComplexity(): Record<string, number> {
      return { symbol: 2, alnum: 1 };
    }

    get passwordLength(): Range<number> {
      return new Range(11, 100);
    }

    get passwordComplexityValidator(): string {
      return "CustomInstancePasswordValidator";
    }
  }

  it("email equal to password can be overridden at the class level", async () => {
    const user = new ClassLevelOverrideUser({
      email: "bob1!@microsoft.com",
      password: "bob1!@microsoft.com",
      passwordConfirmation: "bob1!@microsoft.com",
    });

    expect(await user.isValid()).toBeTruthy();
  });

  it("email equal to password can be overridden at the instance level", async () => {
    const user = new InstanceLevelOverrideUser({
      email: "bob1!@microsoft.com",
      password: "bob1!@microsoft.com",
      passwordConfirmation: "bob1!@microsoft.com",
    });

    expect(await user.isValid()).toBeTruthy();
  });

  it("email validation can be overridden at the class level", async () => {
    const user = new ClassLevelOverrideUser({
      email: "bob1!@f.com",
      password: "Pa3zZ1!!aaaaaa",
      passwordConfirmation: "Pa3zZ1!!aaaaaa",
    });

    expect(await user.isValid()).toBeTruthy();
  });

  it("email validation can be overridden at the instance level", async () => {
    const user = new InstanceLevelOverrideUser({
      email: "bob1!@f.com",
      password: "Pa3zZ1!!aaaaaa",
      passwordConfirmation: "Pa3zZ1!!aaaaaa",
    });

    expect(await user.isValid()).toBeTruthy();
  });

  it("password complexity can be overridden at the class level", async () => {
    const user = new ClassLevelOverrideUser({
      email: "bob@microsoft.com",
      password: "PASSwordddd",
      passwordConfirmation: "PASSwordddd",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual([
      "Password must contain at least one punctuation mark or symbol",
    ]);
  });

  it("password complexity can be overridden at the instance level", async () => {
    const user = new InstanceLevelOverrideUser({
      email: "bob@microsoft.com",
      password: "PASSwordddd",
      passwordConfirmation: "PASSwordddd",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual([
      "Password must contain at least 2 punctuation marks or symbols",
    ]);
  });

  it("password length can be overridden at the class level", async () => {
    const user = new ClassLevelOverrideUser({
      email: "bob@microsoft.com",
      password: "Pa3zZ1!",
      passwordConfirmation: "Pa3zZ1!",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password is too short (minimum is 10 characters)"]);
  });

  it("password length can be overridden at the instance level", async () => {
    const user = new InstanceLevelOverrideUser({
      email: "bob@microsoft.com",
      password: "Pa3zZ1!!",
      passwordConfirmation: "Pa3zZ1!!",
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password is too short (minimum is 11 characters)"]);
  });

  it("password validator can be overridden at the instance level", async () => {
    const password = "!".repeat(11);
    const user = new InstanceLevelOverrideUser({
      email: "bob@microsoft.com",
      password: password,
      passwordConfirmation: password,
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual([
      "Password must contain at least one letter or number",
    ]);
  });

  it("password validator can be overridden at the class level", async () => {
    const password = "!".repeat(10);
    const user = new ClassLevelOverrideUser({
      email: "bob@microsoft.com",
      password: password,
      passwordConfirmation: password,
    });

    expect(await user.isInvalid()).toBeTruthy();
    expect(user.errors.fullMessages).toEqual(["Password must contain at least one letter"]);
  });
});
