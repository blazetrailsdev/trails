import { describe, expect, it, vi } from "vitest";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import "./test-helper.js";
import { User } from "./dummy/app/models/user.js";
import { ApplicationRecord } from "./dummy/app/models/application-record.js";
import { DatabaseAuthenticatablePatch } from "../lib/models/database-authenticatable-patch.js";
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
