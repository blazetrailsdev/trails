import type {} from "@blazetrails/vitest-matchers";
import { JWT, InvalidAudError, InvalidIssuerError, MissingRequiredClaim } from "@blazetrails/jwt";
import { OAuth2 as TopLevelOAuth2 } from "@blazetrails/oauth2";
import { OmniAuth } from "@blazetrails/omniauth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoogleOauth2 } from "../../../lib/omniauth-google-oauth2.js";
import { connectionBuild, json, stubClient } from "../../helper.js";

type Params = Record<string, unknown>;
type AccessToken = NonNullable<GoogleOauth2["accessToken"]>;
interface Internals {
  accessToken: AccessToken | null;
  client: () => unknown;
  request: () => unknown;
  rawInfo: () => Promise<Params>;
  stripUnnecessaryQueryParameters(query: string | null): string | null;
  tokenInfo(accessToken: string): Promise<Params>;
}

const { AccessToken, Client } = TopLevelOAuth2;
const internals = (strategy: GoogleOauth2) => strategy as unknown as Internals;
const now = () => Math.floor(Date.now() / 1000);

describe("OmniAuth::Strategies::GoogleOauth2", () => {
  const app = async () => [200, {}, ["Hello."]];

  let request: Params & { params: Params; env: Params };
  let subject: GoogleOauth2;

  const stubRequest = (overrides: Params = {}) => {
    request = {
      params: {},
      cookies: {},
      env: {},
      contentType: null,
      isXhr: () => false,
      ...overrides,
    };
  };
  const build = (options: Params = {}, klass = GoogleOauth2): GoogleOauth2 => {
    subject = new klass(app, "appid", "secret", options);
    vi.spyOn(internals(subject), "request").mockImplementation(() => request);
    return subject;
  };
  const stubRawInfo = (rawInfo: Params) =>
    vi.spyOn(internals(subject), "rawInfo").mockResolvedValue(rawInfo);
  const stubConnection = (stubs: Parameters<typeof connectionBuild>[0]) => {
    (subject.options.clientOptions as Params).connectionBuild = connectionBuild(stubs);
  };

  beforeEach(() => {
    OmniAuth.config().testMode = true;
    stubRequest();
    build();
  });

  afterEach(() => {
    OmniAuth.config().testMode = false;
    vi.restoreAllMocks();
  });

  describe("#client_options", () => {
    it("has correct site", () => {
      expect(subject.client().site).toEqual("https://oauth2.googleapis.com");
    });

    it("has correct authorize_url", () => {
      expect(subject.client().options.authorizeUrl).toEqual(
        "https://accounts.google.com/o/oauth2/auth",
      );
    });

    it("has correct token_url", () => {
      expect(subject.client().options.tokenUrl).toEqual("/token");
    });

    describe("overrides", () => {
      describe("as strings", () => {
        it("should allow overriding the site", () => {
          build({ clientOptions: new Map([["site", "https://example.com"]]) });
          expect(subject.client().site).toEqual("https://example.com");
        });

        it("should allow overriding the authorize_url", () => {
          build({ clientOptions: new Map([["authorizeUrl", "https://example.com"]]) });
          expect(subject.client().options.authorizeUrl).toEqual("https://example.com");
        });

        it("should allow overriding the token_url", () => {
          build({ clientOptions: new Map([["tokenUrl", "https://example.com"]]) });
          expect(subject.client().options.tokenUrl).toEqual("https://example.com");
        });
      });

      describe("as symbols", () => {
        it("should allow overriding the site", () => {
          build({ clientOptions: { site: "https://example.com" } });
          expect(subject.client().site).toEqual("https://example.com");
        });

        it("should allow overriding the authorize_url", () => {
          build({ clientOptions: { authorizeUrl: "https://example.com" } });
          expect(subject.client().options.authorizeUrl).toEqual("https://example.com");
        });

        it("should allow overriding the token_url", () => {
          build({ clientOptions: { tokenUrl: "https://example.com" } });
          expect(subject.client().options.tokenUrl).toEqual("https://example.com");
        });
      });
    });
  });

  describe("#authorize_options", () => {
    for (const k of [
      "access_type",
      "hd",
      "login_hint",
      "prompt",
      "scope",
      "state",
      "device_id",
      "device_name",
    ]) {
      it(`should support ${k}`, async () => {
        build({ [k]: "http://someval" });
        expect((await subject.authorizeParams()).get(k)).toEqual("http://someval");
      });
    }

    describe("redirect_uri", () => {
      it("should default to nil", async () => {
        build({});
        expect((await subject.authorizeParams()).get("redirect_uri")).toEqual(null);
      });

      it("should set the redirect_uri parameter if present", async () => {
        build({ redirect_uri: "https://example.com" });
        expect((await subject.authorizeParams()).get("redirect_uri")).toEqual(
          "https://example.com",
        );
      });
    });

    describe("access_type", () => {
      it('should default to "offline"', async () => {
        build({});
        expect((await subject.authorizeParams()).get("access_type")).toEqual("offline");
      });

      it("should set the access_type parameter if present", async () => {
        build({ access_type: "online" });
        expect((await subject.authorizeParams()).get("access_type")).toEqual("online");
      });
    });

    describe("hd", () => {
      it("should default to nil", async () => {
        expect((await subject.authorizeParams()).get("hd")).toEqual(null);
      });

      it("should set the hd (hosted domain) parameter if present", async () => {
        build({ hd: "example.com" });
        expect((await subject.authorizeParams()).get("hd")).toEqual("example.com");
      });

      it("should set the hd parameter and work with nil hd (gmail)", async () => {
        build({ hd: null });
        expect((await subject.authorizeParams()).get("hd")).toEqual(null);
      });

      it("should set the hd parameter to * if set (only allows G Suite emails)", async () => {
        build({ hd: "*" });
        expect((await subject.authorizeParams()).get("hd")).toEqual("*");
      });
    });

    describe("login_hint", () => {
      it("should default to nil", async () => {
        expect((await subject.authorizeParams()).get("login_hint")).toEqual(null);
      });

      it("should set the login_hint parameter if present", async () => {
        build({ login_hint: "john@example.com" });
        expect((await subject.authorizeParams()).get("login_hint")).toEqual("john@example.com");
      });
    });

    describe("prompt", () => {
      it("should default to nil", async () => {
        expect((await subject.authorizeParams()).get("prompt")).toEqual(null);
      });

      it("should set the prompt parameter if present", async () => {
        build({ prompt: "consent select_account" });
        expect((await subject.authorizeParams()).get("prompt")).toEqual("consent select_account");
      });
    });

    describe("request_visible_actions", () => {
      it("should default to nil", async () => {
        expect((await subject.authorizeParams()).get("request_visible_actions")).toEqual(null);
      });

      it("should set the request_visible_actions parameter if present", async () => {
        build({ request_visible_actions: "something" });
        expect((await subject.authorizeParams()).get("request_visible_actions")).toEqual(
          "something",
        );
      });
    });

    describe("include_granted_scopes", () => {
      it("should default to nil", async () => {
        expect((await subject.authorizeParams()).get("include_granted_scopes")).toEqual(null);
      });

      it("should set the include_granted_scopes parameter if present", async () => {
        build({ include_granted_scopes: "true" });
        expect((await subject.authorizeParams()).get("include_granted_scopes")).toEqual("true");
      });
    });

    describe("enable_granular_consent", () => {
      it("should default to nil", async () => {
        expect((await subject.authorizeParams()).get("enable_granular_consent")).toEqual(null);
      });

      it("should set the enable_granular_consent parameter if present", async () => {
        build({ enable_granular_consent: "true" });
        expect((await subject.authorizeParams()).get("enable_granular_consent")).toEqual("true");
      });
    });

    describe("scope", () => {
      it("should expand scope shortcuts", async () => {
        build({ scope: "calendar" });
        expect((await subject.authorizeParams()).get("scope")).toEqual(
          "https://www.googleapis.com/auth/calendar",
        );
      });

      it("should leave base scopes as is", async () => {
        build({ scope: "profile" });
        expect((await subject.authorizeParams()).get("scope")).toEqual("profile");
      });

      it("should join scopes", async () => {
        build({ scope: "profile,email" });
        expect((await subject.authorizeParams()).get("scope")).toEqual("profile email");
      });

      it("should deal with whitespace when joining scopes", async () => {
        build({ scope: "profile, email" });
        expect((await subject.authorizeParams()).get("scope")).toEqual("profile email");
      });

      it("should set default scope to email,profile", async () => {
        expect((await subject.authorizeParams()).get("scope")).toEqual("email profile");
      });

      it("should support space delimited scopes", async () => {
        build({ scope: "profile email" });
        expect((await subject.authorizeParams()).get("scope")).toEqual("profile email");
      });

      it("should support extremely badly formed scopes", async () => {
        build({ scope: "profile email,foo,steve yeah http://example.com" });
        expect((await subject.authorizeParams()).get("scope")).toEqual(
          "profile email https://www.googleapis.com/auth/foo https://www.googleapis.com/auth/steve https://www.googleapis.com/auth/yeah http://example.com",
        );
      });
    });

    describe("state", () => {
      it("should set the state parameter", async () => {
        build({ state: "some_state" });
        expect((await subject.authorizeParams()).get("state")).toEqual("some_state");
        expect((await subject.authorizeParams()).state).toEqual("some_state");
        expect((subject.session() as Params)["omniauth.state"]).toEqual("some_state");
      });

      it("should set the omniauth.state dynamically", async () => {
        stubRequest({ params: { state: "some_state" } });
        expect((await subject.authorizeParams()).get("state")).toEqual("some_state");
        expect((await subject.authorizeParams()).state).toEqual("some_state");
        expect((subject.session() as Params)["omniauth.state"]).toEqual("some_state");
      });
    });

    describe("overrides", () => {
      it("should include top-level options that are marked as :authorize_options", async () => {
        build({
          authorizeOptions: ["scope", "foo", "request_visible_actions"],
          scope: "http://bar",
          foo: "baz",
          hd: "wow",
          request_visible_actions: "something",
        });
        expect((await subject.authorizeParams()).get("scope")).toEqual("http://bar");
        expect((await subject.authorizeParams()).get("foo")).toEqual("baz");
        expect((await subject.authorizeParams()).get("hd")).toEqual(null);
        expect((await subject.authorizeParams()).get("request_visible_actions")).toEqual(
          "something",
        );
      });

      describe("request overrides", () => {
        for (const k of ["access_type", "hd", "login_hint", "prompt", "scope", "state"]) {
          describe(`authorize option ${k}`, () => {
            beforeEach(() => {
              stubRequest({ params: { [k]: "http://example.com" } });
            });

            describe("when overridable_authorize_options is default", () => {
              it(`should set the ${k} authorize option dynamically in the request`, async () => {
                build({ k: "" });
                expect((await subject.authorizeParams()).get(k)).toEqual("http://example.com");
              });
            });

            describe("when overridable_authorize_options is empty", () => {
              it(`should not set the ${k} authorize option dynamically in the request`, async () => {
                build({ k: "", overridableAuthorizeOptions: [] });
                expect((await subject.authorizeParams()).get(k)).not.toEqual("http://example.com");
              });
            });
          });
        }

        describe("custom authorize_options", () => {
          beforeEach(() => {
            stubRequest({ params: { foo: "something" } });
          });

          describe("when overridable_authorize_options is default", () => {
            it("should not support request overrides from custom authorize_options", async () => {
              build({ authorizeOptions: ["foo"], foo: "" });
              expect((await subject.authorizeParams()).get("foo")).not.toEqual("something");
            });
          });

          describe("when overridable_authorize_options is customized", () => {
            it("should support request overrides from custom authorize_options", async () => {
              build({ authorizeOptions: ["foo"], overridableAuthorizeOptions: ["foo"], foo: "" });
              expect((await subject.authorizeParams()).get("foo")).toEqual("something");
            });
          });
        });
      });
    });
  });

  describe("#authorize_params", () => {
    it("should include any authorize params passed in the :authorize_params option", async () => {
      build({
        authorizeParams: { request_visible_actions: "something", foo: "bar", baz: "zip" },
        hd: "wow",
        bad: "not_included",
      });
      expect((await subject.authorizeParams()).get("request_visible_actions")).toEqual("something");
      expect((await subject.authorizeParams()).get("foo")).toEqual("bar");
      expect((await subject.authorizeParams()).get("baz")).toEqual("zip");
      expect((await subject.authorizeParams()).get("hd")).toEqual("wow");
      expect((await subject.authorizeParams()).get("bad")).toEqual(null);
    });
  });

  describe("#token_params", () => {
    it("should include any token params passed in the :token_params option", async () => {
      build({ tokenParams: { foo: "bar", baz: "zip" } });
      expect((await subject.tokenParams()).get("foo")).toEqual("bar");
      expect((await subject.tokenParams()).get("baz")).toEqual("zip");
    });
  });

  describe("#token_options", () => {
    it("should include top-level options that are marked as :token_options", async () => {
      build({ tokenOptions: ["scope", "foo"], scope: "bar", foo: "baz", bad: "not_included" });
      expect((await subject.tokenParams()).get("scope")).toEqual("bar");
      expect((await subject.tokenParams()).get("foo")).toEqual("baz");
      expect((await subject.tokenParams()).get("bad")).toEqual(null);
    });
  });

  describe("#callback_url", () => {
    const baseUrl = "https://example.com";

    it("has the correct default callback path", () => {
      vi.spyOn(subject, "fullHost").mockReturnValue(baseUrl);
      vi.spyOn(subject, "scriptName").mockReturnValue("");
      expect(subject.callbackUrl()).toEqual(`${baseUrl}/auth/google_oauth2/callback`);
    });

    it("should set the callback path with script_name if present", () => {
      vi.spyOn(subject, "fullHost").mockReturnValue(baseUrl);
      vi.spyOn(subject, "scriptName").mockReturnValue("/v1");
      expect(subject.callbackUrl()).toEqual(`${baseUrl}/v1/auth/google_oauth2/callback`);
    });

    it("should set the callback_path parameter if present", () => {
      build({ callbackPath: "/auth/foo/callback" });
      vi.spyOn(subject, "fullHost").mockReturnValue(baseUrl);
      vi.spyOn(subject, "scriptName").mockReturnValue("");
      expect(subject.callbackUrl()).toEqual(`${baseUrl}/auth/foo/callback`);
    });
  });

  describe("#uid", () => {
    beforeEach(() => {
      const client = stubClient({ "GET /oauth2/v3/userinfo": () => json({ sub: "12345" }) });
      subject.accessToken = AccessToken.fromHash(client, { access_token: "a" });
    });

    it("should return the sub from raw_info as uid", async () => {
      expect(await subject.uid()).toEqual("12345");
    });
  });

  describe("#info", () => {
    let responseHash: Params;

    beforeEach(() => {
      const client = stubClient({ "GET /oauth2/v3/userinfo": () => json(responseHash) });
      subject.accessToken = AccessToken.fromHash(client, { access_token: "a" });
    });

    describe("with verified email", () => {
      beforeEach(() => {
        responseHash = { email: "something@domain.invalid", email_verified: true };
      });

      it("should return equal email and unverified_email", async () => {
        expect((await subject.info())["email"]).toEqual("something@domain.invalid");
        expect((await subject.info())["unverifiedEmail"]).toEqual("something@domain.invalid");
      });
    });

    describe("with unverified email", () => {
      beforeEach(() => {
        responseHash = { email: "something@domain.invalid", email_verified: false };
      });

      it("should return nil email, and correct unverified email", async () => {
        expect((await subject.info())["email"] ?? null).toEqual(null);
        expect((await subject.info())["unverifiedEmail"]).toEqual("something@domain.invalid");
      });
    });
  });

  describe("#credentials", () => {
    beforeEach(() => {
      subject.accessToken = AccessToken.fromHash(new Client("abc", "def"), {
        access_token: "valid_access_token",
        expires_at: 123_456_789,
        refresh_token: "valid_refresh_token",
      });
      stubConnection({
        "POST /oauth2/v3/tokeninfo access_token=valid_access_token": () =>
          json({
            aud: "000000000000.apps.googleusercontent.com",
            sub: "123456789",
            scope: "profile email",
          }),
      });
    });

    it("should return access token and (optionally) refresh token", async () => {
      expect(await subject.credentials()).toMatchObject({
        token: "valid_access_token",
        refreshToken: "valid_refresh_token",
        scope: "profile email",
        expiresAt: 123_456_789,
        expires: true,
      });
    });
  });

  describe("#extra", () => {
    let client: InstanceType<typeof Client>;

    beforeEach(() => {
      client = stubClient({ "GET /oauth2/v3/userinfo": () => json({ sub: "12345" }) });
    });

    const accessTokenWith = (idToken: string) =>
      AccessToken.fromHash(client, { access_token: "valid_access_token", id_token: idToken });

    describe("id_token", () => {
      for (const issuer of ["accounts.google.com", "https://accounts.google.com"]) {
        describe("when the id_token is passed into the access token", () => {
          let tokenInfo: Params;
          let idToken: string;

          beforeEach(() => {
            tokenInfo = {
              abc: "xyz",
              exp: now() + 3600,
              sub: "12345",
              nbf: now() - 60,
              iat: now(),
              aud: "appid",
              iss: issuer,
            };
            idToken = JWT.encode(tokenInfo, "secret");
            subject.accessToken = accessTokenWith(idToken);
          });

          it("should include id_token when set on the access_token", async () => {
            expect(await subject.extra()).toInclude({ idToken });
          });

          it("should include id_info when id_token is set on the access_token and skip_jwt is false", async () => {
            subject.options.skipJwt = false;
            expect(await subject.extra()).toInclude({ idInfo: tokenInfo });
          });

          it("should not include id_info when id_token is set on the access_token and skip_jwt is true", async () => {
            subject.options.skipJwt = true;
            expect(await subject.extra()).not.toHaveKey("idInfo");
          });

          it("should include id_info when id_token is set on the access_token by default", async () => {
            expect(await subject.extra()).toInclude({ idInfo: tokenInfo });
          });

          it("decodes the token only once across repeated extra calls", async () => {
            const decode = vi.spyOn(JWT, "decode");

            await subject.extra();
            await subject.extra();

            expect(decode).toHaveBeenCalledTimes(1);
          });
        });
      }

      describe("when the id_token is issued by an invalid issuer", () => {
        beforeEach(() => {
          const tokenInfo = {
            abc: "xyz",
            exp: now() + 3600,
            sub: "12345",
            nbf: now() - 60,
            iat: now(),
            aud: "appid",
            iss: "fake.google.com",
          };
          subject.accessToken = accessTokenWith(JWT.encode(tokenInfo, "secret"));
        });

        it("raises JWT::InvalidIssuerError", async () => {
          await expect(subject.extra()).rejects.toThrow(InvalidIssuerError);
        });
      });

      describe("when the id_token is minted for an authorized client", () => {
        let accessToken: AccessToken;

        beforeEach(() => {
          const tokenInfo = {
            exp: now() + 3600,
            sub: "12345",
            nbf: now() - 60,
            iat: now(),
            aud: "android-client-id",
            iss: "https://accounts.google.com",
          };
          accessToken = accessTokenWith(JWT.encode(tokenInfo, "secret"));
          subject.accessToken = accessToken;
        });

        it("decodes it when that client is configured", async () => {
          const strategy = build({ authorizedClientIds: ["android-client-id"] });
          strategy.accessToken = accessToken;

          expect((await strategy.extra())["idInfo"]).toInclude({ aud: "android-client-id" });
        });

        it("rejects it when that client is not configured", async () => {
          await expect(subject.extra()).rejects.toThrow(InvalidAudError);
        });
      });

      describe("when the id_token omits a required claim", () => {
        beforeEach(() => {
          const tokenInfo = {
            exp: now() + 3600,
            aud: "appid",
            iss: "https://accounts.google.com",
          };
          subject.accessToken = accessTokenWith(JWT.encode(tokenInfo, "secret"));
        });

        it("raises rather than exposing the remaining claims", async () => {
          await expect(subject.extra()).rejects.toThrow(
            expect.objectContaining({
              constructor: MissingRequiredClaim,
              message: expect.stringMatching(/sub/),
            }),
          );
        });
      });

      describe("when the access token is empty or nil", () => {
        beforeEach(() => {
          subject.accessToken = new AccessToken(client, null, { refresh_token: "foo" });
        });

        it("should not include id_token", async () => {
          expect(await subject.extra()).not.toHaveKey("idToken");
        });

        it("should not include id_info", async () => {
          expect(await subject.extra()).not.toHaveKey("idInfo");
        });
      });

      describe("when the access token does not include an id_token", () => {
        beforeEach(() => {
          subject.accessToken = AccessToken.fromHash(client, {
            access_token: "opaque_access_token",
          });
        });

        it("does not treat the opaque access token as an id_token", async () => {
          expect(await subject.extra()).not.toInclude("idToken", "idInfo");
        });
      });
    });

    describe("raw_info", () => {
      beforeEach(() => {
        const tokenInfo = {
          abc: "xyz",
          exp: now() + 3600,
          sub: "12345",
          nbf: now() - 60,
          iat: now(),
          aud: "appid",
          iss: "accounts.google.com",
        };
        subject.accessToken = AccessToken.fromHash(client, {
          id_token: JWT.encode(tokenInfo, "secret"),
        });
      });

      describe("when skip_info is true", () => {
        beforeEach(() => {
          subject.options.skipInfo = true;
        });

        it("should not include raw_info", async () => {
          expect(await subject.extra()).not.toHaveKey("rawInfo");
        });
      });

      describe("when skip_info is false", () => {
        beforeEach(() => {
          subject.options.skipInfo = false;
        });

        it("should include raw_info", async () => {
          const { rawInfo } = await subject.extra();
          expect(Object.fromEntries(rawInfo as Map<string, unknown>)).toEqual({ sub: "12345" });
        });
      });
    });
  });

  describe("populate auth hash urls", () => {
    it("should populate url map in auth hash if link present in raw_info", async () => {
      stubRawInfo({ name: "Foo", profile: "https://plus.google.com/123456" });
      expect(((await subject.info())["urls"] as Params)["google"]).toEqual(
        "https://plus.google.com/123456",
      );
    });

    it("should not populate url map in auth hash if no link present in raw_info", async () => {
      stubRawInfo({ name: "Foo" });
      expect(await subject.info()).not.toHaveKey("urls");
    });
  });

  describe("image options", () => {
    it("should have no image if a picture is not present", async () => {
      build({ imageAspectRatio: "square" });
      stubRawInfo({ name: "User Without Pic" });
      expect((await subject.info())["image"] ?? null).toBeNull();
    });

    describe("when a picture is returned from google", () => {
      it("should return the image with size specified in the `image_size` option", async () => {
        build({ imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50",
        );
      });

      it("should return the image with size specified in the `image_size` option when sizing is in the picture", async () => {
        build({ imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s96",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50",
        );
      });

      it("should return the image with size specified in the `image_size` option when sizing is in the picture and cropped", async () => {
        build({ imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s96-c",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50",
        );
      });

      it("should handle a picture with too many slashes", async () => {
        build({ imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a//ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50",
        );
      });

      it("should handle a picture with a size query parameter", async () => {
        build({ imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0?sz=96",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50",
        );
      });

      it("should handle a picture with a size query parameter and sizing is in the picture", async () => {
        build({ imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s96-c?sz=96",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50",
        );
      });

      it("should handle a picture with a size query parameter and other valid query parameters correctly", async () => {
        build({ imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0?sz=50&hello=true&life=42",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50?hello=true&life=42",
        );
      });

      it("should handle a picture with a size query parameter, other valid query parameters and sizing is in the picture correctly", async () => {
        build({ imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s96-c?sz=50&hello=true&life=42",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50?hello=true&life=42",
        );
      });

      it("should handle a picture with other valid query parameters correctly", async () => {
        build({ imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0?hello=true&life=42",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50?hello=true&life=42",
        );
      });

      it("should return the image with width and height specified in the `image_size` option", async () => {
        build({ imageSize: { width: 50, height: 40 } });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=w50-h40",
        );
      });

      it("should return the image with width and height specified in the `image_size` option when sizing is in the picture", async () => {
        build({ imageSize: { width: 50, height: 40 } });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=w100-h80-c",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=w50-h40",
        );
      });

      it("should return square image when square `image_aspect_ratio` is specified", async () => {
        build({ imageAspectRatio: "square" });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=c",
        );
      });

      it("should return square image when square `image_aspect_ratio` is specified and sizing is in the picture", async () => {
        build({ imageAspectRatio: "square" });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50-c",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=c",
        );
      });

      it("should return smart image when smart `image_aspect_ratio` is specified", async () => {
        build({ imageAspectRatio: "smart" });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=p",
        );
      });

      it("should return smart image when smart `image_aspect_ratio` is specified and sizing is in the picture", async () => {
        build({ imageAspectRatio: "smart" });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50-c",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=p",
        );
      });

      it("should return square sized image when square `image_aspect_ratio` and `image_size` is set", async () => {
        build({ imageAspectRatio: "square", imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50-c",
        );
      });

      it("should return square sized image when square `image_aspect_ratio` and `image_size` is set and sizing is in the picture", async () => {
        build({ imageAspectRatio: "square", imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s90",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50-c",
        );
      });

      it("should return smart sized image when smart `image_aspect_ratio` and `image_size` is set", async () => {
        build({ imageAspectRatio: "smart", imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50-p",
        );
      });

      it("should return smart sized image when smart `image_aspect_ratio` and `image_size` is set and sizing is in the picture", async () => {
        build({ imageAspectRatio: "smart", imageSize: 50 });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s90",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=s50-p",
        );
      });

      it("should return square sized image when square `image_aspect_ratio` and `image_size` has height and width", async () => {
        build({ imageAspectRatio: "square", imageSize: { width: 50, height: 40 } });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=w50-h40-c",
        );
      });

      it("should return square sized image when square `image_aspect_ratio` and `image_size` has height and width and sizing is in the picture", async () => {
        build({ imageAspectRatio: "square", imageSize: { width: 50, height: 40 } });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=w100-h80-c",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=w50-h40-c",
        );
      });

      it("should return smart sized image when smart `image_aspect_ratio` and `image_size` has height and width", async () => {
        build({ imageAspectRatio: "smart", imageSize: { width: 50, height: 40 } });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=w50-h40-p",
        );
      });

      it("should return smart sized image when smart `image_aspect_ratio` and `image_size` has height and width and sizing is in the picture", async () => {
        build({ imageAspectRatio: "smart", imageSize: { width: 50, height: 40 } });
        stubRawInfo({
          picture:
            "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=w100-h80-c",
        });
        expect((await subject.info())["image"]).toEqual(
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0=w50-h40-p",
        );
      });
    });

    it("should return original image if no options are provided", async () => {
      stubRawInfo({
        picture:
          "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
      });
      expect((await subject.info())["image"]).toEqual(
        "https://lh3.googleusercontent.com/a/ACg8ocKN8F32STvmW-LG0Rl_9re5-Pv2cCn0ayodas6BQFPGEArMOtn0",
      );
    });
  });

  describe("strip_unnecessary_query_parameters", () => {
    it("should return nil when query_parameters is nil", () => {
      expect(internals(subject).stripUnnecessaryQueryParameters(null)).toBeNull();
    });

    it("should return nil when sz is the only parameter", () => {
      expect(internals(subject).stripUnnecessaryQueryParameters("sz=50")).toBeNull();
    });

    it("should strip sz and return remaining parameters", () => {
      expect(
        internals(subject).stripUnnecessaryQueryParameters("sz=50&hello=true&life=42"),
      ).toEqual("hello=true&life=42");
    });

    it("should return all parameters when sz is not present", () => {
      expect(internals(subject).stripUnnecessaryQueryParameters("hello=true&life=42")).toEqual(
        "hello=true&life=42",
      );
    });
  });
});
