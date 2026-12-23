import { describe, expect, it } from "vitest";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { OAuth2 } from "../lib/oauth2.js";

describe("OAuth2::AUTH_SANITIZER", () => {
  it("keeps auth-sanitizer constants isolated inside the OAuth2 namespace", () => {
    expect(Object.hasOwn(TopLevel, "Auth")).toBe(false);
    expect(Object.hasOwn(TopLevel, "AuthSanitizer")).toBe(false);
  });

  it("preserves the public OAuth2::FilteredAttributes alias", () => {
    expect(OAuth2.FilteredAttributes).toBe(OAuth2.AUTH_SANITIZER.FilteredAttributes);
  });

  // PERMANENT-SKIP: loads the gem through AnonymousLoader with its Gem::Specification removed; RubyGems is not ported (docs/porting/out-of-scope.md).
  it.skip("loads when auth-sanitizer is only available on the load path, not GEM_PATH", () => {});
});
