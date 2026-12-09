import { describe, expect, it } from "vitest";
import { Devise } from "../../lib/index.js";
import { User } from "../trails-app/app/active-record/user.js";

describe("RegisterableTest", () => {
  it("required_fields should contain the fields that Devise uses", () => {
    expect(Devise.Models!.Registerable!.requiredFields(User)).toEqual([]);
  });
});
