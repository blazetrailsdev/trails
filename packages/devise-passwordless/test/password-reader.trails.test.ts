import { describe, expect, it } from "vitest";
import "./trails-helper.js";
import { CombinedUser } from "./dummy/app/models/combined-user.js";
import { PasswordlessUser } from "./dummy/app/models/passwordless-user.js";

describe("password on a model with magic links", () => {
  it("returns what was assigned with databaseAuthenticatable, and null without it", () => {
    expect(new CombinedUser({ password: "analytical" }).password).toBe("analytical");
    expect(new CombinedUser().password).toBeNull();
    expect(new PasswordlessUser().password).toBeNull();
  });
});
