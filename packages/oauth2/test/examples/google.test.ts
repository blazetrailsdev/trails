import { JWT } from "@blazetrails/jwt";
import { Utils } from "@blazetrails/rack";
import { JSON } from "@blazetrails/ruby-compat/json";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { beforeEach, describe, expect, it } from "vitest";
import type { Params } from "../../lib/client.js";
import { Connection } from "../../lib/connection.js";
import { OAuth2 } from "../../lib/oauth2.js";
import { testAdapter } from "../support/test-adapter.js";

describe("using OAuth2 with Google", () => {
  describe("via 2-legged JWT assertion", () => {
    let client: InstanceType<typeof OAuth2.Client>;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a parsed document, read by key
    let requestBody: Record<string, any> | null;

    const now = Math.floor(Date.now() / 1000);
    const requiredClaims: Params = {
      iss: "761326798069-r5mljlln1rd4lrbhg75efgigp36m78j5@developer.gserviceaccount.com",
      scope:
        "https://www.googleapis.com/auth/devstorage.readonly https://www.googleapis.com/auth/prediction",
      aud: "https://www.googleapis.com/oauth2/v4/token",
      exp: now + 3600,
      iat: now,
    };
    const optionalClaims: Params = { sub: "some.user@example.com" };

    const algorithm = "RS256";
    const key = new OpenSSL.PKey.RSA(2048);
    const encodingOptions = { key, algorithm };

    beforeEach(() => {
      requestBody = null;
      client = new OAuth2.Client("", "", {
        site: "https://accounts.google.com",
        authorizeUrl: "/o/oauth2/auth",
        tokenUrl: "/o/oauth2/token",
        authScheme: "requestBody",
      });
      client.connection = new Connection(client.site, client.options.connectionOpts, (builder) => {
        builder.request("urlEncoded");
        builder.adapter(
          testAdapter((stub) =>
            stub.post("https://accounts.google.com/o/oauth2/token", (tokenRequest) => {
              requestBody = Utils.parseNestedQuery(tokenRequest.body as string);

              return [
                200,
                { "Content-Type": "application/json" },
                JSON.generate({
                  access_token: "1/8xbJqaOZXSUZbHLl5EOtu1pxz3fmmetKx9W8CV4t79M",
                  token_type: "Bearer",
                  expires_in: 3600,
                }),
              ];
            }),
          ),
        );
      });
    });

    const decode = (): [Params, Params] =>
      JWT.decode(requestBody!["assertion"], key, true, { algorithm }) as unknown as [
        Params,
        Params,
      ];

    describe("when passing the required claims", () => {
      it("sends a JWT with the 5 keys", async () => {
        const claims = requiredClaims;
        await client.assertion().getToken(claims, encodingOptions);

        expect(requestBody, "No access token request was made!").not.toBeNull();
        expect(requestBody!["grant_type"]).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
        expect(requestBody!["assertion"]).toBeTypeOf("string");

        const [payload, header] = decode();
        expect(header["alg"]).toBe("RS256");
        expect(Object.keys(payload).sort()).toEqual(["aud", "exp", "iat", "iss", "scope"]);

        for (const [key, value] of Object.entries(payload)) {
          expect(value).toEqual(claims[key]);
        }
      });
    });

    describe("when including the optional `sub` claim", () => {
      it("sends a JWT with the 6 keys", async () => {
        const claims = { ...requiredClaims, ...optionalClaims };
        await client.assertion().getToken(claims, encodingOptions);

        expect(requestBody, "No access token request was made!").not.toBeNull();
        expect(requestBody!["grant_type"]).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
        expect(requestBody!["assertion"]).toBeTypeOf("string");

        const [payload, header] = decode();
        expect(header["alg"]).toBe("RS256");
        expect(Object.keys(payload).sort()).toEqual(["aud", "exp", "iat", "iss", "scope", "sub"]);

        for (const [key, value] of Object.entries(payload)) {
          expect(value).toEqual(claims[key as keyof typeof claims]);
        }
      });
    });
  });
});
