import type {} from "@blazetrails/vitest-matchers";
import type { Session } from "@blazetrails/rack-test";
import { JWT } from "@blazetrails/jwt";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { extend } from "@blazetrails/ruby-compat/include";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  requests,
  stubRequest,
  useWebMock,
} from "../../../../omniauth-oauth2/test/support/webmock.js";
import { Auth0, JWTToken, Telemetry } from "../../../lib/omniauth-auth0.js";
import type { TelemetryHost } from "../../../lib/omniauth/auth0/telemetry.js";
import { makeApplication, useOpenRequestPhase } from "../../helper.js";
import { makeJwks, makeRs256Token, stubJwks } from "../../support/jwks.js";
import "../../support/matchers.js";

type Client = ReturnType<Auth0["client"]>;

let app: Session;

const clientId = "CLIENT_ID";
const clientSecret = "CLIENT_SECRET";
const domainUrl = "https://samples.auth0.com";
const accessToken = "access token";
const expiresIn = 2000;
const tokenType = "bearer";
const refreshToken = "refresh token";
const telemetryHost = {} as TelemetryHost;
extend(telemetryHost, Telemetry);
const telemetryValue = telemetryHost.telemetryEncoded();

const userId = "user identifier";
const state = SecureRandom.hex(8);
const name = "John";
const nickname = "J";
const picture = "some picture url";
const email = "mail@mail.com";
const emailVerified = true;

const oauthResponse = {
  access_token: accessToken,
  expires_in: expiresIn,
  token_type: tokenType,
};
const claims = {
  sub: userId,
  iss: `${domainUrl}/`,
  aud: clientId,
  name,
  nickname,
  picture,
  email,
  email_verified: emailVerified,
};
const basicUserInfo = { sub: userId, name };
const callbackAuth = () => JSON.parse(app.lastResponse().body);

function siteHasValidDomainUrl(site: () => string, url: string): void {
  it("expect(subject.site).to eq(url)", () => {
    expect(site()).toEqual(url);
  });
}

function clientOptionsWithValidConfiguration(subject: (domainUrl?: string) => Client): void {
  describe("domain with https", () => {
    siteHasValidDomainUrl(
      () => subject("https://samples.auth0.com").site!,
      "https://samples.auth0.com",
    );
  });

  describe("domain with http", () => {
    siteHasValidDomainUrl(() => subject("http://mydomain.com").site!, "http://mydomain.com");
  });

  describe("domain with host only", () => {
    siteHasValidDomainUrl(() => subject("samples.auth0.com").site!, "https://samples.auth0.com");
  });

  it("should have correct authorize path", () => {
    expect(subject().options.authorizeUrl).toEqual("/authorize");
  });

  it("should have the correct userinfo path", () => {
    expect((subject().options as unknown as Record<string, unknown>).userinfoUrl).toEqual(
      "/userinfo",
    );
  });

  it("should have the correct token path", () => {
    expect(subject().options.tokenUrl).toEqual("/oauth/token");
  });
}

