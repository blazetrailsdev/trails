import type {} from "@blazetrails/vitest-matchers";
import {
  JWK,
  JWT,
  InvalidAudError,
  InvalidIssuerError,
  MissingRequiredClaim,
} from "@blazetrails/jwt";
import { OAuth2 as TopLevelOAuth2 } from "@blazetrails/oauth2";
import { OmniAuth } from "@blazetrails/omniauth";
import { CallbackError } from "@blazetrails/omniauth-oauth2";
import { Warning } from "@blazetrails/ruby-compat/kernel-warn";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SocketError } from "@blazetrails/ruby-compat/socket";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { GoogleOauth2 } from "../../../lib/omniauth-google-oauth2.js";
import { connectionBuild, json, stubClient, type Reply } from "../../helper.js";

type Params = Record<string, unknown>;
type AccessToken = NonNullable<GoogleOauth2["accessToken"]>;
interface Internals {
  accessToken: AccessToken | null;
  client: () => unknown;
  request: () => unknown;
  rawInfo: () => Promise<Params>;
  stripUnnecessaryQueryParameters(query: string | null): string | null;
  tokenInfo(accessToken: string): Promise<Params>;
  userinfoFor(accessToken: string): Promise<Params>;
  verifyHd(accessToken: AccessToken): Promise<boolean>;
  verifyToken(accessToken: string | null): Promise<boolean>;
}

