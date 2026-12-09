import { describe, expect, it } from "vitest";
import "../test-helper.ts";
import { User } from "../../app/models/user.ts";

describe("User (trails)", () => {
  it("initials reads word boundaries as Ruby's /\\b\\w/ does on a UTF-8 name", () => {
    const initials = (name: string) => new User({ name }).initials();

    expect(initials("Ann Lee")).toBe("AL");
    expect(initials("jean-luc O'Neil")).toBe("jlON");
    expect(initials("Éric Ñúñez")).toBe("");
    expect(initials("Zoë Ölander")).toBe("Z");
    expect(initials("李 Wang")).toBe("W");
  });
});
