import type {} from "@blazetrails/vitest-matchers";
import { OAuth2 as TopLevelOAuth2 } from "@blazetrails/oauth2";
import { OmniAuth } from "@blazetrails/omniauth";
import { Options } from "@blazetrails/omniauth/strategy.js";
import { PhonySession } from "@blazetrails/omniauth/test/phony-session.js";
import { Builder, MockRequest, Utils, type RackApp } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { SocketError } from "@blazetrails/ruby-compat/socket";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OAuth2 } from "../../../lib/omniauth-oauth2.js";
import "../../helper.js";
import {
  requests,
  resetRequests,
  stubRequest,
  useWebMock,
  type RequestSignature,
} from "../../support/webmock.js";

type Params = Record<string, unknown>;
type SignIns = Record<string, Params>;
type StrategyClass = typeof OAuth2;
interface Internals {
  _request: unknown;
  buildAccessToken(): Promise<unknown>;
  secureCompare(a: string, b: string): boolean;
  optionsFor(option: string): Promise<Params>;
  deepSymbolize(options: object): Params;
}

const internals = (instance: OAuth2) => instance as unknown as Internals;
const keys = (object: unknown) => Object.keys(object as object);
const now = () => Math.floor(Date.now() / 1000);

function freshStrategy(body: (klass: StrategyClass) => void = () => {}): StrategyClass {
  const klass = class extends OAuth2 {};
  body(klass);
  return klass;
}

