import { describe, expect, it } from "vitest";
import { OAuth2 } from "../../lib/oauth2.js";

describe("OAuth2::Strategy::Base", () => {
  it("initializes with a Client", () => {
    expect(() => new OAuth2.Strategy.Base(new OAuth2.Client("abc", "def"))).not.toThrow();
  });
});
