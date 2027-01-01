import "../test-helper.js";
import { Parameters } from "@blazetrails/actionpack";
import { Base } from "@blazetrails/activerecord";
import { describe, expect, it } from "vitest";
import "@blazetrails/vitest-matchers";
import { ParameterSanitizer } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";

describe("DatabaseAuthenticatable with sanitized params", () => {
  useDeviseSchema();

  function accountUpdate(user: Record<string, unknown>): Map<string, unknown> {
    return new ParameterSanitizer(User, "user", new Parameters({ user })).sanitize(
      "accountUpdate",
    ) as Map<string, unknown>;
  }

  it("update_without_password ignores a sanitized password", async () => {
    const user = await createUser();
    await user.updateWithoutPassword(
      accountUpdate({ email: "new@example.com", password: "pass4321" }),
    );
    await user.reload();

    expect(user.email).toEqual("new@example.com");
    expect(user.isValidPassword("12345678")).toBe(true);
    expect(user.isValidPassword("pass4321")).toBe(false);
  });

  it("update_with_password drops a sanitized blank password", async () => {
    const user = await createUser();
    const result = await user.updateWithPassword(
      accountUpdate({
        email: "new@example.com",
        password: "",
        passwordConfirmation: "",
        currentPassword: "12345678",
      }),
    );
    await user.reload();

    expect(result).toBe(true);
    expect(user.email).toEqual("new@example.com");
    expect(user.isValidPassword("12345678")).toBe(true);
  });

  it("update_with_password rejects sanitized params with a wrong current password", async () => {
    const user = await createUser();
    const result = await user.updateWithPassword(
      accountUpdate({
        password: "pass4321",
        passwordConfirmation: "pass4321",
        currentPassword: "other",
      }),
    );
    await user.reload();

    expect(result).toBe(false);
    expect(user.isValidPassword("12345678")).toBe(true);
  });

  it("reset_password_by_token reads a sanitized hash", async () => {
    const user = await createUser();
    const raw = await user.sendResetPasswordInstructions();
    const attributes = new Parameters({
      reset_password_token: raw,
      password: "pass4321",
      passwordConfirmation: "pass4321",
    })
      .permit("reset_password_token", "password", "passwordConfirmation")
      .toH() as Map<string, unknown>;

    const resetUser = await User.resetPasswordByToken(attributes);
    await user.reload();

    expect(resetUser.errors.isEmpty()).toBe(true);
    expect(user.isValidPassword("pass4321")).toBe(true);
  });
});

describe("DatabaseAuthenticatable password readers", () => {
  useDeviseSchema();

  it("keeps the readers and writers the model defines", () => {
    class ShoutingUser extends Base {
      static {
        this.tableName = "users";
        this.devise("databaseAuthenticatable");
      }

      get password(): string | null {
        return (this as { _password?: string | null })._password?.toUpperCase() ?? null;
      }

      set password(value: string | null) {
        (this as { _password?: string | null })._password = `${value}!`;
      }
    }

    expect(new ShoutingUser({ password: "secret" }).password).toBe("SECRET!");
  });

  it("defines the readers of a model that defines only the writers", () => {
    class WritingUser extends Base {
      static {
        this.tableName = "users";
        this.devise("databaseAuthenticatable");
      }

      set password(value: string | null) {
        (this as { _password?: string | null })._password = `${value}!`;
      }

      set passwordConfirmation(value: string | null) {
        (this as { _passwordConfirmation?: string | null })._passwordConfirmation = `${value}?`;
      }
    }

    const user = new WritingUser({ password: "secret", passwordConfirmation: "secret" });
    expect(user.password).toBe("secret!");
    expect(user.passwordConfirmation).toBe("secret?");
  });
});
