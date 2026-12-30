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

describe("callbacks", () => {
  it("types what extractAccessToken is given", () => {
    new OAuth2.Client("id", "secret", {
      extractAccessToken: (client, hash) => {
        expectTypeOf(client).toEqualTypeOf<InstanceType<typeof OAuth2.Client>>();
        // @ts-expect-error Ruby raises NoMethodError: undefined method 'fetchToken' for a Client
        client.fetchToken();
        return hash.access_token;
      },
    });
  });

  it("types what a parser is given", () => {
    OAuth2.Response.registerParser("csv", "text/csv", (body, response) => {
      expectTypeOf(response.status).toEqualTypeOf<number>();
      return body.split(",");
    });
    OAuth2.Response.registerParser("raw", [], (body: string) => body);
    // @ts-expect-error Ruby gives the parser a String body
    OAuth2.Response.registerParser("bad", [], (body: number) => body);
  });
});
