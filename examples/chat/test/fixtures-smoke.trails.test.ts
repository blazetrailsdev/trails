import { beforeEach, describe, expect, it } from "vitest";
import { loadFixtures, fixture } from "./test-helper.ts";
import type { User } from "../app/models/user.ts";

describe("fixtures", () => {
  beforeEach(loadFixtures);

  it("loads users(:david)", async () => {
    expect((await fixture<User>("users", "david")).name).toBe("David");
  });
});
