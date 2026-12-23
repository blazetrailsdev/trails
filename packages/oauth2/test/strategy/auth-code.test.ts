import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { JSON } from "@blazetrails/ruby-compat/json";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OAuth2 } from "../../lib/oauth2.js";
import { testAdapter } from "../support/test-adapter.js";

describe("OAuth2::Strategy::AuthCode", () => {
  const code = "sushi";
  const kvformToken = "expires_in=600&access_token=salmon&refresh_token=trout&extra_param=steve";
  const facebookToken = kvformToken.replaceAll("_in", "");
  const redirectUri = "http://example.com/redirect_uri";
  const microsoftToken = "id_token=i_am_MSFT";
  const FORM = { "Content-Type": "application/x-www-form-urlencoded" };
  let jsonToken: string;
  let mode: string;
  let client: InstanceType<typeof OAuth2.Client>;
  let subject: InstanceType<typeof OAuth2.Strategy.AuthCode>;

  const tokenResponse = (modes: string[]): [number, Record<string, string>, string] => {
    if (!modes.includes(mode)) throw new ArgumentError(`Bad @mode: ${mode}`);
    switch (mode) {
      case "formencoded":
        return [200, FORM, kvformToken];
      case "json":
        return [200, { "Content-Type": "application/json" }, jsonToken];
      case "from_facebook":
        return [200, FORM, facebookToken];
      default:
        return [200, FORM, microsoftToken];
    }
  };

  beforeEach(() => {
    jsonToken = JSON.generate({
      expires_in: 600,
      access_token: "salmon",
      refresh_token: "trout",
      extra_param: "steve",
    });
    client = new OAuth2.Client("abc", "def", { site: "http://api.example.com" }, (builder) =>
      builder.adapter(
        testAdapter((stub) => {
          const params = {
            client_id: "abc",
            client_secret: "def",
            code: "sushi",
            grant_type: "authorization_code",
          };
          stub.get(`/oauth/token?client_id=abc&code=${code}&grant_type=authorization_code`, () =>
            tokenResponse(["formencoded", "json", "from_facebook", "from_microsoft"]),
          );
          stub.post("/oauth/token", params, () =>
            tokenResponse(["formencoded", "json", "from_facebook"]),
          );
          stub.post("/oauth/token", { ...params, redirect_uri: redirectUri }, () => [
            200,
            { "Content-Type": "application/json" },
            jsonToken,
          ]);
        }),
      ),
    );
    subject = client.authCode();
  });

  describe("#authorize_url", () => {
    it("includes the client_id", () => {
      expect(subject.authorizeUrl()).toContain("client_id=abc");
    });

    it("includes the type", () => {
      expect(subject.authorizeUrl()).toContain("response_type=code");
    });

    it("does not include the client_secret", () => {
      expect(subject.authorizeUrl()).not.toContain("client_secret=def");
    });

    it("raises an error if the client_secret is passed in", () => {
      expect(() => subject.authorizeUrl({ clientSecret: "def" })).toThrow(ArgumentError);
    });

    it("raises an error if the client_secret is passed in with string keys", () => {
      expect(() => subject.authorizeUrl({ client_secret: "def" })).toThrow(ArgumentError);
    });

    it("includes passed in options", () => {
      const cb = "http://myserver.local/oauth/callback";
      expect(subject.authorizeUrl({ redirect_uri: cb })).toContain(
        `redirect_uri=${encodeURIComponent(cb)}`,
      );
    });
  });

  describe("#get_token (with dynamic redirect_uri)", () => {
    beforeEach(() => {
      mode = "json";
      client.options.tokenMethod = "post";
      client.options.authScheme = "requestBody";
      client.options.redirectUri = redirectUri;
    });

    it("does not raise error", async () => {
      await expect(subject.getToken(code, { redirect_uri: redirectUri })).resolves.not.toThrow();
    });

    it("gets a token", async () => {
      const access = await subject.getToken(code, { redirect_uri: redirectUri });

      expect(access!.token).toBe("salmon");
    });
  });

  describe("#get_token (handling utf-8 data)", () => {
    beforeEach(() => {
      jsonToken = JSON.generate({
        expires_in: 600,
        access_token: "salmon",
        refresh_token: "trout",
        extra_param: "André",
      });
      mode = "json";
      client.options.tokenMethod = "post";
      client.options.authScheme = "requestBody";
    });

    it("does not raise an error", async () => {
      await expect(subject.getToken(code)).resolves.not.toThrow();
    });

    it("does not create an error instance", async () => {
      const initialize = vi.spyOn(OAuth2.Error.prototype as never, "errorMessage");

      await subject.getToken(code);

      expect(initialize).not.toHaveBeenCalled();
    });

    it("can get a token", async () => {
      const access = await subject.getToken(code);
      expect(access!.token).toBe("salmon");
    });
  });

  describe("#get_token (from microsoft)", () => {
    it("doesn't treat an OpenID Connect token with only an id_token (like from Microsoft) as invalid", async () => {
      mode = "from_microsoft";
      client.options.tokenMethod = "get";
      client.options.authScheme = "requestBody";
      const access = await subject.getToken(code);
      expect(access!.token).toBe("i_am_MSFT");
    });
  });

  for (const tokenMode of ["json", "formencoded", "from_facebook"]) {
    for (const verb of ["get", "post"]) {
      describe(`#get_token (${tokenMode}, access_token_method=${verb}`, () => {
        let access: InstanceType<typeof OAuth2.AccessToken>;

        beforeEach(async () => {
          mode = tokenMode;
          client.options.tokenMethod = verb;
          client.options.authScheme = "requestBody";
          access = (await subject.getToken(code))!;
        });

        it("returns AccessToken with same Client", () => {
          expect(access.client).toBe(client);
        });

        it("returns AccessToken with #token", () => {
          expect(access.token).toBe("salmon");
        });

        it("returns AccessToken with #refresh_token", () => {
          expect(access.refreshToken).toBe("trout");
        });

        it("returns AccessToken with #expires_in", () => {
          expect(access.expiresIn).toBe(600);
        });

        it("returns AccessToken with #expires_at", () => {
          expect(access.expiresAt).toBeTypeOf("number");
        });

        it("returns AccessToken with params accessible via []", () => {
          expect(access.aref("extra_param")).toBe("steve");
        });
      });
    }
  }
});
