import { afterEach, describe, expect, it, vi } from "vitest";
import { days } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import "./test-helper.js";
import { User } from "./dummy/app/models/user.js";
import { ApplicationRecord } from "./dummy/app/models/application-record.js";
import { DatabaseAuthenticatablePatch } from "../lib/models/database-authenticatable-patch.js";
import { SecureValidatable } from "../lib/models/secure-validatable.js";
import { useDatabaseCleaner } from "./orm/active-record.js";

describe("Devise::Models::SecureValidatable.included", () => {
  it.each([
    [["email"], true],
    [[], true],
    [false, false],
    [null, false],
  ])("reads case_insensitive_keys %j as case_sensitive %s", (keys, caseSensitive) => {
    const validates = vi.fn();
    class CaseUser extends ApplicationRecord {
      static override tableName = "users";
      static caseInsensitiveKeys = keys;
      static override validates = validates;
      static {
        this.devise("databaseAuthenticatable", "secureValidatable");
      }
    }
    expect(CaseUser.caseInsensitiveKeys).toEqual(keys);
    const uniqueness = validates.mock.calls.find(([, options]) => options.uniqueness?.scope);
    expect(uniqueness![1].uniqueness.caseSensitive).toBe(caseSensitive);
  });
});

describe("Devise::Models::PasswordExpirable#password_too_old?", () => {
  useDatabaseCleaner();

  it("raises for a persisted record without password_changed_at", async () => {
    const user = await User.create({
      email: "bob@microsoft.com",
      password: "Password1",
      passwordConfirmation: "Password1",
    });
    user.password_changed_at = null;
    expect(() => user.isPasswordTooOld()).toThrow(
      new NoMethodError("undefined method '<' for nil"),
    );
  });
});

describe("Devise::Models::Expirable::ClassMethods", () => {
  useDatabaseCleaner();

  const expired = User as unknown as {
    deleteExpiredAfter: unknown;
    expiredFor(time?: unknown): { count(): Promise<number> };
    deleteAllExpired(): Promise<number>;
  };

  async function createExpiredUser(): Promise<void> {
    const user = await User.create({
      email: "bob@microsoft.com",
      password: "Password1",
      passwordConfirmation: "Password1",
    });
    await user.updateColumn("expired_at", days(10).ago());
  }

  afterEach(() => {
    delete (User as { deleteExpiredAfter?: unknown }).deleteExpiredAfter;
  });

  it.each([null, false, true])("raises and deletes nothing for a %s threshold", async (time) => {
    await createExpiredUser();
    expired.deleteExpiredAfter = time;
    await expect(expired.deleteAllExpired()).rejects.toThrow(
      new NoMethodError(`undefined method 'seconds' for ${rbInspect(time)}`),
    );
    expect(await User.count()).toBe(1);
  });

  it.each([days(9), 9 * 86_400])("deletes records past a %s threshold", async (time) => {
    await createExpiredUser();
    expect(await expired.expiredFor(days(11)).count()).toBe(0);
    expired.deleteExpiredAfter = time;
    expect(await expired.deleteAllExpired()).toBe(1);
  });
});

describe("Devise::Models::PasswordExpirable scopes", () => {
  useDatabaseCleaner();

  const scopes = User as unknown as Record<string, () => { count(): Promise<number> }>;
  const { expirePasswordAfter } = Devise;

  afterEach(() => {
    Devise.expirePasswordAfter = expirePasswordAfter;
  });

  describe.each(["withExpiredPassword", "withoutExpiredPassword"])("%s", (scope) => {
    it.each([true, false, null])("raises when expire_password_after is %s", (time) => {
      Devise.expirePasswordAfter = time as never;
      expect(() => scopes[scope]()).toThrow(
        new NoMethodError(`undefined method 'seconds' for ${rbInspect(time)}`),
      );
    });

    it.each([days(1), 86_400])("counts from an expire_password_after of %s", async (time) => {
      await User.create({
        email: "bob@microsoft.com",
        password: "Password1",
        passwordConfirmation: "Password1",
      });
      Devise.expirePasswordAfter = time;
      expect(await scopes[scope]().count()).toBe(scope === "withExpiredPassword" ? 0 : 1);
    });
  });
});

describe("Devise::Models::PasswordArchivable#max_old_passwords", () => {
  const { denyOldPasswords } = Devise;

  afterEach(() => {
    Devise.denyOldPasswords = denyOldPasswords;
  });

  it.each([
    ["5x", 5],
    ["x", 0],
    [null, 0],
    [2.9, 2],
    [false, 0],
  ])("reads deny_old_passwords %j as %i", (value, expected) => {
    Devise.denyOldPasswords = value as never;
    const user = new User() as unknown as { maxOldPasswords(): number };
    expect(user.maxOldPasswords()).toBe(expected);
  });
});

describe("Devise::Models::SecureValidatable#email_not_equal_password_validation", () => {
  it.each([
    [" BOB@microsoft.com\t", [":equal_to_email"]],
    ["bob@microsoft.com\u00A0", []],
  ])("compares the password %j to the email", (password, expected) => {
    const added: string[] = [];
    SecureValidatable.prototype.emailNotEqualPasswordValidation.call({
      allowPasswordsEqualToEmail: false,
      password,
      email: "bob@microsoft.com",
      isNewRecord: () => true,
      errors: { add: (_attribute: string, type: string) => added.push(type) },
    } as never);
    expect(added).toEqual(expected);
  });
});

describe("Devise::Models::DatabaseAuthenticatablePatch#update_with_password", () => {
  it.each([true, false])("forwards *options when the password check is %s", async (valid) => {
    const received: unknown[][] = [];
    const record = {
      isValidPassword: () => valid,
      cleanUpPasswords: () => {},
      update: async (...args: unknown[]) => received.push(args),
      assignAttributes: (...args: unknown[]) => received.push(args),
      errors: { add: () => {} },
    };
    const params = { currentPassword: "a", password: "b", passwordConfirmation: "b" };
    await DatabaseAuthenticatablePatch.prototype.updateWithPassword.call(
      record as never,
      params,
      "first",
      "second",
    );
    expect(received).toEqual([[{ password: "b", passwordConfirmation: "b" }, "first", "second"]]);
  });
});
