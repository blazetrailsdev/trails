import "../test-helper.js";
import { withIndifferentAccess } from "@blazetrails/activesupport";
import { describe, expect, it, vi } from "vitest";
import "@blazetrails/vitest-matchers";
import { Parameters } from "@blazetrails/actionpack";
import { Devise } from "../../lib/index.js";
import { useDeviseSchema } from "../orm/active-record.js";
import { createUser } from "../support/helpers.js";
import { User } from "../trails-app/app/active-record/user.js";

describe("AuthenticatableTest", () => {
  useDeviseSchema();

  it("required_fields should be an empty array", () => {
    expect(Devise.Models!.Validatable!.requiredFields(User)).toEqual([]);
  });

  it("find_first_by_auth_conditions allows custom filtering parameters", async () => {
    const user = await User.createBang({ email: "example@example.com", password: "1234567" });
    expect(await User.findFirstByAuthConditions({ email: "example@example.com" })).toEqualRuby(
      user,
    );
    expect(
      await User.findFirstByAuthConditions(
        { email: "example@example.com" },
        { id: String(Number(user.id) + 1) },
      ),
    ).toBeNull();
  });

  it("find_or_initialize_with_errors uses parameter filter on find", async () => {
    const user = await User.createBang({ email: "example@example.com", password: "1234567" });
    expect(
      await User.findOrInitializeWithErrors(["email"], { email: " EXAMPLE@example.com " }),
    ).toEqualRuby(user);
  });

  it("find_or_initialize_with_errors uses parameter filter on initialize", async () => {
    expect(
      (await User.findOrInitializeWithErrors(["email"], { email: " EXAMPLE@example.com " })).email,
    ).toEqual("example@example.com");
  });

  it("find_or_initialize_with_errors adds blank error", async () => {
    const userWithError = await User.findOrInitializeWithErrors(["email"], { email: "" });
    expect(userWithError.errors.added("email", ":blank")).toBeTruthy();
  });

  it("find_or_initialize_with_errors adds invalid error", async () => {
    const userWithError = await User.findOrInitializeWithErrors(["email"], {
      email: "example@example.com",
    });
    expect(userWithError.errors.added("email", ":invalid")).toBeTruthy();
  });

  it("does not passes an ActionController::Parameters to find_first_by_auth_conditions through find_or_initialize_with_errors", async () => {
    const user = await createUser({ email: "example@example.com" });
    const attributes = new Parameters({ email: "example@example.com" });

    const spy = vi.spyOn(User, "findFirstByAuthConditions").mockResolvedValue(user);
    try {
      await User.findOrInitializeWithErrors(["email"], attributes);
      expect(spy).toHaveBeenCalledExactlyOnceWith(
        withIndifferentAccess({ email: "example@example.com" }),
      );
    } finally {
      spy.mockRestore();
    }
  });
});
