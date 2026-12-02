import { describe, expect, it } from "vitest";
import { fixture, useTestCase } from "../../test-helper.ts";
import { User } from "../../../app/models/user.ts";

describe("User::BannableTest", () => {
  useTestCase();

  it("banned users are visible to administrators only", async () => {
    const kevin = await fixture<User>("users", "kevin");
    await kevin.bannedBang();

    expect(await User.visibleTo(await fixture<User>("users", "david")).pluck("id")).toContain(
      kevin.id,
    );
    expect(await User.visibleTo(await fixture<User>("users", "jz")).pluck("id")).not.toContain(
      kevin.id,
    );
  });
});
