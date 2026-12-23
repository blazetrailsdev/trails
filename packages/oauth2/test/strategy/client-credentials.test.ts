import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import { beforeEach, describe, expect, it } from "vitest";
import type { Headers } from "../../lib/connection.js";
import { OAuth2 } from "../../lib/oauth2.js";
import { NotFound, testAdapter } from "../support/test-adapter.js";

describe("OAuth2::Strategy::ClientCredentials", () => {
  const kvformToken = "expires_in=600&access_token=salmon&refresh_token=trout";
  const jsonToken = '{"expires_in":600,"access_token":"salmon","refresh_token":"trout"}';
  let mode: string;
  let lastHeaders: Headers;
  let access: InstanceType<typeof OAuth2.AccessToken>;
  let client: InstanceType<typeof OAuth2.Client>;
  let subject: InstanceType<typeof OAuth2.Strategy.ClientCredentials>;

  const tokenResponse = (): [number, Record<string, string>, string] => {
    switch (mode) {
      case "formencoded":
        return [200, { "Content-Type": "application/x-www-form-urlencoded" }, kvformToken];
      case "json":
        return [200, { "Content-Type": "application/json" }, jsonToken];
      default:
        throw new ArgumentError(`Bad @mode: ${mode}`);
    }
  };

  beforeEach(() => {
    client = new OAuth2.Client("abc", "def", { site: "http://api.example.com" }, (builder) =>
      builder.adapter(
        testAdapter((stub) => {
          stub.post("/oauth/token", { grant_type: "client_credentials" }, (env) => {
            const [clientId, clientSecret] = strNew(
              Base64.decode64(env.requestHeaders.get("Authorization")!.split(" ")[1]),
            ).split(":");
            if (!(clientId === "abc" && clientSecret === "def")) throw new NotFound();
            lastHeaders = env.requestHeaders;
            return tokenResponse();
          });
          stub.post(
            "/oauth/token",
            { client_id: "abc", client_secret: "def", grant_type: "client_credentials" },
            tokenResponse,
          );
        }),
      ),
    );
    subject = client.clientCredentials();
  });

  describe("#authorize_url", () => {
    it("raises NotImplementedError", () => {
      expect(() => subject.authorizeUrl()).toThrow(NotImplementedError);
    });
  });

  for (const tokenMode of ["json", "formencoded"]) {
    for (const authScheme of ["basic_auth", "request_body"]) {
      describe(`#get_token (${tokenMode}) (${authScheme})`, () => {
        beforeEach(async () => {
          mode = tokenMode;
          client.options.authScheme = { basic_auth: "basicAuth", request_body: "requestBody" }[
            authScheme
          ]!;
          access = (await subject.getToken())!;
        });

        it("returns AccessToken with same Client", () => {
          expect(access.client).toBe(client);
        });

        it("returns AccessToken with #token", () => {
          expect(access.token).toBe("salmon");
        });

        it("returns AccessToken without #refresh_token", () => {
          expect(access.refreshToken).toBe("trout");
        });

        it("returns AccessToken with #expires_in", () => {
          expect(access.expiresIn).toBe(600);
        });

        it("returns AccessToken with #expires_at", () => {
          expect(access.expiresAt).not.toBeNull();
        });
      });
    }
  }

  describe("#get_token (with extra header parameters)", () => {
    beforeEach(async () => {
      mode = "json";
      access = (await subject.getToken({ headers: { "X-Extra-Header": "wow" } }))!;
    });

    it("sends the header correctly.", () => {
      expect(lastHeaders.get("X-Extra-Header")).toBe("wow");
    });
  });

  describe("#get_token (with option overriding response)", () => {
    beforeEach(async () => {
      mode = "json";
      access = (await subject.getToken({}, { refresh_token: "guppy" }))!;
    });

    it("override is applied", () => {
      expect(access.token).toBe("salmon");
      expect(access.refreshToken).toBe("guppy");
    });
  });
});