function oauthRedirectsWithVariousParameters(): void {
  it("redirects to hosted login page", async () => {
    await app.get("auth/auth0");
    expect(app.lastResponse().status).toEqual(302);
    const redirectUrl = app.lastResponse().getHeader("Location");
    expect(redirectUrl).toStartWith("https://samples.auth0.com/authorize");
    expect(redirectUrl).toHaveQuery("response_type", "code");
    expect(redirectUrl).toHaveQuery("state");
    expect(redirectUrl).toHaveQuery("client_id");
    expect(redirectUrl).toHaveQuery("redirect_uri");
    expect(redirectUrl).not.toHaveQuery("auth0Client");
    expect(redirectUrl).not.toHaveQuery("connection");
    expect(redirectUrl).not.toHaveQuery("connection_scope");
    expect(redirectUrl).not.toHaveQuery("prompt");
    expect(redirectUrl).not.toHaveQuery("screen_hint");
    expect(redirectUrl).not.toHaveQuery("login_hint");
    expect(redirectUrl).not.toHaveQuery("organization");
    expect(redirectUrl).not.toHaveQuery("invitation");
  });

  it("redirects to hosted login page", async () => {
    await app.get("auth/auth0?connection=abcd");
    expect(app.lastResponse().status).toEqual(302);
    const redirectUrl = app.lastResponse().getHeader("Location");
    expect(redirectUrl).toStartWith("https://samples.auth0.com/authorize");
    expect(redirectUrl).toHaveQuery("response_type", "code");
    expect(redirectUrl).toHaveQuery("state");
    expect(redirectUrl).toHaveQuery("client_id");
    expect(redirectUrl).toHaveQuery("redirect_uri");
    expect(redirectUrl).toHaveQuery("connection", "abcd");
    expect(redirectUrl).not.toHaveQuery("auth0Client");
    expect(redirectUrl).not.toHaveQuery("connection_scope");
    expect(redirectUrl).not.toHaveQuery("prompt");
    expect(redirectUrl).not.toHaveQuery("screen_hint");
    expect(redirectUrl).not.toHaveQuery("login_hint");
    expect(redirectUrl).not.toHaveQuery("organization");
    expect(redirectUrl).not.toHaveQuery("invitation");
  });

  it("redirects to the hosted login page with connection_scope", async () => {
    await app.get("auth/auth0?connection_scope=identity_provider_scope");
    expect(app.lastResponse().status).toEqual(302);
    const redirectUrl = app.lastResponse().getHeader("Location");
    expect(redirectUrl).toStartWith("https://samples.auth0.com/authorize");
    expect(redirectUrl).toHaveQuery("connection_scope", "identity_provider_scope");
  });

  it("redirects to hosted login page with prompt=login", async () => {
    await app.get("auth/auth0?prompt=login");
    expect(app.lastResponse().status).toEqual(302);
    const redirectUrl = app.lastResponse().getHeader("Location");
    expect(redirectUrl).toStartWith("https://samples.auth0.com/authorize");
    expect(redirectUrl).toHaveQuery("response_type", "code");
    expect(redirectUrl).toHaveQuery("state");
    expect(redirectUrl).toHaveQuery("client_id");
    expect(redirectUrl).toHaveQuery("redirect_uri");
    expect(redirectUrl).toHaveQuery("prompt", "login");
    expect(redirectUrl).not.toHaveQuery("auth0Client");
    expect(redirectUrl).not.toHaveQuery("connection");
    expect(redirectUrl).not.toHaveQuery("login_hint");
    expect(redirectUrl).not.toHaveQuery("organization");
    expect(redirectUrl).not.toHaveQuery("invitation");
  });

  it("redirects to hosted login page with screen_hint=signup", async () => {
    await app.get("auth/auth0?screen_hint=signup");
    expect(app.lastResponse().status).toEqual(302);
    const redirectUrl = app.lastResponse().getHeader("Location");
    expect(redirectUrl).toStartWith("https://samples.auth0.com/authorize");
    expect(redirectUrl).toHaveQuery("response_type", "code");
    expect(redirectUrl).toHaveQuery("state");
    expect(redirectUrl).toHaveQuery("client_id");
    expect(redirectUrl).toHaveQuery("redirect_uri");
    expect(redirectUrl).toHaveQuery("screen_hint", "signup");
    expect(redirectUrl).not.toHaveQuery("auth0Client");
    expect(redirectUrl).not.toHaveQuery("connection");
    expect(redirectUrl).not.toHaveQuery("login_hint");
    expect(redirectUrl).not.toHaveQuery("organization");
    expect(redirectUrl).not.toHaveQuery("invitation");
  });

  it("redirects to hosted login page with organization=TestOrg and invitation=TestInvite", async () => {
    await app.get("auth/auth0?organization=TestOrg&invitation=TestInvite");
    expect(app.lastResponse().status).toEqual(302);
    const redirectUrl = app.lastResponse().getHeader("Location");
    expect(redirectUrl).toStartWith("https://samples.auth0.com/authorize");
    expect(redirectUrl).toHaveQuery("response_type", "code");
    expect(redirectUrl).toHaveQuery("state");
    expect(redirectUrl).toHaveQuery("client_id");
    expect(redirectUrl).toHaveQuery("redirect_uri");
    expect(redirectUrl).toHaveQuery("organization", "TestOrg");
    expect(redirectUrl).toHaveQuery("invitation", "TestInvite");
    expect(redirectUrl).not.toHaveQuery("auth0Client");
    expect(redirectUrl).not.toHaveQuery("connection");
    expect(redirectUrl).not.toHaveQuery("connection_scope");
    expect(redirectUrl).not.toHaveQuery("prompt");
    expect(redirectUrl).not.toHaveQuery("screen_hint");
    expect(redirectUrl).not.toHaveQuery("login_hint");
  });

  it("redirects to hosted login page with login_hint=example@mail.com", async () => {
    await app.get("auth/auth0?login_hint=example@mail.com");
    expect(app.lastResponse().status).toEqual(302);
    const redirectUrl = app.lastResponse().getHeader("Location");
    expect(redirectUrl).toStartWith("https://samples.auth0.com/authorize");
    expect(redirectUrl).toHaveQuery("response_type", "code");
    expect(redirectUrl).toHaveQuery("state");
    expect(redirectUrl).toHaveQuery("client_id");
    expect(redirectUrl).toHaveQuery("redirect_uri");
    expect(redirectUrl).toHaveQuery("login_hint", "example@mail.com");
    expect(redirectUrl).not.toHaveQuery("auth0Client");
    expect(redirectUrl).not.toHaveQuery("connection");
    expect(redirectUrl).not.toHaveQuery("connection_scope");
    expect(redirectUrl).not.toHaveQuery("prompt");
    expect(redirectUrl).not.toHaveQuery("screen_hint");
    expect(redirectUrl).not.toHaveQuery("organization");
    expect(redirectUrl).not.toHaveQuery("invitation");
  });

  it("stores session['authorize_params'] as a plain Ruby Hash", async () => {
    await app.get("/auth/auth0");
    const session = app.lastRequest().env["rack.session"] as {
      get(key: string): Promise<object>;
    };
    expect((await session.get("authorize_params")).constructor).toEqual(Hash);
  });
}

