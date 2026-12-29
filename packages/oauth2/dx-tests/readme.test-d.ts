import { OAuth2 } from "@blazetrails/oauth2";
import { describe, expectTypeOf, it } from "vitest";

describe("Client", () => {
  const client = new OAuth2.Client("id", "secret", { site: "https://example.com" });

  it("builds the authorize URL", () => {
    expectTypeOf(client.authorizeUrl({ redirectUri: "/cb" })).toEqualTypeOf<string>();
    // @ts-expect-error Ruby raises ArgumentError: wrong number of arguments (given 1, expected 2..3)
    new OAuth2.Client("id");
  });

  it("gives a token that makes requests", () => {
    const token = OAuth2.AccessToken.fromHash(client, { access_token: "a" });
    expectTypeOf(token).toEqualTypeOf<InstanceType<typeof OAuth2.AccessToken>>();
    expectTypeOf(token.isExpired()).toEqualTypeOf<boolean>();
    expectTypeOf(token.refresh()).toEqualTypeOf<Promise<InstanceType<typeof OAuth2.AccessToken>>>();
    expectTypeOf(token.get("/me")).toEqualTypeOf<Promise<InstanceType<typeof OAuth2.Response>>>();
  });
});
