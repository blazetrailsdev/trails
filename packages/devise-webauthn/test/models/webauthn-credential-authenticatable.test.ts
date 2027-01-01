import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../spec-helper.js";
import { Account } from "../internal/app/models/account.js";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";

describe("Devise::Models::WebauthnCredentialAuthenticatable", () => {
  fixtures({});

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("#webauthn_user_name", () => {
    let user: Account;

    beforeEach(async () => {
      user = (await Account.createBang({
        email: "user@example.com",
        password: "password",
        passwordConfirmation: "password",
      })) as Account;
    });

    const stubAuthenticationKeys = (keys: string[] | Record<string, boolean>): void => {
      vi.spyOn(
        Account as unknown as { authenticationKeys: string[] | Record<string, boolean> },
        "authenticationKeys",
        "get",
      ).mockReturnValue(keys);
    };

    it("is the first authentication key with a value", () => {
      expect(user.webauthnUserName()).toBe("user@example.com");
    });

    it("skips an authentication key that is nil", () => {
      Object.defineProperty(user, "login", { value: null, writable: true });
      stubAuthenticationKeys(["login", "email"]);

      expect(user.webauthnUserName()).toBe("user@example.com");
    });

    it("reads authentication keys given as a hash", () => {
      stubAuthenticationKeys({ email: true });

      expect(user.webauthnUserName()).toBe("user@example.com");
    });
  });
});
