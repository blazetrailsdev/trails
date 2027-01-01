import { describe, expect, it } from "vitest";
import "./trails-helper.js";
import { CombinedUser } from "./dummy/app/models/combined-user.js";
import { PasswordlessUser } from "./dummy/app/models/passwordless-user.js";

describe("the password reader of a model with magic links", () => {
  it("reads the password that was assigned, with databaseAuthenticatable", () => {
    const user = new CombinedUser({ password: "secret1", passwordConfirmation: "secret2" });
    expect(user.password).toBe("secret1");
    expect(user.passwordConfirmation).toBe("secret2");
  });

  it("reads null without databaseAuthenticatable", () => {
    expect(new PasswordlessUser({ email: "a@example.com" }).password).toBeNull();
  });
});
