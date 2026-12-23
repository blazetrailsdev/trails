import { describe, expect, it } from "vitest";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { OAuth2 } from "../lib/oauth2.js";

describe("OAuth2::Version", () => {
  it("is greater than 1.0.0", () => {
    expect(new Gem.Version(OAuth2.Version.VERSION).compare("1.0.0")! >= 0).toBe(true);
  });
});
