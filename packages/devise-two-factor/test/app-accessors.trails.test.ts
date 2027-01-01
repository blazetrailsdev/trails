import { describe, expect, it } from "vitest";
import "./test-helper.js";
import { ApplicationRecord } from "./trails-app/app/models/application-record.js";

describe("an app's own one-time code accessor", () => {
  it("wins over the one twoFactorAuthenticatable defines", () => {
    class Account extends ApplicationRecord {
      get otpAttempt(): string {
        return "app";
      }

      static {
        this.tableName = "admins";
        this.devise("twoFactorAuthenticatable");
      }
    }

    expect(new Account().otpAttempt).toBe("app");
  });
});
