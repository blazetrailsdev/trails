import { describe, expect, it } from "vitest";
import type { Devise } from "@blazetrails/devise";
import "@blazetrails/devise-two-factor";
import "./trails-helper.js";
import { ApplicationRecord } from "./dummy/app/models/application-record.js";
import { CombinedUser } from "./dummy/app/models/combined-user.js";
import { PasswordlessUser } from "./dummy/app/models/passwordless-user.js";

interface TwoFactorUser
  extends Devise.Models.TwoFactorAuthenticatable, Devise.Models.MagicLinkAuthenticatable {
  password: string | null;
}

class TwoFactorUser extends ApplicationRecord {
  static {
    this.tableName = "combined_users";
    this.attribute("otp_secret", "string");
    this.devise("twoFactorAuthenticatable", "magicLinkAuthenticatable");
  }
}

describe("the password reader of a model with magic links", () => {
  it("reads the password that was assigned, with databaseAuthenticatable", () => {
    const user = new CombinedUser({ password: "secret1", passwordConfirmation: "secret2" });
    expect(user.password).toBe("secret1");
    expect(user.passwordConfirmation).toBe("secret2");
  });

  it("reads the password that was assigned, with twoFactorAuthenticatable", () => {
    const user = new TwoFactorUser({ password: "secret1", otpAttempt: "123456" });
    expect(user.password).toBe("secret1");
    expect(user.otpAttempt).toBe("123456");
  });

  it("reads null without databaseAuthenticatable", () => {
    expect(new PasswordlessUser({ email: "a@example.com" }).password).toBeNull();
  });
});