const { AccessToken, Client } = TopLevelOAuth2;
const internals = (strategy: GoogleOauth2) => strategy as unknown as Internals;
const now = () => Math.floor(Date.now() / 1000);
const bytes = (string: string) => new TextEncoder().encode(string);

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

  beforeEach(async () => {
    OmniAuth.config().testMode = true;
    await GoogleOauth2.resetJwksCacheBang();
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

  describe("build_access_token", () => {
    const stubbedToken = {};
    let client: Mock;

    const nonRewindableInput = (content: string) => {
      const io = new StringIO(bytes(content));
      return { read: vi.fn(() => io.read()) };
    };
    const stubAuthCode = () => {
      const getToken = vi.fn(async () => stubbedToken);
      client = vi
        .spyOn(internals(subject), "client")
        .mockReturnValue({ authCode: () => ({ getToken }) });
      return getToken;
    };

    it("should use a hybrid authorization request_uri if this is an AJAX request with a code parameter", async () => {
      stubRequest({ isXhr: () => true, params: { code: "valid_code" } });
      const getToken = stubAuthCode();

      await subject.buildAccessToken();

      expect(client).toHaveBeenCalledTimes(1);
      expect(getToken).toHaveBeenCalledWith("valid_code", { redirect_uri: "postmessage" }, {});
    });

    it("should use a hybrid authorization request_uri if this is an AJAX request (mobile) with a code parameter", async () => {
      stubRequest({ isXhr: () => true, params: { code: "valid_code", redirect_uri: "" } });
      const getToken = stubAuthCode();

      await subject.buildAccessToken();

      expect(client).toHaveBeenCalledTimes(1);
      expect(getToken).toHaveBeenCalledWith("valid_code", { redirect_uri: "" }, {});
    });

    it("should use the request_uri from params if this not an AJAX request (request from installed app) with a code parameter", async () => {
      stubRequest({ params: { code: "valid_code", redirect_uri: "redirect_uri" } });
      const getToken = stubAuthCode();

      await subject.buildAccessToken();

      expect(client).toHaveBeenCalledTimes(1);
      expect(getToken).toHaveBeenCalledWith("valid_code", { redirect_uri: "redirect_uri" }, {});
    });

    it("should read only access_token from params if this is not an AJAX request with a code parameter", async () => {
      const oauthClient = stubClient({ "GET /oauth2/v3/userinfo": () => json({ sub: "12345" }) });
      stubRequest({
        params: {
          access_token: "valid_access_token",
          id_token: "forged_id_token",
          refresh_token: "forged_refresh_token",
          expires_at: 123_456_789,
        },
      });
      const verifyToken = vi.spyOn(internals(subject), "verifyToken").mockResolvedValue(true);
      client = vi.spyOn(internals(subject), "client").mockReturnValue(oauthClient);
      vi.spyOn(Warning, "warn").mockReturnValue(null as never);

      const token = await subject.buildAccessToken();
      expect(verifyToken).toHaveBeenCalledWith("valid_access_token");
      expect(client).toHaveBeenCalledTimes(1);
      expect(token).toBeInstanceOf(AccessToken);
      expect(token.token).toEqual("valid_access_token");
      expect(token.client).toEqual(oauthClient);
      expect(token.params).toBeEmpty();
      expect(token.refreshToken).toBeNull();
      expect(token.expiresAt).toBeNull();
    });

    it("reads the code from a json request body", async () => {
      const payload = '{"code":"json_access_token","note":"café"}';
      stubRequest({ contentType: "application/json", body: nonRewindableInput(payload) });
      const getToken = stubAuthCode();

      await subject.buildAccessToken();

      expect(client).toHaveBeenCalledTimes(1);
      expect(getToken).toHaveBeenCalledWith(
        "json_access_token",
        { redirect_uri: "postmessage" },
        {},
      );
      expect(request.env["rack.input"]).toBeInstanceOf(StringIO);
      expect((request.env["rack.input"] as StringIO<Uint8Array>).read()).toEqual(bytes(payload));
    });

    it("reads the redirect uri from a json request body", async () => {
      const body = new StringIO('{"code":"json_access_token", "redirect_uri":"sample"}');
      stubRequest({ contentType: "application/json", body });
      const getToken = stubAuthCode();

      await subject.buildAccessToken();

      expect(client).toHaveBeenCalledTimes(1);
      expect(getToken).toHaveBeenCalledWith("json_access_token", { redirect_uri: "sample" }, {});
    });

    it("reads only the access token from a json request body", async () => {
      const body = new StringIO(
        JSON.stringify({
          access_token: "valid_access_token",
          id_token: "forged_id_token",
          refresh_token: "forged_refresh_token",
          expires_at: 123_456_789,
        }),
      );
      const oauthClient = stubClient({ "GET /oauth2/v3/userinfo": () => json({ sub: "12345" }) });
      stubRequest({ contentType: "application/json", body });
      client = vi.spyOn(internals(subject), "client").mockReturnValue(oauthClient);
      vi.spyOn(Warning, "warn").mockReturnValue(null as never);
      const verifyToken = vi.spyOn(internals(subject), "verifyToken").mockResolvedValue(true);

      const token = await subject.buildAccessToken();
      expect(verifyToken).toHaveBeenCalledWith("valid_access_token");
      expect(client).toHaveBeenCalledTimes(1);
      expect(token).toBeInstanceOf(AccessToken);
      expect(token.token).toEqual("valid_access_token");
      expect(token.client).toEqual(oauthClient);
      expect(token.params).toBeEmpty();
      expect(token.refreshToken).toBeNull();
      expect(token.expiresAt).toBeNull();
    });

    it("should handle a malformed json request body gracefully", async () => {
      const payload = "not valid json{{{";
      stubRequest({ contentType: "application/json", body: nonRewindableInput(payload) });

      await expect(async () => {
        await expect(subject.buildAccessToken()).rejects.toThrow(CallbackError);
      }).toOutput(/JSON parse error/, "stderr");

      expect((request.env["rack.input"] as StringIO<Uint8Array>).read()).toEqual(bytes(payload));
    });

    it("fails cleanly when the request carries no usable credential", async () => {
      stubRequest({ params: { id_token: "an-id-token-with-no-access-token" } });

      await expect(subject.buildAccessToken()).rejects.toThrow(
        expect.objectContaining({
          constructor: CallbackError,
          message: expect.stringMatching(/invalid-credentials.*No valid credentials/),
        }),
      );
    });

    for (const [label, payload] of [
      ["a JSON array", "[1,2,3]"],
      ["a JSON number", "42"],
      ["a JSON string", '"nope"'],
    ]) {
      it(`fails cleanly when the JSON body is ${label} rather than an object`, async () => {
        stubRequest({ contentType: "application/json", body: nonRewindableInput(payload) });

        await expect(subject.buildAccessToken()).rejects.toThrow(CallbackError);
      });
    }

    it("should use callback_url without query_string if this is not an AJAX request", async () => {
      stubRequest({
        params: { code: "valid_code" },
        contentType: "application/x-www-form-urlencoded",
      });
      const getToken = stubAuthCode();
      vi.spyOn(subject, "callbackUrl").mockReturnValue("redirect_uri_without_query_string");

      await subject.buildAccessToken();

      expect(client).toHaveBeenCalledTimes(1);
      expect(getToken).toHaveBeenCalledWith(
        "valid_code",
        { redirect_uri: "redirect_uri_without_query_string" },
        {},
      );
    });
  });

  describe("client-supplied id_token verification", () => {
    const key = OpenSSL.PKey.RSA.generate(2048);
    const jwksBody = JSON.stringify({
      keys: [JWK.new(key, { kid: "test-key", use: "sig", alg: "RS256" }).export()],
    });

    let jwksStatus: number;
    let jwksResponse: string;
    let claims: Params;
    let genuineIdToken: string;
    let client: InstanceType<typeof Client>;
    let warn: Mock;

    const googleClient = (certs: () => Reply) =>
      stubClient(
        {
          "GET /oauth2/v3/certs": certs,
          "GET /oauth2/v3/userinfo": () => json({ sub: "12345" }),
        },
        "appid",
        "secret",
        { site: "https://www.googleapis.com" },
      );

    beforeEach(() => {
      jwksStatus = 200;
      jwksResponse = jwksBody;
      claims = {
        iss: "https://accounts.google.com",
        aud: "appid",
        sub: "12345",
        email: "john@example.com",
        email_verified: true,
        exp: now() + 3600,
        nbf: now() - 60,
      };
      genuineIdToken = signed(claims);
      client = googleClient(() =>
        jwksStatus === 200 ? json(jwksResponse) : [jwksStatus, {}, "upstream error"],
      );
      warn = vi.spyOn(Warning, "warn").mockReturnValue(null as never);
    });

    const signed = (payload: Params) => JWT.encode(payload, key, "RS256", { kid: "test-key" });

    const buildToken = async (idToken: string): Promise<AccessToken> => {
      stubRequest({
        params: {
          access_token: "valid_access_token",
          id_token: idToken,
          refresh_token: "forged_refresh_token",
          expires_at: 123_456_789,
        },
      });
      vi.spyOn(internals(subject), "verifyToken").mockResolvedValue(true);
      vi.spyOn(internals(subject), "client").mockReturnValue(client);
      return await subject.buildAccessToken();
    };

    it("keeps an id_token that Google actually signed", async () => {
      expect((await buildToken(genuineIdToken)).aref("id_token")).toEqual(genuineIdToken);
    });

    it("exposes the verified claims as id_info", async () => {
      subject.accessToken = await buildToken(genuineIdToken);
      expect(((await subject.extra())["idInfo"] as Params)["email"]).toEqual("john@example.com");
    });

    it("decodes a caller-supplied id_token only once", async () => {
      const decode = vi.spyOn(JWT, "decode");

      subject.accessToken = await buildToken(genuineIdToken);
      await subject.extra();

      expect(decode).toHaveBeenCalledTimes(1);
    });

    it("does not revalidate a caller-supplied id_token during extra processing", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        const expiring = signed({ ...claims, exp: now() + 1 });
        subject.accessToken = await buildToken(expiring);

        vi.setSystemTime(Date.now() + 3_600_000);

        expect((await subject.extra())["idInfo"]).toInclude({ sub: "12345" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("keeps an id_token minted for an authorized client", async () => {
      subject.options.authorizedClientIds = ["mobile-client"];
      const authorized = signed({ ...claims, aud: "mobile-client" });

      subject.accessToken = await buildToken(authorized);

      expect(await subject.extra()).toInclude({
        idToken: authorized,
        idInfo: { ...claims, aud: "mobile-client" },
      });
    });

    it("keeps an authorized-client id_token when JWT output is skipped", async () => {
      subject.options.authorizedClientIds = ["mobile-client"];
      subject.options.skipJwt = true;
      const authorized = signed({ ...claims, aud: "mobile-client" });

      subject.accessToken = await buildToken(authorized);

      expect(await subject.extra()).toInclude({ idToken: authorized });
      expect(await subject.extra()).not.toHaveKey("idInfo");
    });

    it("discards an unsigned id_token", async () => {
      const forged = JWT.encode({ ...claims, email: "victim@example.com" }, null, "none", {
        kid: "test-key",
      });
      expect((await buildToken(forged)).aref("id_token")).toBeNull();
    });

    it("discards an id_token signed with a symmetric algorithm", async () => {
      const forged = JWT.encode(
        { ...claims, email: "victim@example.com" },
        "guessed-secret",
        "HS256",
        { kid: "test-key" },
      );
      expect((await buildToken(forged)).aref("id_token")).toBeNull();
    });

    it("discards an id_token signed with the public key as an HMAC secret", async () => {
      const forged = JWT.encode(
        { ...claims, email: "victim@example.com" },
        key.publicKey.toPem(),
        "HS256",
        { kid: "test-key" },
      );
      expect((await buildToken(forged)).aref("id_token")).toBeNull();
    });

    for (const claim of GoogleOauth2.REQUIRED_ID_TOKEN_CLAIMS) {
      it(`discards an id_token with no ${claim} claim`, async () => {
        const incomplete = signed(
          Object.fromEntries(Object.entries(claims).filter(([k]) => k !== claim)),
        );
        expect((await buildToken(incomplete)).aref("id_token")).toBeNull();
      });
    }

    it("discards an id_token that is not yet valid", async () => {
      const token = await buildToken(signed({ ...claims, nbf: now() + 3600 }));
      expect(token.aref("id_token")).toBeNull();
    });

    it("discards an id_token signed by an unknown key", async () => {
      const stranger = OpenSSL.PKey.RSA.generate(2048);
      const forged = JWT.encode(claims, stranger, "RS256", { kid: "test-key" });
      expect((await buildToken(forged)).aref("id_token")).toBeNull();
    });

    it("discards an id_token minted for another audience", async () => {
      const token = await buildToken(signed({ ...claims, aud: "someone-elses-app" }));
      expect(token.aref("id_token")).toBeNull();
    });

    it("discards an id_token from an untrusted issuer", async () => {
      const token = await buildToken(signed({ ...claims, iss: "https://evil.example.com" }));
      expect(token.aref("id_token")).toBeNull();
    });

    it("discards an expired id_token", async () => {
      const token = await buildToken(signed({ ...claims, exp: now() - 3600 }));
      expect(token.aref("id_token")).toBeNull();
    });

    it("keeps a hostile kid header to a single bounded log line", async () => {
      const hostile = JWT.encode(claims, key, "RS256", {
        kid: `evil\nFORGED LOG LINE\r\nAND ANOTHER${"x".repeat(500)}`,
      });
      await buildToken(hostile);

      const warnings = warn.mock.calls.map(([line]) => (line as string).replace(/\n$/, ""));
      expect(warnings.length).toEqual(1);
      expect(warnings[0]).not.toInclude("\n", "\r");
      expect(warnings[0].length).toBeLessThanOrEqual(GoogleOauth2.LOG_MESSAGE_LIMIT + 80);
    });

    it("refetches the key set when a token names a key it does not hold", async () => {
      let fetches = 0;
      client = googleClient(() => {
        fetches += 1;
        return json(jwksBody);
      });

      await buildToken(JWT.encode(claims, key, "RS256", { kid: "rotated-key" }));

      expect(fetches).toEqual(2);
    });

    it("still discards request-supplied refresh_token and expiry", async () => {
      const token = await buildToken(genuineIdToken);
      expect(token.refreshToken).toBeNull();
      expect(token.expiresAt).toBeNull();
    });

    const atHashOfAccessToken = "CD6l-YB7vlH5uyYrxoiQtg";
    const atHashOfOtherToken = "ThOh39PmYAiHJ-oJozGU7A";

    it("keeps an id_token whose at_hash matches the access token", async () => {
      const bound = signed({ ...claims, at_hash: atHashOfAccessToken });
      expect((await buildToken(bound)).aref("id_token")).toEqual(bound);
    });

    it("accepts a matching at_hash on its own, without consulting userinfo", async () => {
      const bound = signed({
        ...claims,
        sub: "a-different-subject",
        at_hash: atHashOfAccessToken,
      });
      const userinfoFor = vi.spyOn(internals(subject), "userinfoFor");

      expect((await buildToken(bound)).aref("id_token")).toEqual(bound);
      expect(userinfoFor).not.toHaveBeenCalled();
    });

    it("keeps an id_token for the same user whose at_hash is stale", async () => {
      const skewed = signed({ ...claims, at_hash: atHashOfOtherToken });
      expect((await buildToken(skewed)).aref("id_token")).toEqual(skewed);
    });

    it("discards an id_token for a different user than the access token", async () => {
      const impostor = signed({ ...claims, sub: "someone-else", at_hash: atHashOfOtherToken });
      expect((await buildToken(impostor)).aref("id_token")).toBeNull();
    });

    it("discards an id_token for a different user even with no at_hash to check", async () => {
      const impostor = signed({ ...claims, sub: "someone-else" });
      expect(JWT.decode(impostor, null, false)[0]).not.toHaveKey("at_hash");
      expect((await buildToken(impostor)).aref("id_token")).toBeNull();
    });

    it("keeps a genuine id_token that carries no at_hash", async () => {
      expect(claims).not.toHaveKey("at_hash");
      expect((await buildToken(genuineIdToken)).aref("id_token")).toEqual(genuineIdToken);
    });

    it("checks the subject even when skip_info is set", async () => {
      build({ skipInfo: true });
      const impostor = signed({ ...claims, sub: "someone-else" });
      expect((await buildToken(impostor)).aref("id_token")).toBeNull();
    });

    it("discards the id_token when userinfo cannot be reached", async () => {
      vi.spyOn(AccessToken.prototype, "get").mockRejectedValue(
        new TopLevelOAuth2.Error({ error: "server_error" }),
      );
      await expect(buildToken(genuineIdToken)).resolves.not.toThrow();
      expect((await buildToken(genuineIdToken)).aref("id_token")).toBeNull();
    });

    it("verifies id_tokens for subclassed strategies too", async () => {
      build({}, class extends GoogleOauth2 {});

      expect((await buildToken(genuineIdToken)).aref("id_token")).toEqual(genuineIdToken);
    });

    describe("when the key set cannot be fetched", () => {
      beforeEach(() => {
        jwksStatus = 500;
      });

      it("discards the id_token rather than raising", async () => {
        await expect(buildToken(genuineIdToken)).resolves.not.toThrow();
      });

      it("does not fall back to trusting an unverified id_token", async () => {
        expect((await buildToken(genuineIdToken)).aref("id_token")).toBeNull();
      });

      it("still returns a usable access token", async () => {
        expect((await buildToken(genuineIdToken)).token).toEqual("valid_access_token");
      });
    });

    for (const [label, malformed, reason] of [
      ["a JSON array", "[1,2,3]", /not an object/],
      ["a JSON scalar", "42", /not an object/],
      ["an object with no keys entry", '{"nope":true}', /no keys array/],
      ["an object whose keys entry is a string", '{"keys":"nope"}', /no keys array/],
      ["a body that is not JSON at all", "<html>502 Bad Gateway</html>", /JSON::ParserError/],
    ] as const) {
      describe(`when the key set response is ${label}`, () => {
        beforeEach(() => {
          jwksResponse = malformed;
        });

        it("discards the id_token and reports why", async () => {
          await expect(buildToken(genuineIdToken)).resolves.not.toThrow();
          expect((await buildToken(genuineIdToken)).aref("id_token")).toBeNull();
          expect(warn).toHaveBeenCalledWith(expect.stringMatching(reason), expect.anything());
        });
      });
    }
  });

  describe("JWKS retrieval", () => {
    it("refetches when a token names a key it does not hold", async () => {
      const fetch = vi.fn(() => "key_set");
      await GoogleOauth2.cachedJwks({}, fetch);
      await GoogleOauth2.cachedJwks({ force: true }, fetch);

      expect(fetch.mock.calls.length).toEqual(2);
    });

    it("throttles forced refetches so unknown kids cannot drive them", async () => {
      const fetch = vi.fn(() => "key_set");
      await GoogleOauth2.cachedJwks({}, fetch);
      for (let i = 0; i < 10; i++) await GoogleOauth2.cachedJwks({ force: true }, fetch);

      expect(fetch.mock.calls.length).toEqual(2);
    });

    describe("called on a subclass", () => {
      const subclass = class extends GoogleOauth2 {};

      it("shares the base class cache rather than keeping its own", async () => {
        const fetched = await subclass.cachedJwks({}, () => "shared_key_set");

        expect(fetched).toEqual("shared_key_set");
        expect(GoogleOauth2._jwks).toEqual("shared_key_set");
      });

      it("clears the base class cache on reset", async () => {
        await GoogleOauth2.cachedJwks({}, () => "shared_key_set");

        await expect(subclass.resetJwksCacheBang()).resolves.not.toThrow();
        expect(GoogleOauth2._jwks).toBeNull();
      });
    });

    it("clears every piece of cached state on reset", async () => {
      await GoogleOauth2.cachedJwks({}, () => "key_set");
      await GoogleOauth2.resetJwksCacheBang();

      for (const ivar of ["_jwks", "_jwksExpiresAt", "_jwksRetryAt", "_jwksForcedAt"] as const) {
        expect(GoogleOauth2[ivar]).toBeNull();
      }
    });

    it("backs off after a failed fetch even with nothing cached", async () => {
      let attempts = 0;
      for (let i = 0; i < 3; i++) {
        await expect(
          GoogleOauth2.cachedJwks({}, () => {
            attempts += 1;
            throw new GoogleOauth2.JwksUnavailable();
          }),
        ).rejects.toThrow(GoogleOauth2.JwksUnavailable);
      }

      expect(attempts).toEqual(1);
    });

    it("serves the stale key set and backs off when a refresh fails", async () => {
      await GoogleOauth2.cachedJwks({}, () => "cached_key_set");
      GoogleOauth2._jwksExpiresAt = now() - 1;

      let attempts = 0;
      const served = await GoogleOauth2.cachedJwks({}, () => {
        attempts += 1;
        throw new SocketError("key endpoint unreachable");
      });

      expect(served).toEqual("cached_key_set");
      expect(attempts).toEqual(1);
    });

    it("raises rather than returning nothing when the first fetch fails", async () => {
      await expect(
        GoogleOauth2.cachedJwks({}, () => {
          throw new SocketError("down at boot");
        }),
      ).rejects.toThrow(SocketError);
    });
  });

  describe("verify_token", () => {
    beforeEach(() => {
      stubConnection({
        "POST /oauth2/v3/tokeninfo access_token=valid_access_token": () =>
          json({
            aud: "000000000000.apps.googleusercontent.com",
            sub: "123456789",
            email_verified: "true",
            email: "example@example.com",
            access_type: "offline",
            scope: "profile email",
            expires_in: 436,
          }),
        "POST /oauth2/v3/tokeninfo access_token=invalid_access_token": () => [
          400,
          { "Content-Type": "application/json; charset=UTF-8" },
          JSON.stringify({ error_description: "Invalid Value" }),
        ],
        "POST /oauth2/v3/tokeninfo access_token=second_access_token": () =>
          json({
            aud: "another.apps.googleusercontent.com",
            scope: "https://www.googleapis.com/auth/drive",
          }),
      });
    });

    it("should verify token if access_token is valid and app_id equals", async () => {
      subject.options.clientId = "000000000000.apps.googleusercontent.com";
      expect(await internals(subject).verifyToken("valid_access_token")).toEqual(true);
    });

    it("should verify token if access_token is valid and app_id authorized", async () => {
      subject.options.authorizedClientIds = ["000000000000.apps.googleusercontent.com"];
      expect(await internals(subject).verifyToken("valid_access_token")).toEqual(true);
    });

    it("should not verify token if access_token is valid but app_id is false", async () => {
      expect(await internals(subject).verifyToken("valid_access_token")).toEqual(false);
    });

    it("should return false if access_token is nil", async () => {
      expect(await internals(subject).verifyToken(null)).toEqual(false);
    });

    it("should raise error if access_token is invalid", async () => {
      await expect(internals(subject).verifyToken("invalid_access_token")).rejects.toThrow(
        TopLevelOAuth2.Error,
      );
    });

    it("looks each access token up on its own rather than reusing the first", async () => {
      expect(hashAref(await internals(subject).tokenInfo("valid_access_token"), "scope")).toEqual(
        "profile email",
      );
      expect(hashAref(await internals(subject).tokenInfo("second_access_token"), "scope")).toEqual(
        "https://www.googleapis.com/auth/drive",
      );
    });

    it("caches each token so a repeated lookup does not re-query", async () => {
      expect(await internals(subject).tokenInfo("valid_access_token")).toBe(
        await internals(subject).tokenInfo("valid_access_token"),
      );
    });
  });

  describe("verify_hd", () => {
    let accessToken: AccessToken;

    beforeEach(() => {
      const client = stubClient({ "GET /oauth2/v3/userinfo": () => json({ hd: "example.com" }) });
      accessToken = AccessToken.fromHash(client, { access_token: "foo" });
    });

    describe("when domain is nil", () => {
      beforeEach(() => {
        const client = stubClient({ "GET /oauth2/v3/userinfo": () => json({}) });
        accessToken = AccessToken.fromHash(client, { access_token: "foo" });
      });

      it("should verify hd if options hd is set and correct", async () => {
        subject.options.hd = null;
        expect(await internals(subject).verifyHd(accessToken)).toEqual(true);
      });

      it("should verify hd if options hd is set as an array and is correct", async () => {
        subject.options.hd = ["example.com", "example.co", null];
        expect(await internals(subject).verifyHd(accessToken)).toEqual(true);
      });

      it("should raise an exception if nil is not included", async () => {
        subject.options.hd = ["example.com", "example.co"];
        await expect(internals(subject).verifyHd(accessToken)).rejects.toThrow(CallbackError);
      });
    });

    it("should verify hd if options hd is not set", async () => {
      expect(await internals(subject).verifyHd(accessToken)).toEqual(true);
    });

    it("should verify hd if options hd is set and correct", async () => {
      subject.options.hd = "example.com";
      expect(await internals(subject).verifyHd(accessToken)).toEqual(true);
    });

    it("should verify hd if options hd is set as an array and is correct", async () => {
      subject.options.hd = ["example.com", "example.co", null];
      expect(await internals(subject).verifyHd(accessToken)).toEqual(true);
    });

    it("should verify hd if options hd is set as an Proc and is correct", async () => {
      subject.options.hd = () => "example.com";
      expect(await internals(subject).verifyHd(accessToken)).toEqual(true);
    });

    it("should verify hd if options hd is set as an Proc returning an array and is correct", async () => {
      subject.options.hd = () => ["example.com", "example.co"];
      expect(await internals(subject).verifyHd(accessToken)).toEqual(true);
    });

    it("should raise error if options hd is set and wrong", async () => {
      subject.options.hd = "invalid.com";
      await expect(internals(subject).verifyHd(accessToken)).rejects.toThrow(
        GoogleOauth2.CallbackError,
      );
    });

    it("should raise error if options hd is set as an array and is not correct", async () => {
      subject.options.hd = ["invalid.com", "invalid.co"];
      await expect(internals(subject).verifyHd(accessToken)).rejects.toThrow(
        GoogleOauth2.CallbackError,
      );
    });

    it("should verify hd if options hd is set to wildcard *", async () => {
      subject.options.hd = "*";
      expect(await internals(subject).verifyHd(accessToken)).toEqual(true);
    });
  });
});