function basicOauthCallbackAssertions(): void {
  it("to succeed", () => {
    expect(app.lastResponse().status).toEqual(200);
  });

  it("has credentials", () => {
    expect(callbackAuth().credentials.token).toEqual(accessToken);
    expect(callbackAuth().credentials.expires).toBe(true);
    expect(callbackAuth().credentials.expiresAt).not.toBeUndefined();
  });

  it("has basic values", () => {
    expect(callbackAuth().provider).toEqual("auth0");
    expect(callbackAuth().uid).toEqual(userId);
    expect(callbackAuth().info.name).toEqual(name);
  });

  it("should use the user info endpoint", () => {
    expect(callbackAuth().extra.rawInfo).toEqual(basicUserInfo);
  });
}

function basicOauthRefreshTokenCallbackAssertions(): void {
  it("to succeed", () => {
    expect(app.lastResponse().status).toEqual(200);
  });

  it("has credentials", () => {
    expect(callbackAuth().credentials.token).toEqual(accessToken);
    expect(callbackAuth().credentials.refreshToken).toEqual(refreshToken);
    expect(callbackAuth().credentials.expires).toBe(true);
    expect(callbackAuth().credentials.expiresAt).not.toBeUndefined();
  });
}

function oidcCallbackAssertions(idToken: string): void {
  it("to succeed", () => {
    expect(app.lastResponse().status).toEqual(200);
  });

  it("has credentials", () => {
    expect(callbackAuth().credentials.token).toEqual(accessToken);
    expect(callbackAuth().credentials.expires).toBe(true);
    expect(callbackAuth().credentials.expiresAt).not.toBeUndefined();
    expect(callbackAuth().credentials.idToken).toEqual(idToken);
  });

  it("has basic values", () => {
    expect(callbackAuth().provider).toEqual("auth0");
    expect(callbackAuth().uid).toEqual(userId);
  });

  it("has info", () => {
    expect(callbackAuth().info.name).toEqual(name);
    expect(callbackAuth().info.nickname).toEqual(nickname);
    expect(callbackAuth().info.image).toEqual(picture);
    expect(callbackAuth().info.email).toEqual(email);
  });

  it("has extra", () => {
    expect(callbackAuth().extra.rawInfo.email_verified).toBe(true);
  });
}

