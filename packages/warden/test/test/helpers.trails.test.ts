import { rbModName } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { Warden } from "../../lib/index.js";

describe("Warden::Test", () => {
  it("answers its Ruby path", () => {
    expect(rbModName(Warden.Test!)).toBe("Warden::Test");
  });
});