describe("OmniAuth::Strategies::OAuth2", () => {
  const app = async (_env: unknown) => [200, {}, ["Hello."]];

  useWebMock();

  beforeEach(() => {
    OmniAuth.config().testMode = true;
  });

  afterEach(() => {
    OmniAuth.config().testMode = false;
  });

  describe("Subclassing Behavior", () => {
    it("performs the OmniAuth::Strategy included hook", () => {
      const subject = freshStrategy((klass) => klass.option("name", "fresh"));
      expect(OmniAuth.strategies()).toContain(OAuth2);
      expect(OmniAuth.strategies()).toContain(subject);
    });
  });

  describe("#client", () => {
    it("is initialized with symbolized client_options", () => {
      const instance = new (freshStrategy())(app, {
        clientOptions: { authorizeUrl: "https://example.com" },
      });
      expect(instance.client().options.authorizeUrl).toEqual("https://example.com");
    });

    it("sets ssl options as connection options", () => {
      const instance = new (freshStrategy())(app, { clientOptions: { ssl: { caPath: "foo" } } });
      expect(instance.client().options.connectionOpts.ssl).toEqual({ caPath: "foo" });
    });
  });

  describe("#request_phase", () => {
    it("redirects to the authorize URL", async () => {
      const instance = new (freshStrategy())(app, "abc", "def", {
        clientOptions: { authorizeUrl: "https://example.com/authorize" },
      });
      vi.spyOn(instance, "request").mockReturnValue({
        scheme: "https",
        url: "https://rp.example.com",
        env: {},
        queryString: "",
        params: {},
      } as never);
      const response = (await instance.requestPhase()) as [number, Record<string, string>];
      expect(response[0]).toBe(302);
      expect(response[1]["location"]).toStartWith("https://example.com/authorize");
    });
  });

  describe("#authorize_params", () => {
    it("includes any authorize params passed in the :authorize_params option", async () => {
      const instance = new (freshStrategy())("abc", "def", {
        authorizeParams: { foo: "bar", baz: "zip" },
      });
      expect((await instance.authorizeParams()).get("foo")).toEqual("bar");
      expect((await instance.authorizeParams()).get("baz")).toEqual("zip");
    });

    it("includes top-level options that are marked as :authorize_options", async () => {
      const instance = new (freshStrategy())("abc", "def", {
        authorizeOptions: ["scope", "foo", "state"],
        scope: "bar",
        foo: "baz",
      });
      expect((await instance.authorizeParams()).get("scope")).toEqual("bar");
      expect((await instance.authorizeParams()).get("foo")).toEqual("baz");
      expect([...((await instance.authorizeParams()).get("state") as string)]).not.toBeEmpty();
    });

    it("includes random state in the authorize params", async () => {
      const instance = new (freshStrategy())("abc", "def");
      expect([...(await instance.authorizeParams()).keys()]).toEqual(["state"]);
      expect([...((instance.session() as Params)["omniauth.state"] as string)]).not.toBeEmpty();
    });

    it("sets the redirect URI in session", async () => {
      const instance = new (freshStrategy())("abc", "def");
      await instance.authorizeParams();
      expect([
        ...((instance.session() as Params)["omniauth.redirect_uri"] as string),
      ]).not.toBeEmpty();
    });

    it("sets the overridden redirect_uri from :authorize_params in session", async () => {
      const instance = new (freshStrategy())("abc", "def", {
        authorizeParams: { redirect_uri: "https://override.example/cb" },
      });
      await instance.authorizeParams();
      expect((instance.session() as Params)["omniauth.redirect_uri"]).toEqual(
        "https://override.example/cb",
      );
    });

    it("sets a redirect_uri given as a proc via :authorize_options in session", async () => {
      const instance = new (freshStrategy())("abc", "def", {
        authorizeOptions: ["redirect_uri"],
        redirect_uri: () => "https://proc.example/cb",
      });
      await instance.authorizeParams();
      expect((instance.session() as Params)["omniauth.redirect_uri"]).toEqual(
        "https://proc.example/cb",
      );
    });

    it("includes custom state in the authorize params", async () => {
      const instance = new (freshStrategy())("abc", "def", { state: () => "qux" });
      expect([...(await instance.authorizeParams()).keys()]).toEqual(["state"]);
      expect((instance.session() as Params)["omniauth.state"]).toEqual("qux");
    });

    it("uses 24 random bytes for the state", async () => {
      const instance = new (freshStrategy())("abc", "def");
      expect((await instance.authorizeParams()).get("state")).toMatch(/^[0-9a-f]{48}$/);
    });

    it("doesn't make up a session outside test mode", async () => {
      OmniAuth.config().testMode = false;
      const instance = new (freshStrategy())("abc", "def");
      instance.env = {};
      await expect(instance.authorizeParams()).rejects.toThrow(TypeError);
      expect(instance.env).toEqual({});
    });

    it("includes PKCE parameters if enabled", async () => {
      const instance = new (freshStrategy())("abc", "def", { pkce: true });
      expect((await instance.authorizeParams()).get("code_challenge")).toBeTypeOf("string");
      expect((await instance.authorizeParams()).get("code_challenge_method")).toEqual("S256");
      expect((instance.session() as Params)["omniauth.pkce.verifier"]).toBeTypeOf("string");
    });

    it("uses a fresh PKCE verifier for every request, ignoring a configured one", async () => {
      const instance = new (freshStrategy())("abc", "def", { pkce: true, pkceVerifier: "static" });
      await instance.authorizeParams();
      const first = (instance.session() as Params)["omniauth.pkce.verifier"];
      await instance.authorizeParams();
      expect((instance.session() as Params)["omniauth.pkce.verifier"]).not.toEqual(first);
      expect([first, (instance.session() as Params)["omniauth.pkce.verifier"]]).not.toContain(
        "static",
      );
      expect(instance.options.pkceVerifier).toEqual("static");
    });
  });

  describe("#token_params", () => {
    it("includes any authorize params passed in the :authorize_params option", async () => {
      const instance = new (freshStrategy())("abc", "def", {
        tokenParams: { foo: "bar", baz: "zip" },
      });
      expect(Object.fromEntries(await instance.tokenParams())).toEqual({ foo: "bar", baz: "zip" });
    });

    it("includes top-level options that are marked as :authorize_options", async () => {
      const instance = new (freshStrategy())("abc", "def", {
        tokenOptions: ["scope", "foo"],
        scope: "bar",
        foo: "baz",
      });
      expect(Object.fromEntries(await instance.tokenParams())).toEqual({
        scope: "bar",
        foo: "baz",
      });
    });

    it("includes the PKCE code_verifier if enabled", async () => {
      const instance = new (freshStrategy())("abc", "def", { pkce: true });
      await instance.authorizeParams();
      expect((await instance.tokenParams()).get("code_verifier")).toBeTypeOf("string");
    });
  });

  describe("#build_access_token", () => {
    const requestDouble = { params: {} };
    const callbackUrl = "http://abc.def/auth/abc/callback";
    let getToken: ReturnType<typeof vi.fn>;

    function doubled(): OAuth2 {
      const instance = new (freshStrategy())("abc", "def");
      vi.spyOn(instance, "client").mockReturnValue({ authCode: () => ({ getToken }) } as never);
      return instance;
    }

    beforeEach(() => {
      getToken = vi.fn(async () => null);
    });

    it("uses callback_url stored in session", async () => {
      const instance = doubled();
      vi.spyOn(instance, "request").mockReturnValue(requestDouble as never);
      vi.spyOn(instance, "session").mockReturnValue({ "omniauth.redirect_uri": callbackUrl });

      await internals(instance).buildAccessToken();
      expect(getToken).toHaveBeenCalledWith(
        null,
        expect.objectContaining({ redirect_uri: callbackUrl }),
        {},
      );
    });

    it("removes the stored callback_url from session once used", async () => {
      const instance = doubled();
      const session = { "omniauth.redirect_uri": callbackUrl };
      vi.spyOn(instance, "request").mockReturnValue(requestDouble as never);
      vi.spyOn(instance, "session").mockReturnValue(session);

      await internals(instance).buildAccessToken();
      expect(session).not.toHaveKey("omniauth.redirect_uri");
    });

    it("falls back to the current callback_url when none is stored in session", async () => {
      const instance = doubled();
      vi.spyOn(instance, "request").mockReturnValue(requestDouble as never);
      vi.spyOn(instance, "session").mockReturnValue({});
      vi.spyOn(instance, "callbackUrl").mockReturnValue(callbackUrl);

      await internals(instance).buildAccessToken();
      expect(getToken).toHaveBeenCalledWith(
        null,
        expect.objectContaining({ redirect_uri: callbackUrl }),
        {},
      );
    });

    it("sends the same redirect_uri as the request phase when the request had a query string", async () => {
      const session = {};
      const instance = new (freshStrategy())("abc", "def");
      instance.env = MockRequest.envFor("http://abc.def/auth/abc?origin=home", {
        "rack.session": session,
      });
      const requestPhaseUri = instance.callbackUrl();
      await instance.authorizeParams();

      instance.env = MockRequest.envFor("http://abc.def/auth/abc/callback?code=c&state=s", {
        "rack.session": session,
      });
      internals(instance)._request = undefined;
      vi.spyOn(instance, "client").mockReturnValue({ authCode: () => ({ getToken }) } as never);

      await internals(instance).buildAccessToken();
      expect(getToken).toHaveBeenCalledWith(
        "c",
        expect.objectContaining({ redirect_uri: requestPhaseUri }),
        {},
      );
    });
  });

  describe("#callback_phase", () => {
    const state = "secret";
    let params: Params;
    let instance: OAuth2;
    let failBang: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      params = { error_reason: "user_denied", error: "access_denied", state };
      instance = new (freshStrategy())("abc", "def");
      vi.spyOn(instance, "request").mockImplementation(() => ({ params }) as never);
      vi.spyOn(instance, "session").mockReturnValue({ "omniauth.state": state });
      failBang = vi.spyOn(instance, "failBang").mockResolvedValue(null);
    });

    it("calls fail with the error received", async () => {
      await instance.callbackPhase();
      expect(failBang).toHaveBeenCalledWith("user_denied", expect.anything());
    });

    it("calls fail with the error received if state is missing and CSRF verification is disabled", async () => {
      params["state"] = null;
      instance.options.providerIgnoresState = true;

      await instance.callbackPhase();
      expect(failBang).toHaveBeenCalledWith("user_denied", expect.anything());
    });

    it("calls fail with a CSRF error if the state is missing", async () => {
      params["state"] = null;

      await instance.callbackPhase();
      expect(failBang).toHaveBeenCalledWith("csrf-detected", expect.anything());
    });

    it("calls fail with a CSRF error if the state is invalid", async () => {
      params["state"] = "invalid";

      await instance.callbackPhase();
      expect(failBang).toHaveBeenCalledWith("csrf-detected", expect.anything());
    });

    describe("exception handlings", () => {
      const errors: [string, [string, () => Error][]][] = [
        [
          "invalid-credentials",
          [
            ["OAuth2::Error", () => new TopLevelOAuth2.Error("error")],
            [
              "OmniAuth::Strategies::OAuth2::CallbackError",
              () => new OAuth2.CallbackError("error"),
            ],
          ],
        ],
        [
          "timeout",
          [
            ["Timeout::Error", () => new Timeout.Error("error")],
            ["Errno::ETIMEDOUT", () => new Errno.ETIMEDOUT("error")],
            ["OAuth2::TimeoutError", () => new TopLevelOAuth2.TimeoutError("error")],
            ["OAuth2::ConnectionError", () => new TopLevelOAuth2.ConnectionError("error")],
          ],
        ],
        ["failed-to-connect", [["SocketError", () => new SocketError("error")]]],
      ];

      for (const [errorType, exceptions] of errors) {
        for (const [klass, build] of exceptions) {
          describe(`when ${klass}`, () => {
            it(`fails with ${errorType}`, async () => {
              const exception = build();
              params = { code: "code", state };
              vi.spyOn(
                OAuth2.prototype as unknown as Internals,
                "buildAccessToken",
              ).mockRejectedValue(exception);
              await instance.callbackPhase();
              expect(failBang).toHaveBeenCalledWith(errorType, exception);
            });
          });
        }
      }
    });

    describe("successful case", () => {
      it("sets the access token", async () => {
        const instance = new (freshStrategy())(app, {
          clientOptions: { tokenUrl: "https://example.com/token" },
        });
        instance.env = {};
        vi.spyOn(instance, "session").mockReturnValue({ "omniauth.state": state });
        vi.spyOn(instance, "request").mockReturnValue({
          scheme: "https",
          url: "https://rp.example.com/callback",
          env: {},
          queryString: "",
          params: { code: "code", state },
        } as never);
        stubRequest("POST", "https://example.com/token", {
          status: 200,
          body: '{"access_token":"access_token","tokey_type":"bearer"}',
          headers: { "Content-Type": "application/json" },
        });
        await instance.callbackPhase();
        expect(instance.accessToken).toBeExactInstanceOf(TopLevelOAuth2.AccessToken);
      });
    });
  });

  describe("#secure_compare", () => {
    it("returns true when the two inputs are the same and false otherwise", () => {
      const instance = internals(new (freshStrategy())("abc", "def"));
      expect(instance.secureCompare("a", "a")).toBe(true);
      expect(instance.secureCompare("b", "a")).toBe(false);
    });

    it("returns false when the inputs differ in more than one byte", () => {
      expect(internals(new (freshStrategy())("abc", "def")).secureCompare("ab", "ba")).toBe(false);
    });

    it("returns false when one input starts with the other", () => {
      const instance = internals(new (freshStrategy())("abc", "def"));
      expect(instance.secureCompare("secret!", "secret")).toBe(false);
      expect(instance.secureCompare("secret", "secret!")).toBe(false);
    });
  });

  describe("#options_for", () => {
    it("returns the set options, with symbol keys, calling any that are callable with the env", async () => {
      const instance = new (freshStrategy())("abc", "def", {
        authorizeOptions: ["scope", "prompt", "login_hint"],
        scope: "email",
        prompt: (env: Params) => env["prompt"],
        login_hint: null,
      });
      instance.env = { prompt: "consent" };
      expect(await internals(instance).optionsFor("authorize")).toEqual({
        scope: "email",
        prompt: "consent",
      });
    });
  });

  describe("#deep_symbolize", () => {
    it("symbolizes the keys of nested hashes, including Hashie::Mash ones", () => {
      const options = new Options({ a: { b: 1 }, c: 2 });
      expect(internals(new (freshStrategy())("abc", "def")).deepSymbolize(options)).toEqual({
        a: { b: 1 },
        c: 2,
      });
    });
  });
});

