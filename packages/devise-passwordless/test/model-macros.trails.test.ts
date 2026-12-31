import { describe, expect, it } from "vitest";
import { devise } from "../lib/model-macros.js";

describe("the devise class macro's registration", () => {
  const interfaces = (...modules: string[]): string[] =>
    devise(modules).interfaces.map(({ name }) => name);

  it("leaves password to a module that already defines it", () => {
    expect(interfaces("magicLinkAuthenticatable", "validatable")).toEqual([
      "Devise.Models.MagicLinkAuthenticatable",
    ]);
    expect(interfaces("databaseAuthenticatable", "magicLinkAuthenticatable")).toEqual([
      "Devise.Models.MagicLinkAuthenticatable.InstanceMethods",
    ]);
    expect(interfaces("databaseAuthenticatable")).toEqual([]);
  });
});