describe("OmniAuth::Strategies::Auth0", () => {
  const clientAssertionSigningAlgorithm = "RS256";
  const clientAssertionSigningKey = OpenSSL.PKey.RSA.generate(2048);
  const application = async () => [200, {}, ["Hello."]];

  const auth0 = (domain = domainUrl) => new Auth0(application, clientId, clientSecret, domain);
  const auth0ClientAssertionSigningKey = (domain = domainUrl) =>
    new Auth0(application, clientId, null, domain, {
      clientAssertionSigningKey,
      clientAssertionSigningAlgorithm,
    });

  useOpenRequestPhase();

  beforeEach(() => {
    app = makeApplication();
  });

  describe("client_options", () => {
    describe("when using client_secret authentication", () => {
      clientOptionsWithValidConfiguration((domain) => auth0(domain).client());
    });

    describe("when using client assertion signing key authentication", () => {
      const subject = (domain?: string) => auth0ClientAssertionSigningKey(domain).client();

      clientOptionsWithValidConfiguration(subject);

      it("should have the correct auth_scheme", () => {
        expect(subject().options.authScheme).toEqual("requestBody");
      });
    });
  });

  describe("options", () => {
    describe("when using client_secret authentication", () => {
      const subject = auth0().options;

      it("should have the correct client_id", () => {
        expect(subject.clientId).toEqual(clientId);
      });

      it("should have the correct client secret", () => {
        expect(subject.clientSecret).toEqual(clientSecret);
      });

      it("should have correct domain", () => {
        expect(subject.domain).toEqual(domainUrl);
      });
    });

    describe("when using client assertion signing key authentication", () => {
      const subject = auth0ClientAssertionSigningKey().options;

      it("should have the correct client_id", () => {
        expect(subject.clientId).toEqual(clientId);
      });

      it("should have the correct client secret", () => {
        expect(subject.clientSecret).toEqual(null);
      });

      it("should have correct domain", () => {
        expect(subject.domain).toEqual(domainUrl);
      });

      it("should have the correct client_assertion_signing_key", () => {
        expect(subject.clientAssertionSigningKey).toEqual(clientAssertionSigningKey);
      });
    });
  });

  describe("oauth", () => {
    describe("when using client_secret authentication", () => {
      oauthRedirectsWithVariousParameters();
    });

    describe("when using client assertion signing key authentication", () => {
      beforeEach(() => {
        app = makeApplication({
          clientSecret: null,
          clientAssertionSigningKey,
          clientAssertionSigningAlgorithm,
        });
      });

      oauthRedirectsWithVariousParameters();
    });

    describe("callback", () => {
      const json = (body: object) => ({
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const stubUserinfo = (body: object) =>
        stubRequest("GET", "https://samples.auth0.com/userinfo", json(body));

      const triggerCallback = async () => {
        await app.get(
          "/auth/auth0/callback",
          { state },
          { "rack.session": { "omniauth.state": state, authorize_params: { [state]: {} } } },
        );
        expect(requests("/oauth/token")).toHaveLength(1);
        expect(requests("/oauth/token")[0].headers["auth0-client"]).toBe(telemetryValue);
      };

      useWebMock();

      describe("when using client_secret authentication", () => {
        const idToken = JWT.encode(claims, clientSecret, "HS256");

        const stubAuth = (body: object) =>
          stubRequest("POST", "https://samples.auth0.com/oauth/token", json(body));

        describe("basic oauth", () => {
          beforeEach(async () => {
            stubAuth(oauthResponse);
            stubUserinfo(basicUserInfo);
            await triggerCallback();
          });

          basicOauthCallbackAssertions();
        });

        describe("basic oauth w/refresh token", () => {
          beforeEach(async () => {
            stubAuth({ ...oauthResponse, refresh_token: refreshToken });
            stubUserinfo(basicUserInfo);
            await triggerCallback();
          });

          basicOauthRefreshTokenCallbackAssertions();
        });

        describe("oidc", () => {
          beforeEach(async () => {
            stubAuth({ id_token: idToken, ...oauthResponse });
            await triggerCallback();
          });

          oidcCallbackAssertions(idToken);
        });
      });

      describe("when using client assertion signing key authentication", () => {
        const jwtToken = JWT.encode({ sub: clientId }, clientAssertionSigningKey, "RS256");
        const rsaPrivateKey = OpenSSL.PKey.RSA.generate(2048);
        const validJwks = makeJwks(rsaPrivateKey);
        const idToken = makeRs256Token(claims, rsaPrivateKey);

        const stubAuth = (body: object, { stubbedJwtToken = true } = {}) =>
          stubRequest("POST", `${domainUrl}/oauth/token`, json(body), {
            grant_type: Auth0.AUTHORIZATION_CODE_GRANT_TYPE,
            client_id: clientId,
            client_assertion_type: Auth0.CLIENT_ASSERTION_TYPE,
            ...(stubbedJwtToken ? { client_assertion: jwtToken } : {}),
          });

        const stubExpectedJwks = () =>
          stubJwks({ "https://samples.auth0.com/.well-known/jwks.json": validJwks });

        const stubJwtToken = () =>
          vi.spyOn(JWTToken.prototype, "jwtToken").mockReturnValue(jwtToken);

        afterEach(() => {
          const [request] = requests("/oauth/token");
          const token = new URLSearchParams(request.body).get("client_assertion");
          expect(() => JWT.decode(token, null, false)).not.toThrow();
        });

        describe("basic oauth", () => {
          beforeEach(async () => {
            app = makeApplication({ clientSecret: null, clientAssertionSigningKey });
            stubJwtToken();
            stubAuth(oauthResponse);
            stubUserinfo(basicUserInfo);
            await triggerCallback();
          });

          basicOauthCallbackAssertions();
        });

        describe("basic oath without stubbing jwt token", () => {
          beforeEach(async () => {
            app = makeApplication({ clientSecret: null, clientAssertionSigningKey });
            stubAuth(oauthResponse, { stubbedJwtToken: false });
            stubUserinfo(basicUserInfo);
            await triggerCallback();
          });

          basicOauthCallbackAssertions();
        });

        describe("basic oauth w/refresh token", () => {
          beforeEach(async () => {
            app = makeApplication({
              clientSecret: null,
              clientAssertionSigningKey,
              clientAssertionSigningAlgorithm,
            });
            stubJwtToken();
            stubAuth({ ...oauthResponse, refresh_token: refreshToken });
            stubUserinfo(basicUserInfo);
            await triggerCallback();
          });

          basicOauthRefreshTokenCallbackAssertions();
        });

        describe("oidc", () => {
          beforeEach(async () => {
            app = makeApplication({
              clientSecret: null,
              clientAssertionSigningKey,
              clientAssertionSigningAlgorithm,
            });
            stubJwtToken();
            stubAuth({ id_token: idToken, ...oauthResponse });
            stubExpectedJwks();
            await triggerCallback();
          });

          oidcCallbackAssertions(idToken);
        });
      });
    });
  });

  describe("error_handling", () => {
    it("fails when missing client_id and client_assertion_signing_key", async () => {
      app = makeApplication({ clientId: null });
      await app.get("auth/auth0");
      expect(app.lastResponse().status).toEqual(302);
      const redirectUrl = app.lastResponse().getHeader("Location");
      expect(redirectUrl).toFailAuthWith("missing-client-id");
    });

    it("fails when missing client_secret and client_assertion_signing_key", async () => {
      app = makeApplication({ clientSecret: null });
      await app.get("auth/auth0");
      expect(app.lastResponse().status).toEqual(302);
      const redirectUrl = app.lastResponse().getHeader("Location");
      expect(redirectUrl).toFailAuthWith("missing-client-secret");
    });

    it("fails when missing domain", async () => {
      app = makeApplication({ domain: null });
      await app.get("auth/auth0");
      expect(app.lastResponse().status).toEqual(302);
      const redirectUrl = app.lastResponse().getHeader("Location");
      expect(redirectUrl).toFailAuthWith("missing-domain");
    });

    it("fails when missing client_assertion_signing_key", async () => {
      app = makeApplication({ clientSecret: null, clientAssertionSigningKey: null });
      await app.get("auth/auth0");
      expect(app.lastResponse().status).toEqual(302);
      const redirectUrl = app.lastResponse().getHeader("Location");
      expect(redirectUrl).toFailAuthWith("missing-client-assertion-signing-key");
    });
  });
});
