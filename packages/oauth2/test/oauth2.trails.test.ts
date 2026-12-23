import { afterEach, describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { FilteredAttributes } from "../lib/filtered-attributes.js";
import { OAuth2 } from "../lib/oauth2.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface Token extends FilteredAttributes {}
class Token {
  declare static filteredAttributes: (...attributes: string[]) => void;
  declare static filteredAttributeNames: () => string[];

  constructor(
    readonly refreshToken: string,
    readonly params: Record<string, unknown> = {},
  ) {
    this._thingFilter = new OAuth2.AUTH_SANITIZER.ThingFilter(Token.filteredAttributeNames(), {
      label: OAuth2.AUTH_SANITIZER.filteredLabel(),
    });
  }
}
include(Token, OAuth2.FilteredAttributes);
Token.filteredAttributes("refreshToken");

describe("OAuth2", () => {
  afterEach(() => OAuth2.CONFIG.update(OAuth2.DEFAULT_CONFIG));

  it("builds Error from a plain hash, whose parsed and body keys are data", () => {
    const data = { parsed: "p", body: "b", error: false, error_description: "Short" };
    expect(new OAuth2.Error(data).body).toBe(data);
    expect(new OAuth2.Error(data).message).toMatch(/^Short\n/);
    expect(new OAuth2.Error({ error: { type: "OAuthException" } }).message).toMatch(
      /^\{"type"=>"OAuthException"\}: \n/,
    );
    expect(() => new OAuth2.Error({ error_description: 5 })).toThrow(
      "no implicit conversion of Integer into String",
    );
  });

  it("builds Error from a response whose parsed and body are methods or readers", () => {
    class Response {
      parsed = () => ({ error: "bad" });
      get body() {
        return "text";
      }
    }
    expect(new OAuth2.Error(new Response())).toMatchObject({ code: "bad", body: "text" });
  });

  it("holds auth-sanitizer under OAuth2 only, and takes any things Array() takes", () => {
    expect(Reflect.has(TopLevel, "Auth")).toBe(false);
    const things = (value: unknown) =>
      new OAuth2.AUTH_SANITIZER.ThingFilter(value, { label: "x" }).things;
    expect([things(null), things("token")]).toEqual([[], ["token"]]);
  });

  it("takes the filtered label from the config", () => {
    OAuth2.configure((config) => (config.filteredLabel = "[REDACTED]"));
    expect(OAuth2.DEFAULT_CONFIG.filteredLabel).toBe("[FILTERED]");
    expect(new Token("s3cret").inspect()).toContain("@refresh_token=[REDACTED]");
  });

  it("hides a camelCase attribute as an ivar, in either key spelling, and from console.log", () => {
    const token = new Token("s3cret", { refreshToken: "s3cret", refresh_token: "s3cret" });
    const custom = Reflect.get(token, Symbol.for("nodejs.util.inspect.custom")) as () => string;
    for (const text of [token.inspect(), custom.call(token)]) {
      expect(text).toContain("@refresh_token=[FILTERED]");
      expect(text).not.toContain("s3cret");
    }
  });
});
