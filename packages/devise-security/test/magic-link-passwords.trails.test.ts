import { describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import type { Devise } from "@blazetrails/devise";
import "./test-helper.js";
import "@blazetrails/devise-passwordless";
import { ApplicationRecord } from "./dummy/app/models/application-record.js";
import { useDatabaseCleaner } from "./orm/active-record.js";

interface PasswordUser
  extends
    Devise.Models.DatabaseAuthenticatable,
    Devise.Models.PasswordArchivable,
    Devise.Models.Recoverable {}

class PasswordUser extends ApplicationRecord {
  static {
    this.abstractClass = true;
  }
}

class MagicLinkLast extends PasswordUser {
  static {
    this.tableName = "users";
    this.devise("databaseAuthenticatable", "recoverable", "passwordArchivable");
    this.devise("magicLinkAuthenticatable");
  }
}

class MagicLinkFirst extends PasswordUser {
  static {
    this.tableName = "users";
    this.devise("magicLinkAuthenticatable");
    this.devise("databaseAuthenticatable", "recoverable", "passwordArchivable");
  }
}

describe.each([
  ["after", MagicLinkLast],
  ["before", MagicLinkFirst],
])("magicLinkAuthenticatable included %s databaseAuthenticatable", (_order, User) => {
  useDatabaseCleaner();

  it("reads the password that was assigned", () => {
    const user = new User({ password: "Password1", passwordConfirmation: "Password2" });
    expect(user.password).toBe("Password1");
    expect(user.passwordConfirmation).toBe("Password2");
  });

  it("refuses a reset to an archived password", async () => {
    const user = await User.createBang({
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
