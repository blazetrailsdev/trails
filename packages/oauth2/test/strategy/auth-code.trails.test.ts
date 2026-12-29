import { Hash } from "@blazetrails/ruby-compat/hash";
import { describe, expect, it, vi } from "vitest";
import { OAuth2 } from "../../lib/oauth2.js";

describe("OAuth2::Strategy::AuthCode#get_token params", () => {
  const sent = async (params: object): Promise<Record<PropertyKey, unknown>> => {
    const client = new OAuth2.Client("abc", "def", { site: "https://api.example.com" });
    const getToken = vi.spyOn(client, "getToken").mockResolvedValue(null);
    await client.authCode().getToken("code", params as never);
    return getToken.mock.calls[0][0];
  };

  it("names a Hash's Symbol key by its String", async () => {
    const params = new Hash<unknown, unknown>().set(Symbol.for("extra"), 1).set(":)", 2);
    expect(await sent(params)).toEqual({
      grant_type: "authorization_code",
      code: "code",
      extra: 1,
      ":)": 2,
    });
  });

  it("never reads a symbol property of an object as a param", async () => {
    const params = { extra: 1, [Symbol.for("@blazetrails/brand")]: 2 };
    const wire = await sent(params);
    expect(Reflect.ownKeys(wire)).toEqual(["grant_type", "code", "extra"]);
  });
});
