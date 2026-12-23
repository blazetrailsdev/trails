import { afterEach, describe, expect, it } from "vitest";
import { include } from "@blazetrails/ruby-compat/include";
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

  it("builds Error from a plain response hash", () => {
    const error = new OAuth2.Error({ error: "i_am_a_teapot", error_description: "Short" });
    expect([error.code, error.description]).toEqual(["i_am_a_teapot", "Short"]);
    expect(error.message).toMatch(/^i_am_a_teapot: Short\n\{/);
    expect(new OAuth2.Error([200, "Success"]).body).toEqual([200, "Success"]);
    const data = { parsed: "p", body: "b", error: false, error_description: "Short" };
    expect(new OAuth2.Error(data).body).toBe(data);
    expect(new OAuth2.Error(data).message).toMatch(/^Short\n/);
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