describe("OmniAuth::Strategies::OAuth2::CallbackError", () => {
  const error = class extends OAuth2.CallbackError {};

  describe("#message", () => {
    it("includes all of the attributes", () => {
      const instance = new error("error", "description", "uri");
      expect(instance.message).toEqual("error | description | uri");
    });

    it("defaults the reason and URI to nil", () => {
      const instance = new error("error");
      expect([instance.error, instance.errorReason, instance.errorUri, instance.message]).toEqual([
        "error",
        null,
        null,
        "error",
      ]);
    });

    it("includes all of the attributes", () => {
      const instance = new error(null, "symbol");
      expect(instance.message).toEqual("symbol");
    });
  });
});

describe("OmniAuth::Strategies::OAuth2 request and callback", () => {
  const exampleStrategy = (body: (klass: StrategyClass) => void = () => {}) =>
    freshStrategy((klass) => {
      klass.option("name", "example");
      klass.option("clientOptions", { site: "https://example.com" });
      body(klass);
    });

  let strategy: StrategyClass;
  let options: Params;
  let strategies: OAuth2[];
  let session: Params;
  let rack: Session | null;
  let args: unknown[] | null;
  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;

  useWebMock();

  beforeEach(() => {
    strategy = exampleStrategy();
    options = {};
    strategies = [];
    session = { "omniauth.state": "secret" };
    rack = null;
    args = null;
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase);
  });

  const app = () =>
    new Builder(null, {}, (b) => {
      b.use(PhonySession);
      b.use(strategy, ...(args ?? ["abc", "def", options]));
      b.run((async (env: Params) => {
        strategies.push(env["omniauth.strategy"] as OAuth2);
        const auth = env["omniauth.auth"] as { credentials: unknown } | undefined;
        return [200, {}, [auth == null ? "app" : JSON.stringify(auth.credentials)]];
      }) as unknown as RackApp);
    }).toApp() as RackApp;

  const mount = () => new Session(app());

  async function get(uri: string, params: Params, session: Params) {
    rack = mount();
    return await rack.get(uri, params, { "rack.session": session });
  }

  async function post(uri: string, params: Params, session: Params) {
    rack = mount();
    return await rack.post(uri, params, { "rack.session": session });
  }

  const lastEnv = () => rack!.lastRequest().env as Params;
  const lastResponse = () => rack!.lastResponse();
  const location = () => new URL(lastResponse().getHeader("Location"));
  const parseQuery = (uri: URL) => Utils.parseQuery(uri.search.slice(1)) as Params;

  function stubToken(body: Params, grantType = "authorization_code"): void {
    stubRequest(
      "POST",
      "https://example.com/oauth/token",
      { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } },
      { grant_type: grantType },
    );
  }

  async function callback(): Promise<unknown> {
    await get("/auth/example/callback", { code: "code", state: "secret" }, session);
    return JSON.parse(lastResponse().body);
  }

  async function authorizeQuery(session: Params = {}): Promise<Params> {
    await post("/auth/example", {}, session);
    return parseQuery(location());
  }

  function tokenRequest(): RequestSignature {
    const found = requests("/oauth/token");
    expect(found.length).toEqual(1);
    return found[0];
  }

  const tokenRequestBody = () => [...new URLSearchParams(tokenRequest().body)];

  const callbackError = () =>
    lastEnv()["omniauth.error"] as InstanceType<typeof OAuth2.CallbackError>;

  async function startSignIn(session: Params, path = "/auth/example"): Promise<Params> {
    await post(path, {}, session);
    expect(location().toString()).toStartWith("https://example.com/oauth/authorize?");
    return parseQuery(location());
  }

  async function finishSignIn(session: Params, state: unknown): Promise<void> {
    resetRequests();
    await get("/auth/example/callback", { code: "code", state }, session);
  }

  const errorType = () => lastEnv()["omniauth.error.type"];

  it("redirects the request phase to the authorize URL with a state stored in the session", async () => {
    const session: Params = {};
    await post("/auth/example", {}, session);
    const query = parseQuery(location());
    expect(location().toString()).toStartWith("https://example.com/oauth/authorize?");
    expect(query).toInclude({
      client_id: "abc",
      response_type: "code",
      redirect_uri: "http://example.org/auth/example/callback",
    });
    expect(query["state"]).toEqual(session["omniauth.state"]);
  });

  it("exchanges the code for a token that doesn't expire", async () => {
    stubToken({ access_token: "token" });
    expect(await callback()).toEqual({ token: "token", expires: false });
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      "https://example.com/oauth/token",
      expect.objectContaining({
        method: "POST",
        body: expect.stringMatching(/(^|&)code=code(&|$)/),
      }),
    );
  });

  it("includes the expiry and refresh token of a token that expires", async () => {
    const expiresAt = now() + 3600;
    stubToken({ access_token: "token", refresh_token: "refresh", expires_at: expiresAt });
    expect(await callback()).toEqual({
      token: "token",
      refreshToken: "refresh",
      expiresAt,
      expires: true,
    });
  });

  it("includes the refresh token of a token that doesn't expire", async () => {
    stubToken({ access_token: "token", refresh_token: "refresh" });
    expect(await callback()).toEqual({ token: "token", refreshToken: "refresh", expires: false });
  });

  it("leaves out the refresh token when an expiring token has none", async () => {
    const expiresAt = now() + 3600;
    stubToken({ access_token: "token", expires_at: expiresAt });
    expect(await callback()).toEqual({ token: "token", expiresAt, expires: true });
  });

  it("refreshes a token that has already expired", async () => {
    const expiresAt = now() + 3600;
    stubToken({ access_token: "expired", refresh_token: "refresh", expires_at: now() - 60 });
    stubToken(
      { access_token: "fresh", refresh_token: "new refresh", expires_at: expiresAt },
      "refresh_token",
    );
    expect(await callback()).toEqual({
      token: "fresh",
      refreshToken: "new refresh",
      expiresAt,
      expires: true,
    });
  });

  it("sends exactly the client ID, response type, redirect URI, and a 24-byte state, and stores the state", async () => {
    const session: Params = {};
    const query = await authorizeQuery(session);
    expect(keys(query)).toContainExactly("client_id", "response_type", "redirect_uri", "state");
    expect(query).toInclude({
      client_id: "abc",
      response_type: "code",
      redirect_uri: "http://example.org/auth/example/callback",
    });
    expect(query["state"]).toMatch(/^[0-9a-f]{48}$/);
    expect(keys(session)).toContainExactly(
      "omniauth.params",
      "omniauth.state",
      "omniauth.redirect_uri",
      "omniauth.oauth2",
      "omniauth.sign_ins",
    );
    expect(keys(session["omniauth.sign_ins"])).toEqual([query["state"]]);
    expect(session["omniauth.redirect_uri"]).toEqual(query["redirect_uri"]);
    expect(session["omniauth.state"]).toEqual(query["state"]);
    expect(session["omniauth.oauth2"]).toEqual({
      [query["state"] as string]: { redirect_uri: query["redirect_uri"] },
    });
  });

  describe("with sign-ins in progress at once", () => {
    beforeEach(() => {
      options = { pkce: true };
      stubToken({ access_token: "token" });
    });

    it("finishes each one with its own redirect URI and PKCE verifier, in any order", async () => {
      const session: Params = {};
      const first = await startSignIn(session, "/auth/example?tab=1");
      const firstVerifier = session["omniauth.pkce.verifier"];
      const second = await startSignIn(session, "/auth/example?tab=2");
      expect(keys(session["omniauth.oauth2"])).toEqual([first["state"], second["state"]]);

      await finishSignIn(session, first["state"]);
      expect(errorType()).toBeUndefined();
      expect([lastEnv()["omniauth.origin"] ?? null, lastEnv()["omniauth.params"]]).toEqual([
        null,
        { tab: "1" },
      ]);
      expect(tokenRequestBody()).toInclude(
        ["redirect_uri", first["redirect_uri"]],
        ["code_verifier", firstVerifier],
      );
      expect(keys(session["omniauth.oauth2"])).toEqual([second["state"]]);
      expect(keys(session)).not.toInclude(
        "omniauth.state",
        "omniauth.redirect_uri",
        "omniauth.pkce.verifier",
      );

      await finishSignIn(session, second["state"]);
      expect(errorType()).toBeUndefined();
      expect([lastEnv()["omniauth.origin"] ?? null, lastEnv()["omniauth.params"]]).toEqual([
        null,
        { tab: "2" },
      ]);
      expect(tokenRequestBody()).toContainEqual(["redirect_uri", second["redirect_uri"]]);
      expect(tokenRequestBody().find(([key]) => key === "code_verifier")).not.toEqual([
        "code_verifier",
        firstVerifier,
      ]);
      expect(session["omniauth.oauth2"]).toEqual({});
    });

    it(`keeps the latest ${OAuth2.MAX_STORED_SIGN_INS}, dropping the oldest`, async () => {
      const session: Params = {};
      expect(OAuth2.MAX_STORED_SIGN_INS).toEqual(3);
      const states: unknown[] = [];
      for (let i = 0; i < 4; i++) states.push((await startSignIn(session))["state"]);
      expect(keys(session["omniauth.oauth2"])).toEqual(states.slice(1));
      await finishSignIn(session, states[0]);
      expect(errorType()).toEqual("csrf-detected");
      await finishSignIn(session, states[1]);
      expect(errorType()).toBeUndefined();
    });

    it("accepts each state only once", async () => {
      const session: Params = {};
      const state = (await startSignIn(session))["state"];
      await startSignIn(session);
      await finishSignIn(session, state);
      await finishSignIn(session, state);
      expect(errorType()).toEqual("csrf-detected");
    });

    it("removes a sign-in whose callback fails", async () => {
      const session: Params = {};
      const state = (await startSignIn(session))["state"];
      await get("/auth/example/callback", { state, error: "access_denied" }, session);
      expect(errorType()).toEqual("access_denied");
      expect(session["omniauth.oauth2"]).toEqual({});
    });
  });

  it("stores no sign-in for an empty state", async () => {
    const session: Params = {};
    strategy.option("state", (_env: unknown) => "");
    expect(await startSignIn(session)).toInclude({ state: "" });
    expect(session).toInclude({ "omniauth.state": "" });
    expect(session).not.toHaveKey("omniauth.oauth2");
  });

  it("stores no sign-in for a nil state", async () => {
    const session: Params = {};
    strategy.option("state", (_env: unknown) => null);
    expect((await startSignIn(session))["state"] ?? null).toBeNull();
    expect(session).not.toHaveKey("omniauth.oauth2");
  });

  it("moves a reused state to the newest place", async () => {
    const session: Params = {};
    const states = ["a", "b", "a"];
    strategy.option("state", (_env: unknown) => states.shift());
    for (let i = 0; i < 3; i++) await startSignIn(session);
    expect(keys(session["omniauth.oauth2"])).toEqual(["b", "a"]);
  });

  it("changes stored sign-ins by assigning the session key, not in place", async () => {
    const session: Params = {};
    const state = (await startSignIn(session))["state"];
    await startSignIn(session);
    Object.values(session["omniauth.oauth2"] as SignIns).forEach(Object.freeze);
    Object.freeze(session["omniauth.oauth2"]);
    stubToken({ access_token: "token" });
    await finishSignIn(session, state);
    expect(errorType()).toBeUndefined();
    expect(keys(session["omniauth.oauth2"]).length).toEqual(1);
    Object.freeze(session["omniauth.oauth2"]);
    await startSignIn(session);
    expect(keys(session["omniauth.oauth2"]).length).toEqual(2);
  });

  it("accepts stored sign-ins in a Hash subclass, like HashWithIndifferentAccess", async () => {
    const session: Params = {};
    const state = (await startSignIn(session))["state"];
    session["omniauth.oauth2"] = new (class extends Hash<string, Params> {})().update(
      session["omniauth.oauth2"],
    );
    delete session["omniauth.state"];
    stubToken({ access_token: "token" });
    await finishSignIn(session, state);
    expect(errorType()).toBeUndefined();
  });

  it("falls back to the redirect URI in omniauth.redirect_uri", async () => {
    stubToken({ access_token: "token" });
    session["omniauth.redirect_uri"] = "https://app.example/callback";
    await callback();
    expect(tokenRequestBody()).toContainEqual(["redirect_uri", "https://app.example/callback"]);
  });

  describe("when the provider ignores state and the callback fails", () => {
    it("still removes the stored sign-in", async () => {
      options = { providerIgnoresState: true };
      const session: Params = {};
      const state = (await startSignIn(session))["state"];
      await get("/auth/example/callback", { state, error: "access_denied" }, session);
      expect(errorType()).toEqual("access_denied");
      expect(session).toInclude({ "omniauth.oauth2": {} });
      expect(keys(session)).not.toInclude("omniauth.state", "omniauth.redirect_uri");
    });
  });

  it("replaces stored sign-ins that aren't a hash", async () => {
    const session: Params = { "omniauth.oauth2": "junk" };
    const state = (await startSignIn(session))["state"];
    expect(keys(session["omniauth.oauth2"])).toEqual([state]);
  });

  it("ignores stored sign-ins that aren't a hash in the callback", async () => {
    stubToken({ access_token: "token" });
    session["omniauth.oauth2"] = "junk";
    await callback();
    expect(errorType()).toBeUndefined();
  });

  it("fails with :csrf_detected when the state isn't a string, even with stored sign-ins", async () => {
    const session: Params = {};
    const state = (await startSignIn(session))["state"];
    await get("/auth/example/callback", { code: "code", state: [state] }, session);
    expect(errorType()).toEqual("csrf-detected");
  });

  describe("with authorize options", () => {
    beforeEach(() => {
      strategy = exampleStrategy((klass) => {
        klass.option("authorizeOptions", ["scope", "prompt", "login_hint"]);
        klass.option("login_hint", null);
      });
      options = {
        scope: "email",
        prompt: (env: Params) => env["PATH_INFO"],
        authorizeParams: { access_type: "offline" },
      };
    });

    it("adds the authorize params and the set authorize options, calling callable ones with the env", async () => {
      const query = await authorizeQuery();
      expect(query).toInclude({
        scope: "email",
        prompt: "/auth/example",
        access_type: "offline",
      });
      expect(query).not.toHaveKey("login_hint");
    });
  });

  describe("with PKCE", () => {
    beforeEach(() => {
      options = { pkce: true };
    });

    it("sends the S256 challenge for a 43-character verifier it stores in the session", async () => {
      const session: Params = {};
      const query = await authorizeQuery(session);
      const verifier = session["omniauth.pkce.verifier"] as string;
      expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Base64.urlsafeDecode64(verifier).length).toEqual(32);
      expect(query).toInclude({
        code_challenge: Base64.urlsafeEncode64(Digest.SHA256.digest(verifier), { padding: false }),
        code_challenge_method: "S256",
      });
    });

    it("sends the stored verifier with the token request and removes it from the session", async () => {
      stubToken({ access_token: "token" });
      session["omniauth.pkce.verifier"] = "verifier";
      await callback();
      expect(tokenRequestBody()).toContainEqual(["code_verifier", "verifier"]);
      expect(session).not.toHaveKey("omniauth.pkce.verifier");
    });
  });

  describe("with custom PKCE options", () => {
    it("uses them for the challenge", async () => {
      options = {
        pkce: true,
        pkceOptions: {
          codeChallenge: (verifier: string) => `challenge for ${verifier}`,
          codeChallengeMethod: "plain",
        },
      };
      const session: Params = {};
      const query = await authorizeQuery(session);
      expect(query).toInclude({
        code_challenge: `challenge for ${String(session["omniauth.pkce.verifier"])}`,
        code_challenge_method: "plain",
      });
    });
  });

  it("doesn't send or remove a PKCE verifier without PKCE", async () => {
    stubToken({ access_token: "token" });
    session["omniauth.pkce.verifier"] = "verifier";
    await callback();
    expect(tokenRequestBody().map(([key]) => key)).not.toContain("code_verifier");
    expect(session).toInclude({ "omniauth.pkce.verifier": "verifier" });
  });

  it("sends exactly the grant type, code, and current callback URL when no redirect URI was stored, authenticated with the client ID and secret", async () => {
    stubToken({ access_token: "token" });
    await callback();
    expect(tokenRequestBody()).toContainExactly(
      ["grant_type", "authorization_code"],
      ["code", "code"],
      ["redirect_uri", "http://example.org/auth/example/callback?code=code&state=secret"],
    );
    expect(tokenRequest().headers["authorization"]).toEqual(
      `Basic ${Base64.strictEncode64("abc:def")}`,
    );
  });

  it("sends the token request the same redirect URI as the authorize request, and removes it from the session", async () => {
    const session: Params = {};
    await post("/auth/example?lang=en", {}, session);
    const query = parseQuery(location());
    expect(query["redirect_uri"]).toEqual("http://example.org/auth/example/callback?lang=en");
    stubToken({ access_token: "token" });
    await get("/auth/example/callback", { code: "code", state: query["state"] }, session);
    expect(tokenRequestBody()).toContainEqual(["redirect_uri", query["redirect_uri"]]);
    expect(session).not.toHaveKey("omniauth.redirect_uri");
  });

  describe("with a redirect URI in the client options", () => {
    it("sends it in both the authorize and token requests, even over an authorize param", async () => {
      options = {
        clientOptions: { redirectUri: "https://app.example/callback" },
        authorizeParams: { redirect_uri: "https://override.example/callback" },
      };
      const session: Params = {};
      const query = await authorizeQuery(session);
      expect(query["redirect_uri"]).toEqual("https://app.example/callback");
      stubToken({ access_token: "token" });
      await get("/auth/example/callback", { code: "code", state: query["state"] }, session);
      expect(tokenRequestBody()).toContainEqual(["redirect_uri", "https://app.example/callback"]);
      expect(tokenRequestBody().filter(([key]) => key === "redirect_uri").length).toEqual(1);
    });
  });

  describe("when oauth2 doesn't raise errors", () => {
    it("fails with :invalid_credentials when the token response has no token", async () => {
      options = { clientOptions: { raiseErrors: false } };
      stubRequest("POST", "https://example.com/oauth/token", {
        status: 200,
        body: "",
        headers: { "Content-Type": "application/json" },
      });
      await get("/auth/example/callback", { code: "code", state: "secret" }, session);
      expect(errorType()).toEqual("invalid-credentials");
      expect([callbackError().error, callbackError().errorReason]).toEqual([
        "invalid-credentials",
        "No access token",
      ]);
    });
  });

  describe("without a client ID", () => {
    it("fails the request phase with :missing_client_id instead of redirecting to the provider", async () => {
      args = [null, "def"];
      await post("/auth/example", {}, {});
      expect(errorType()).toEqual("missing-client-id");
      expect(lastEnv()["omniauth.error"]).toBeInstanceOf(OmniAuth.Error);
      expect((lastEnv()["omniauth.error"] as Error).message).toEqual("client_id is missing");
      expect(lastResponse().getHeader("Location")).toStartWith(
        "/auth/failure?message=missing-client-id",
      );
    });
  });

  it("removes the stored redirect URI when the callback fails", async () => {
    const session: Params = {};
    await authorizeQuery(session);
    await get("/auth/example/callback", { code: "code", state: "wrong" }, session);
    expect(errorType()).toEqual("csrf-detected");
    expect(session).not.toHaveKey("omniauth.redirect_uri");
  });

  describe("with token params and options", () => {
    it("sends them, letting a token param replace the redirect URI", async () => {
      strategy = exampleStrategy((klass) => klass.option("tokenOptions", ["audience"]));
      options = {
        audience: (env: Params) => env["PATH_INFO"],
        tokenParams: { redirect_uri: "https://example.org/registered", resource: "api" },
      };
      stubToken({ access_token: "token" });
      await callback();
      expect(tokenRequestBody()).toContainExactly(
        ["grant_type", "authorization_code"],
        ["code", "code"],
        ["redirect_uri", "https://example.org/registered"],
        ["resource", "api"],
        ["audience", "/auth/example/callback"],
      );
    });
  });

  describe("with auth token params", () => {
    beforeEach(() => {
      options = { authTokenParams: { mode: "query", paramName: "token" } };
    });

    it("passes them to oauth2 with symbol keys, as it documents", async () => {
      stubToken({ access_token: "token" });
      const getToken = vi.spyOn(TopLevelOAuth2.Strategy.AuthCode.prototype, "getToken");
      await callback();
      expect(getToken).toHaveBeenCalledWith("code", expect.anything(), {
        mode: "query",
        paramName: "token",
      });
    });

    it("builds the access token with them", async () => {
      stubToken({ access_token: "token" });
      await callback();
      expect(strategies.at(-1)!.accessToken!.options).toInclude({
        mode: "query",
        paramName: "token",
      });
    });
  });

  it("fails with :invalid_credentials when the provider rejects a callback without a code", async () => {
    stubRequest("POST", "https://example.com/oauth/token", {
      status: 400,
      body: JSON.stringify({ error: "invalid_request" }),
      headers: { "Content-Type": "application/json" },
    });
    await get("/auth/example/callback", { state: "secret" }, session);
    expect(tokenRequestBody()).toContainEqual(["code", ""]);
    expect(errorType()).toEqual("invalid-credentials");
  });

  it("fails with :csrf_detected when the state doesn't match", async () => {
    await get("/auth/example/callback", { code: "code", state: "secret!" }, session);
    expect(errorType()).toEqual("csrf-detected");
    expect(callbackError()).toBeInstanceOf(OAuth2.CallbackError);
    expect([callbackError().error, callbackError().errorReason, callbackError().errorUri]).toEqual([
      "csrf-detected",
      "CSRF detected",
      null,
    ]);
  });

  describe("when the provider ignores state", () => {
    it("accepts a callback without one", async () => {
      options = { providerIgnoresState: true };
      stubToken({ access_token: "token" });
      await get("/auth/example/callback", { code: "code" }, session);
      expect(JSON.parse(lastResponse().body)).toEqual({ token: "token", expires: false });
    });
  });

  it("fails with :csrf_detected when there's no state", async () => {
    await get("/auth/example/callback", { code: "code" }, session);
    expect(errorType()).toEqual("csrf-detected");
  });

  it("fails with :csrf_detected when the session has no state", async () => {
    await get("/auth/example/callback", { code: "code", state: "secret" }, {});
    expect(errorType()).toEqual("csrf-detected");
  });

  it("fails with :csrf_detected when neither the callback nor the session has a state", async () => {
    await get("/auth/example/callback", { code: "code" }, {});
    expect(errorType()).toEqual("csrf-detected");
  });

  it("fails with :csrf_detected when the state isn't a string", async () => {
    await get("/auth/example/callback", { code: "code", state: ["secret"] }, session);
    expect(errorType()).toEqual("csrf-detected");
  });

  it("fails with the provider's error, description, and URI", async () => {
    await get(
      "/auth/example/callback",
      {
        state: "secret",
        error: "access_denied",
        error_description: "The user said no",
        error_uri: "https://example.com/errors",
      },
      session,
    );
    expect(errorType()).toEqual("access_denied");
    expect(callbackError()).toBeInstanceOf(OAuth2.CallbackError);
    expect([callbackError().error, callbackError().errorReason, callbackError().errorUri]).toEqual([
      "access_denied",
      "The user said no",
      "https://example.com/errors",
    ]);
  });

  it("fails with the provider's error reason when there's no error", async () => {
    await get("/auth/example/callback", { state: "secret", error_reason: "user_denied" }, session);
    expect(errorType()).toEqual("user_denied");
    expect([callbackError().error, callbackError().errorReason, callbackError().errorUri]).toEqual([
      null,
      "user_denied",
      null,
    ]);
  });

  it("fails with the provider's error when there's no description or reason", async () => {
    await get("/auth/example/callback", { state: "secret", error: "access_denied" }, session);
    expect(errorType()).toEqual("access_denied");
    expect([callbackError().error, callbackError().errorReason, callbackError().errorUri]).toEqual([
      "access_denied",
      null,
      null,
    ]);
  });

  it("prefers the provider's error reason, and falls back to it for the description", async () => {
    await get(
      "/auth/example/callback",
      { state: "secret", error: "access_denied", error_reason: "user_denied" },
      session,
    );
    expect(errorType()).toEqual("user_denied");
    expect([callbackError().error, callbackError().errorReason, callbackError().errorUri]).toEqual([
      "access_denied",
      "user_denied",
      null,
    ]);
  });
});
