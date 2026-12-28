import { readFileSync } from "node:fs";
import { OmniAuth } from "@blazetrails/omniauth";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { SocketError } from "@blazetrails/ruby-compat/socket";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { stubRequest, useWebMock } from "../../../../../omniauth-oauth2/test/support/webmock.js";
import {
  CallbackError,
  MissingCodeError,
  MissingIdTokenError,
} from "../../../../lib/omniauth-openid-connect.js";
import { JWK, KidNotFound, Set as JWKSet } from "../../../../lib/json-jwt/jwk.js";
import { Config } from "../../../../lib/openid-connect/config.js";
import { IdToken, InvalidNonce } from "../../../../lib/openid-connect/id-token.js";
import { Provider } from "../../../../lib/openid-connect/provider.js";
import { ClientError } from "../../../../lib/rack-oauth2/client.js";
import { StrategyTestCase, rsaKey, sign, unsigned } from "../../../strategy-test-case.js";
import "../../../test-helper.js";

type Params = Record<string, unknown>;

describe("OpenIDConnectTest", () => {
  useWebMock();

  let t: StrategyTestCase;

  beforeEach(() => {
    OmniAuth.config().testMode = true;
    t = new StrategyTestCase();
  });

  afterEach(() => {
    OmniAuth.config().testMode = false;
    vi.restoreAllMocks();
  });

  const expectsRedirect = (): MockInstance =>
    vi.spyOn(t.strategy, "redirect").mockResolvedValue(null);
  const expectsFail = (): MockInstance => vi.spyOn(t.strategy, "failBang").mockResolvedValue(null);
  const params = (values: Params): void => {
    t.request["params"] = values;
  };
  const callWith = (session: Params, env: Params = {}): Promise<unknown> =>
    t.strategy.callBang({ "rack.session": session, ...env });
  const stubDiscovery = (attributes: Parameters<StrategyTestCase["stubConfig"]>[0] = {}) => {
    vi.spyOn(Provider, "discoverBang").mockResolvedValue({ issuer: "https://example.com/" });
    return vi.spyOn(Config, "discoverBang").mockImplementation(async (identifier) => {
      if (identifier !== "https://example.com/") throw new Error(`unexpected ${identifier}`);
      return t.stubConfig(attributes);
    });
  };
  const expectsDecodeIdToken = (accessToken: { idToken: unknown }, idToken: IdToken) =>
    vi.spyOn(t.privates, "decodeIdToken").mockImplementation(async (token) => {
      if (token !== accessToken.idToken) throw new Error("unexpected ID token");
      return idToken;
    });
  const authorizeUri = () => t.strategy.authorizeUri();
  const publicKey = async () => (await t.strategy.publicKey()) as object;

  it("client options defaults", () => {
    expect(t.clientOptions.scheme).toBe("https");
    expect(t.clientOptions.port).toBe(443);
    expect(t.clientOptions.authorizationEndpoint).toBe("/authorize");
    expect(t.clientOptions.tokenEndpoint).toBe("/token");
  });

  it("request phase", async () => {
    const expectedRedirect =
      /^https:\/\/example\.com\/authorize\?client_id=1234&nonce=\w{32}&response_type=code&scope=openid&state=\w{32}$/;
    t.options.issuer = "example.com";
    t.clientOptions.host = "example.com";
    const redirect = expectsRedirect();
    await t.strategy.requestPhase();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(expectedRedirect));
  });

  it("logout phase with discovery", async () => {
    const expectedRedirect = /^https:\/\/example\.com\/logout$/;
    t.clientOptions.host = "example.com";
    t.options.discovery = true;

    stubDiscovery({ endSessionEndpoint: "https://example.com/logout" });

    t.request["pathInfo"] = "/auth/openid_connect/logout";
    t.request["path"] = "/auth/openid_connect/logout";

    const redirect = expectsRedirect();
    await t.strategy.otherPhase();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(expectedRedirect));
  });

  it("logout phase with discovery and post logout redirect uri", async () => {
    const expectedRedirect =
      "https://example.com/logout?post_logout_redirect_uri=https%3A%2F%2Fmysite.com";
    t.clientOptions.host = "example.com";
    t.options.discovery = true;
    t.options.postLogoutRedirectUri = "https://mysite.com";

    stubDiscovery({ endSessionEndpoint: "https://example.com/logout" });

    t.request["pathInfo"] = "/auth/openid_connect/logout";
    t.request["path"] = "/auth/openid_connect/logout";

    const redirect = expectsRedirect();
    await t.strategy.otherPhase();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(expectedRedirect);
  });

  it("logout phase with logout path", async () => {
    t.options.issuer = "example.com";
    t.clientOptions.host = "example.com";
    t.options.logoutPath = "/sign_out";

    t.request["path"] = "/auth/openid_connect/sign_out";

    const callApp = vi.spyOn(t.strategy, "callAppBang").mockResolvedValue(null);
    await t.strategy.otherPhase();
    expect(callApp).toHaveBeenCalledOnce();
  });

  it("logout phase", async () => {
    t.options.issuer = "example.com";
    t.clientOptions.host = "example.com";

    t.request["path"] = "/auth/openid_connect/logout";

    const callApp = vi.spyOn(t.strategy, "callAppBang").mockResolvedValue(null);
    await t.strategy.otherPhase();
    expect(callApp).toHaveBeenCalledOnce();
  });

  it("request phase with params", async () => {
    const expectedRedirect =
      /^https:\/\/example\.com\/authorize\?claims_locales=es&client_id=1234&login_hint=john.doe%40example.com&nonce=\w{32}&response_type=code&scope=openid&state=\w{32}&ui_locales=en$/;
    t.options.issuer = "example.com";
    t.clientOptions.host = "example.com";
    params({ login_hint: "john.doe@example.com", ui_locales: "en", claims_locales: "es" });

    const redirect = expectsRedirect();
    await t.strategy.requestPhase();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(expectedRedirect));
  });

  it("request phase with discovery", async () => {
    const expectedRedirect =
      /^https:\/\/example\.com\/authorization\?client_id=1234&nonce=\w{32}&response_type=code&scope=openid&state=\w{32}$/;
    t.clientOptions.host = "example.com";
    t.options.discovery = true;

    stubDiscovery();

    const redirect = expectsRedirect();
    await t.strategy.requestPhase();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(expectedRedirect));

    expect(t.options.issuer).toBe("https://example.com/");
    expect(t.clientOptions.authorizationEndpoint).toBe("https://example.com/authorization");
    expect(t.clientOptions.tokenEndpoint).toBe("https://example.com/token");
    expect(t.clientOptions.userinfoEndpoint).toBe("https://example.com/userinfo");
    expect(t.clientOptions.jwksUri).toBe("https://example.com/jwks");
    expect(t.clientOptions.endSessionEndpoint).toBeNull();
  });

  it("request phase with response mode", async () => {
    const expectedRedirect =
      /^https:\/\/example\.com\/authorize\?client_id=1234&nonce=\w{32}&response_mode=form_post&response_type=id_token&scope=openid&state=\w{32}$/;
    t.options.issuer = "example.com";
    t.options.responseMode = "form_post";
    t.options.responseType = "id_token";
    t.clientOptions.host = "example.com";

    const redirect = expectsRedirect();
    await t.strategy.requestPhase();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(expectedRedirect));
  });

  it("request phase with response mode symbol", async () => {
    const expectedRedirect =
      /^https:\/\/example\.com\/authorize\?client_id=1234&nonce=\w{32}&response_mode=form_post&response_type=id_token&scope=openid&state=\w{32}$/;
    t.options.issuer = "example.com";
    t.options.responseMode = "form_post";
    t.options.responseType = "id_token";
    t.clientOptions.host = "example.com";

    const redirect = expectsRedirect();
    await t.strategy.requestPhase();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(expectedRedirect));
  });

  it("option acr values", async () => {
    t.clientOptions.host = "foobar.com";

    expect(await authorizeUri(), "URI must not contain acr_values").not.toMatch(/acr_values=/);

    t.options.acrValues = "urn:some:acr:values:value";
    expect(await authorizeUri(), "URI must contain acr_values").toMatch(/acr_values=/);
  });

  it("option custom attributes", async () => {
    t.clientOptions.host = "foobar.com";
    t.options.extraAuthorizeParams = { resource: "xyz" };

    expect(
      /resource=xyz/.test(await authorizeUri()),
      "URI must contain custom params",
    ).toBeTruthy();
  });

  it("request phase with allowed params", async () => {
    t.options.issuer = "example.com";
    t.options.allowAuthorizeParams = ["name", "logo", "resource"];
    t.options.extraAuthorizeParams = { resource: "xyz" };
    t.clientOptions.host = "example.com";
    params({
      name: "example",
      logo: "example_logo",
      resource: "abc",
      not_allowed: "filter_me",
    });

    expect(
      /resource=xyz/.test(await authorizeUri()),
      "URI must contain fixed param resource",
    ).toBeTruthy();
    expect(
      /name=example/.test(await authorizeUri()),
      "URI must contain dynamic param name",
    ).toBeTruthy();
    expect(
      /logo=example_logo/.test(await authorizeUri()),
      "URI must contain dynamic param logo",
    ).toBeTruthy();
    expect(
      /not_allowed=filter_me/.test(await authorizeUri()),
      "URI must filter not allowed param",
    ).toBeFalsy();
  });

  it("uid", async () => {
    expect(await t.strategy.uid()).toBe(t.userInfo.sub);

    t.options.uidField = "preferred_username";
    expect(await t.strategy.uid()).toBe(t.userInfo.preferredUsername);

    t.options.uidField = "something";
    expect(await t.strategy.uid()).toBe(t.userInfo.sub);
  });

  const testCallbackPhase = async () => {
    const code = SecureRandom.hex(16);
    const state = SecureRandom.hex(16);
    params({ code, state });
    t.request["path"] = "";

    t.options.issuer = "example.com";
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);
    t.options.responseType = "code";

    t.unstubUserInfo();
    const accessToken = t.stubAccessToken();

    const idToken = t.stubIdToken({
      issuer: "example.com",
      clientId: t.identifier,
      nonce: t.nonce,
    });

    const decodeIdToken = expectsDecodeIdToken(accessToken, idToken);
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
    expect(t.client.accessTokenBang).toHaveBeenCalled();
    expect(accessToken.userinfoBang).toHaveBeenCalledOnce();
    expect(idToken.verifyBang).toHaveBeenCalledOnce();
    expect(decodeIdToken).toHaveBeenCalledTimes(2);
  };

  it("callback phase", async () => {
    await testCallbackPhase();
  });

  it("callback phase with id token", async () => {
    const state = SecureRandom.hex(16);
    params({ id_token: t.jwt, state });
    t.request["path"] = "";

    t.options.issuer = "example.com";
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);
    t.options.responseType = "id_token";

    t.unstubUserInfo();

    const idToken = t.stubIdToken({
      issuer: "example.com",
      clientId: t.identifier,
      nonce: t.nonce,
    });
    vi.spyOn(IdToken, "decode").mockReturnValue(idToken);

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
    expect(idToken.verifyBang).toHaveBeenCalledOnce();
  });

  it("callback phase with audience", async () => {
    const state = SecureRandom.hex(16);
    t.options.responseType = "id_token";
    t.options.issuer = "example.com";
    t.clientOptions.audience = "my_audience";

    const idToken = t.stubIdToken(
      {
        issuer: "example.com",
        clientId: t.identifier,
        audience: "my_audience",
        nonce: t.nonce,
      },
      t.payload,
    );

    params({ state, nounce: t.nonce, id_token: idToken });
    t.request["path"] = "";

    vi.spyOn(t.privates, "decodeIdToken").mockResolvedValue(idToken);
    vi.spyOn(t.privates, "storedState").mockResolvedValue(state);

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
    expect(idToken.verifyBang).toHaveBeenCalledOnce();
  });

  it("callback phase with id token and param provided nonce", async () => {
    const code = SecureRandom.hex(16);
    const state = SecureRandom.hex(16);
    const nonce = SecureRandom.hex(16);
    params({ code, state, nonce });
    t.request["path"] = "";

    t.options.issuer = "example.com";
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);
    t.options.responseType = "code";

    t.unstubUserInfo();
    const accessToken = t.stubAccessToken();

    const idToken = t.stubIdToken({ issuer: "example.com", clientId: t.identifier, nonce });

    const decodeIdToken = expectsDecodeIdToken(accessToken, idToken);
    await callWith({ "omniauth.state": state });
    await t.strategy.callbackPhase();
    expect(t.client.accessTokenBang).toHaveBeenCalled();
    expect(accessToken.userinfoBang).toHaveBeenCalledOnce();
    expect(idToken.verifyBang).toHaveBeenCalledOnce();
    expect(decodeIdToken).toHaveBeenCalledTimes(2);
  });

  it("callback phase with id token rejects param nonce when session has nonce", async () => {
    const state = SecureRandom.hex(16);
    params({ id_token: t.jwt, state, nonce: t.nonce });
    t.request["path"] = "";

    t.options.issuer = t.issuer;
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);
    t.options.responseType = "id_token";

    await callWith({ "omniauth.state": state, "omniauth.nonce": SecureRandom.hex(16) });

    await expect(t.strategy.callbackPhase()).rejects.toThrow(InvalidNonce);
  });

  it("callback phase with code rejects param nonce when session has nonce", async () => {
    const state = SecureRandom.hex(16);
    params({ code: SecureRandom.hex(16), state, nonce: t.nonce });
    t.request["path"] = "";

    t.options.issuer = t.issuer;
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);
    t.options.responseType = "code";
    vi.spyOn(t.privates, "discoverBang").mockResolvedValue();

    t.stubAccessToken();

    await callWith({ "omniauth.state": state, "omniauth.nonce": SecureRandom.hex(16) });

    await expect(t.strategy.callbackPhase()).rejects.toThrow(InvalidNonce);
  });

  it("callback phase with id token accepts param nonce without session", async () => {
    params({ id_token: t.jwt, nonce: t.nonce });
    t.request["path"] = "";

    t.options.issuer = t.issuer;
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);
    t.options.responseType = "id_token";
    t.options.sendState = false;

    await callWith({});
    await t.strategy.callbackPhase();

    expect((t.strategy.env["omniauth.auth"] as Params)["uid"]).toBe(t.payload["sub"]);
  });

  it("callback phase with id token no kid", async () => {
    const key = new JWK(t.privateKey);
    const otherKey = new JWK(rsaKey(1));
    const state = SecureRandom.hex(16);
    params({ id_token: t.jwt, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify({ keys: [otherKey, key] });
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
  });

  it("callback phase with id token with kid", async () => {
    const key = new JWK(t.privateKey);
    const otherKey = new JWK(rsaKey(1));
    const state = SecureRandom.hex(16);
    const jwtWithKid = sign(t.payload, t.privateKey, "RS256", { kid: key.kid });
    params({ id_token: jwtWithKid, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify({ keys: [otherKey, key] });
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
  });

  it("callback phase with id token with kid and no matching kid", async () => {
    const key = new JWK(t.privateKey);
    const otherKey = new JWK(rsaKey(1));
    const state = SecureRandom.hex(16);
    const jwtWithKid = sign(t.payload, t.privateKey, "RS256", { kid: key.kid });
    params({ id_token: jwtWithKid, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify({ keys: [otherKey, t.privateKey.toPem()] });
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    await expect(t.strategy.callbackPhase()).rejects.toThrow(KidNotFound);
  });

  it("callback phase with id token with hs256", async () => {
    const state = SecureRandom.hex(16);
    params({ id_token: t.jwtWithHs256, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.clientOptions.secret = t.hmacSecret;
    t.options.clientSigningAlg = "HS256";
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
  });

  it("callback phase with hs256 base64 jwt secret", async () => {
    const state = SecureRandom.hex(16);
    params({ id_token: t.jwtWithHs256, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.options.jwtSecretBase64 = Base64.encode64(t.hmacSecret);
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
  });

  it("callback phase with mismatched signing algorithm", async () => {
    const state = SecureRandom.hex(16);
    params({ id_token: t.jwtWithHs512, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.clientOptions.secret = t.hmacSecret;
    t.options.clientSigningAlg = "HS256";
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledExactlyOnceWith(
      "invalid-jwt-algorithm",
      expect.any(CallbackError),
    );
  });

  it("callback phase with unsigned id token", async () => {
    const unsignedToken = unsigned(t.payload);
    const state = SecureRandom.hex(16);
    params({ id_token: unsignedToken, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.clientOptions.secret = t.hmacSecret;
    t.clientOptions.jwksUri = null;
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledExactlyOnceWith(
      "invalid-jwt-algorithm",
      expect.any(CallbackError),
    );
  });

  it("callback phase with unsigned id token and public key", async () => {
    const unsignedToken = unsigned(t.payload);
    const state = SecureRandom.hex(16);
    params({ id_token: unsignedToken, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledExactlyOnceWith(
      "invalid-jwt-algorithm",
      expect.any(CallbackError),
    );
  });

  it("callback phase with id token and no public key", async () => {
    const token = sign(t.payload, t.privateKey, "RS256");
    const state = SecureRandom.hex(16);
    params({ id_token: token, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.clientOptions.jwksUri = null;
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledExactlyOnceWith("invalid-jwt-key", expect.any(CallbackError));
  });

  it("callback phase with id token no matching key", async () => {
    const otherKey = new JWK(rsaKey(1));
    const token = sign(t.payload, rsaKey(2), "RS256");
    const state = SecureRandom.hex(16);
    params({ id_token: token, state });
    t.request["pathInfo"] = "";

    t.options.issuer = t.issuer;
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify({ keys: [otherKey] });
    t.options.responseType = "id_token";

    t.unstubUserInfo();
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    await expect(t.strategy.callbackPhase()).rejects.toThrow(KidNotFound);
  });

  const stubCodeFlowWithDiscovery = () => {
    stubDiscovery({ jwks: async () => new JWKSet(t.jwks.keys) });

    const idToken = t.stubIdToken({
      issuer: "https://example.com/",
      clientId: t.identifier,
      nonce: t.nonce,
    });
    vi.spyOn(IdToken, "decode").mockReturnValue(idToken);

    t.unstubUserInfo();
    return t.stubAccessToken();
  };

  it("callback phase with discovery", async () => {
    const state = SecureRandom.hex(16);

    params({ code: t.jwt, state });
    t.request["path"] = "";

    t.clientOptions.host = "example.com";
    t.options.discovery = true;

    const accessToken = stubCodeFlowWithDiscovery();

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
    expect(t.client.accessTokenBang).toHaveBeenCalled();
    expect(accessToken.userinfoBang).toHaveBeenCalledOnce();
  });

  it("callback phase with send state disabled", async () => {
    const code = SecureRandom.hex(16);

    t.clientOptions.host = "example.com";
    t.options.requireState = true;
    t.options.sendState = false;
    t.options.discovery = true;
    expect(await authorizeUri(), "URI must not contain state").not.toMatch(/state/);

    params({ code });
    t.request["path"] = "";

    const accessToken = stubCodeFlowWithDiscovery();

    await callWith({ "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
    expect(t.client.accessTokenBang).toHaveBeenCalled();
    expect(accessToken.userinfoBang).toHaveBeenCalledOnce();
  });

  it("callback phase with no state without state verification", async () => {
    const code = SecureRandom.hex(16);

    t.options.requireState = false;

    params({ code });
    t.request["path"] = "";

    t.clientOptions.host = "example.com";
    t.options.discovery = true;

    const accessToken = stubCodeFlowWithDiscovery();

    await callWith({ "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
    expect(t.client.accessTokenBang).toHaveBeenCalled();
    expect(accessToken.userinfoBang).toHaveBeenCalledOnce();
  });

  it("callback phase with invalid state without state verification", async () => {
    const code = SecureRandom.hex(16);
    const state = SecureRandom.hex(16);

    t.options.requireState = false;

    params({ code, state: "foobar" });
    t.request["path"] = "";

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledOnce();
  });

  it("callback phase with jwks uri", async () => {
    const state = SecureRandom.hex(16);
    params({ id_token: t.jwt, state });
    t.request["pathInfo"] = "";

    t.options.issuer = "example.com";
    t.clientOptions.jwksUri = "https://jwks.example.com";
    t.options.responseType = "id_token";

    stubRequest("GET", "https://jwks.example.com", {
      body: JSON.stringify(t.jwks),
      headers: { "Content-Type": "application/json" },
    });

    t.unstubUserInfo();

    const idToken = t.stubIdToken({
      issuer: "example.com",
      clientId: t.identifier,
      nonce: t.nonce,
    });
    vi.spyOn(IdToken, "decode").mockReturnValue(idToken);

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();
    expect(idToken.verifyBang).toHaveBeenCalledOnce();
  });

  it("callback phase with error", async () => {
    const state = SecureRandom.hex(16);
    params({ error: "invalid_request" });
    t.request["path"] = "";

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledOnce();
  });

  it("callback phase with invalid state", async () => {
    const code = SecureRandom.hex(16);
    const state = SecureRandom.hex(16);
    params({ code, state: "foobar" });
    t.request["path"] = "";

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledOnce();
  });

  it("callback phase without code", async () => {
    const state = SecureRandom.hex(16);
    params({ state });
    t.request["path"] = "";

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledExactlyOnceWith("missing-code", expect.any(MissingCodeError));
  });

  it("callback phase without id token", async () => {
    const state = SecureRandom.hex(16);
    params({ state });
    t.request["path"] = "";
    t.options.responseType = "id_token";

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledExactlyOnceWith(
      "missing-id-token",
      expect.any(MissingIdTokenError),
    );
  });

  it("callback phase without id token symbol", async () => {
    const state = SecureRandom.hex(16);
    params({ state });
    t.request["path"] = "";
    t.options.responseType = "id_token";

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledExactlyOnceWith(
      "missing-id-token",
      expect.any(MissingIdTokenError),
    );
  });

  const testCallbackPhaseRaising = async (error: Error) => {
    const code = SecureRandom.hex(16);
    const state = SecureRandom.hex(16);
    params({ code, state });
    t.request["path"] = "";

    t.options.issuer = "example.com";

    vi.spyOn(t.strategy, "accessToken").mockRejectedValue(error);
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    const fail = expectsFail();

    await t.strategy.callbackPhase();
    return fail;
  };

  it("callback phase with timeout", async () => {
    const fail = await testCallbackPhaseRaising(new Timeout.Error("error"));
    expect(fail).toHaveBeenCalledOnce();
  });

  it("callback phase with etimeout", async () => {
    const fail = await testCallbackPhaseRaising(new Errno.ETIMEDOUT("error"));
    expect(fail).toHaveBeenCalledOnce();
  });

  it("callback phase with socket error", async () => {
    const fail = await testCallbackPhaseRaising(new SocketError("error"));
    expect(fail).toHaveBeenCalledOnce();
  });

  it("callback phase with rack oauth2 client error", async () => {
    const fail = await testCallbackPhaseRaising(new ClientError(400, { error: "Unknown" }));
    expect(fail).toHaveBeenCalledOnce();
  });

  it("info", async () => {
    const info = await t.strategy.info();
    expect(info["name"]).toBe(t.userInfo.name);
    expect(info["email"]).toBe(t.userInfo.email);
    expect(info["emailVerified"]).toBe(t.userInfo.emailVerified);
    expect(info["nickname"]).toBe(t.userInfo.preferredUsername);
    expect(info["firstName"]).toBe(t.userInfo.givenName);
    expect(info["lastName"]).toBe(t.userInfo.familyName);
    expect(info["gender"]).toBe(t.userInfo.gender);
    expect(info["image"]).toBe(t.userInfo.picture);
    expect(info["phone"]).toBe(t.userInfo.phoneNumber);
    expect(info["urls"]).toEqual({ website: t.userInfo.website });
  });

  it("extra", async () => {
    expect(await t.strategy.extra()).toEqual({ rawInfo: t.userInfo.rawAttributes });
  });

  it("credentials", async () => {
    t.options.issuer = "example.com";
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);

    vi.spyOn(IdToken, "decode").mockReturnValue({ verifyBang: () => true } as never);

    const refreshToken = vi.fn(() => "the-refresh-token");
    const expiresIn = vi.fn(() => 3600);
    const accessToken = {
      accessToken: SecureRandom.hex(16),
      get refreshToken() {
        return refreshToken();
      },
      get expiresIn() {
        return expiresIn();
      },
      scope: "openidconnect",
      idToken: t.jwt,
    };

    vi.spyOn(t.client, "accessTokenBang").mockResolvedValue(accessToken as never);

    expect(await t.strategy.credentials()).toEqual({
      idToken: accessToken.idToken,
      token: accessToken.accessToken,
      refreshToken: "the-refresh-token",
      expiresIn: 3600,
      scope: accessToken.scope,
    });
    expect(t.client.accessTokenBang).toHaveBeenCalledOnce();
    expect(refreshToken).toHaveBeenCalledOnce();
    expect(expiresIn).toHaveBeenCalledOnce();
  });

  it("option send nonce", async () => {
    t.clientOptions.host = "foobar.com";
    expect(await authorizeUri(), "URI must contain nonce").toMatch(/nonce/);

    t.options.sendNonce = false;
    expect(await authorizeUri(), "URI must not contain nonce").not.toMatch(/nonce/);
  });

  it("failure endpoint redirect", async () => {
    const environments = OmniAuth.config().failureRaiseOutEnvironments;
    OmniAuth.config().failureRaiseOutEnvironments = [];
    try {
      t.strategy.env = {};
      params({ error: "access denied" });

      const result = (await t.strategy.callbackPhase()) as [number, Record<string, string>];

      expect(Array.isArray(result)).toBeTruthy();
      expect(result[0] === 302, "Redirect").toBeTruthy();
      expect(/\/auth\/failure/.test(new Headers(result[1]).get("location")!)).toBeTruthy();
    } finally {
      OmniAuth.config().failureRaiseOutEnvironments = environments;
    }
  });

  it("state", async () => {
    t.options.state = () => 42;

    const expectedRedirect = /&state=42/;
    t.options.issuer = "example.com";
    t.clientOptions.host = "example.com";
    const redirect = expectsRedirect();
    await t.strategy.requestPhase();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(expectedRedirect));

    const session = { state: 42 };
    await testCallbackPhase();

    const code = SecureRandom.hex(16);
    params({ code, state: 43 });
    t.request["path"] = "";

    await callWith(session);
    const fail = expectsFail();
    await t.strategy.callbackPhase();
    expect(fail).toHaveBeenCalledOnce();
  });

  it("dynamic state", async () => {
    t.request["path"] = "";
    await callWith({}, { QUERY_STRING: { state: "abc", client_id: "123" } });

    t.options.state = (env: { QUERY_STRING: Record<string, string> }) =>
      env.QUERY_STRING["state"] + env.QUERY_STRING["client_id"];

    const expectedRedirect = /&state=abc123/;
    t.options.issuer = "example.com";
    t.clientOptions.host = "example.com";
    const redirect = expectsRedirect();
    await t.strategy.requestPhase();
    expect(redirect).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(expectedRedirect));
  });

  it("option client auth method", async () => {
    const state = SecureRandom.hex(16);

    const opts = t.clientOptions;
    opts.host = "foobar.com";
    t.options.issuer = "foobar.com";
    t.options.clientAuthMethod = "not_basic";
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);

    const jsonResponse = {
      access_token: "test_access_token",
      id_token: t.jwt,
      token_type: "Bearer",
    };

    t.request["path"] = "";
    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });

    const idToken = t.stubIdToken({
      issuer: "foobar.com",
      clientId: t.identifier,
      nonce: t.nonce,
    });
    vi.spyOn(IdToken, "decode").mockReturnValue(idToken);

    const url = `${opts.scheme}://${opts.host}${opts.tokenEndpoint}`;
    const body = {
      scope: "openid",
      grant_type: "client_credentials",
      client_id: t.identifier,
      client_secret: t.secret,
    };

    stubRequest(
      "POST",
      url,
      {
        body: JSON.stringify(jsonResponse),
        headers: { "Content-Type": "application/json" },
      },
      body,
    );

    expect(await t.strategy.accessToken()).toBeTruthy();
  });

  it("public key with jwks", async () => {
    t.options.clientSigningAlg = "RS256";
    t.options.clientJwkSigningKey = JSON.stringify(t.jwks);

    expect((await publicKey()).constructor).toBe(JWKSet);
  });

  it("public key with jwk", async () => {
    t.options.clientSigningAlg = "RS256";
    const jwk = t.jwks.keys[0];
    t.options.clientJwkSigningKey = JSON.stringify(jwk);

    expect((await publicKey()).constructor).toBe(JWK);
  });

  it("public key with x509", async () => {
    t.options.clientSigningAlg = "RS256";
    t.options.clientX509SigningKey = readFileSync(
      new URL("../../../fixtures/test.crt", import.meta.url),
      "utf8",
    );
    expect((await publicKey()).constructor).toBe(OpenSSL.PKey.RSA);
  });

  it("public key with hmac", () => {
    t.clientOptions.secret = "secret";
    t.options.clientSigningAlg = "HS256";
    expect(t.strategy.secret()).toBe(t.clientOptions.secret);
  });

  it("id token auth hash", async () => {
    const state = SecureRandom.hex(16);
    t.options.responseType = "id_token";
    t.options.issuer = "example.com";

    const idToken = { verifyBang: () => true, rawAttributes: t.payload } as unknown as IdToken;

    params({ state, nounce: t.nonce, id_token: idToken });
    t.request["path"] = "";

    vi.spyOn(t.privates, "decodeIdToken").mockResolvedValue(idToken);
    vi.spyOn(t.privates, "storedState").mockResolvedValue(state);

    await callWith({ "omniauth.state": state, "omniauth.nonce": t.nonce });
    await t.strategy.callbackPhase();

    const authHash = t.strategy.env["omniauth.auth"] as Map<string, Map<string, unknown>>;
    expect(authHash.has("provider")).toBeTruthy();
    expect(authHash.has("uid")).toBeTruthy();
    expect(authHash.has("info")).toBeTruthy();
    expect(authHash.has("extra")).toBeTruthy();
    expect(authHash.get("extra")!.has("rawInfo")).toBeTruthy();
  });

  it("option pkce", async () => {
    t.clientOptions.host = "example.com";

    t.options.pkce = false;

    expect(
      !/code_challenge=/.test(await authorizeUri()),
      "URI must not contain code challenge param",
    ).toBeTruthy();
    expect(
      !/code_challenge_method=/.test(await authorizeUri()),
      "URI must not contain code challenge method param",
    ).toBeTruthy();

    t.options.pkce = true;

    expect(
      /code_challenge=/.test(await authorizeUri()),
      "URI must contain code challenge param",
    ).toBeTruthy();
    expect(
      /code_challenge_method=/.test(await authorizeUri()),
      "URI must contain code challenge method param",
    ).toBeTruthy();

    t.options.pkceVerifier = () => "dummy_verifier";
    const codeChallengeValue = Base64.urlsafeEncode64(Digest.SHA2.digest("dummy_verifier"), {
      padding: false,
    });

    expect(
      (await authorizeUri()).includes(codeChallengeValue),
      "URI must contain code challenge value",
    ).toBeTruthy();

    t.options.pkceOptions = {
      codeChallenge: (verifier: string) => verifier,
      codeChallengeMethod: "plain",
    };

    expect(
      (await authorizeUri()).includes("dummy_verifier"),
      "URI must contain code challenge value",
    ).toBeTruthy();
  });
});
