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

  it("keeps the app's writer, and still defines the reader", () => {
    const written: string[] = [];
    class Account extends ApplicationRecord {
      set otpAttempt(value: string) {
        written.push(value);
      }

      static {
        this.tableName = "admins";
        this.devise("twoFactorAuthenticatable");
      }
    }

    const account = new Account();
    account.otpAttempt = "123456";
    expect(written).toEqual(["123456"]);
    expect(account.otpAttempt).toBeNull();
  });
});
