import { describe, expect, it } from "vitest";
import { extend } from "@blazetrails/ruby-compat/include";
import "./test-helper.js";
import { DatabaseAuthenticatablePatch } from "../lib/models/database-authenticatable-patch.js";
import { useDatabaseCleaner } from "./orm/active-record.js";
import { User } from "./dummy/app/models/user.js";

describe("TestDatabaseAuthenticatablePatch", () => {
  useDatabaseCleaner();

  function createUser(): Promise<User> {
    return User.create(
      {
        email: "bob@microsoft.com",
        password: "Password1!",
        passwordConfirmation: "Password1!",
      },
      (user) => {
        extend(user, DatabaseAuthenticatablePatch);
      },
    );
  }

  it("updates if all params are present and valid", async () => {
    const user = await createUser();

    expect(
      await user.updateWithPassword({
        currentPassword: "Password1!",
        password: "Password2!",
        passwordConfirmation: "Password2!",
      }),
    ).toBeTruthy();
  });

  it("does not update if current_password is missing", async () => {
    const user = await createUser();

    await user.updateWithPassword({
      password: "Password2!",
      passwordConfirmation: "Password2!",
    });

    expect(user.errors.fullMessages).toEqual(["Current password can't be blank"]);
  });

  it("does not update if current_password is incorrect", async () => {
    const user = await createUser();

    await user.updateWithPassword({
      currentPassword: "Password2!",
      password: "Password2!",
      passwordConfirmation: "Password2!",
    });

    expect(user.errors.fullMessages).toEqual(["Current password is invalid"]);
  });

  it("does not update if password is missing", async () => {
    const user = await createUser();

    await user.updateWithPassword({
      currentPassword: "Password1!",
      password: "",
      passwordConfirmation: "Password2!",
    });

    expect(user.errors.fullMessages).toEqual(["Password can't be blank"]);
  });

  it("does not update if password is invalid and mismatches confirmation", async () => {
    const user = await createUser();

    await user.updateWithPassword({
      currentPassword: "Password1!",
      password: "f",
      passwordConfirmation: "Password2!",
    });

    expect(user.errors.fullMessages).toEqual([
      "Password confirmation doesn't match Password",
      "Password is too short (minimum is 7 characters)",
      "Password must contain at least one digit",
      "Password must contain at least one upper-case letter",
    ]);
  });

  it("does not update if password is invalid and matches confirmation", async () => {
    const user = await createUser();

    await user.updateWithPassword({
      currentPassword: "Password1!",
      password: "f",
      passwordConfirmation: "f",
    });

    expect(user.errors.fullMessages).toEqual([
      "Password is too short (minimum is 7 characters)",
      "Password must contain at least one digit",
      "Password must contain at least one upper-case letter",
    ]);
  });

  it("does not update if password_confirmation is missing", async () => {
    const user = await createUser();

    await user.updateWithPassword({
      currentPassword: "Password1!",
      password: "Password2!",
      passwordConfirmation: "",
    });

    expect(user.errors.fullMessages).toEqual(["Password confirmation can't be blank"]);
  });

  it("does not update if password_confirmation is mismatched", async () => {
    const user = await createUser();

    await user.updateWithPassword({
      currentPassword: "Password1!",
      password: "Password2!",
      passwordConfirmation: "Password3!",
    });

    expect(user.errors.fullMessages).toEqual(["Password confirmation doesn't match Password"]);
  });
});
