import { describe, expect, it } from "vitest";
import type { Devise } from "@blazetrails/devise";
import { classModule, include } from "@blazetrails/ruby-compat/include";
import "./test-helper.js";
import { ApplicationRecord } from "./dummy/app/models/application-record.js";
import { useDatabaseCleaner } from "./orm/active-record.js";

class NullPassword {
  static readonly [classModule] = true;
  get password(): null {
    return null;
  }
}

interface ArchivingUser
  extends
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.PasswordArchivable,
    Devise.Models.Recoverable {}

class ArchivingUser extends ApplicationRecord {
  static {
    this.tableName = "users";
    this.devise("databaseAuthenticatable", "recoverable", "passwordArchivable");
    include(this, NullPassword);
  }
}

describe("passwordArchivable with a later module that has its own password reader", () => {
  useDatabaseCleaner();

  it("refuses a reset to an archived password", async () => {
    const user = await ArchivingUser.createBang({
      email: "bob@microsoft.com",
      password: "Password1",
      passwordConfirmation: "Password1",
    });
    expect(await user.resetPassword("Password2", "Password2")).toBe(true);
    expect(await user.resetPassword("Password1", "Password1")).toBe(false);
    await user.reload();
    expect(user.isValidPassword("Password2")).toBe(true);
  });
});
