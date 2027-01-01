import { createHash } from "node:crypto";
import { DecodeError, JWK, JWT } from "@blazetrails/jwt";
import { OAuth2 as TopLevelOAuth2 } from "@blazetrails/oauth2";
import { Builder as OmniAuthBuilder, OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { Warning } from "@blazetrails/ruby-compat/kernel-warn";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { useProvider } from "../../../../omniauth-oauth2/test/support/provider.js";
import { GoogleOauth2 } from "../../../lib/omniauth-google-oauth2.js";
import { signUnchecked } from "../../helper.js";

type Params = Record<string, unknown>;
type ConnectionBuild = NonNullable<
  InstanceType<typeof TopLevelOAuth2.Client>["options"]["connectionBuild"]
>;

const TOKEN = "/token";
const USERINFO = "/oauth2/v3/userinfo";
const TOKENINFO = "/oauth2/v3/tokeninfo";
const CERTS = "/oauth2/v3/certs";

const now = () => Math.floor(Date.now() / 1000);
const profile = {
  sub: "12345",
  name: "Ada Lovelace",
  given_name: "Ada",
  family_name: "Lovelace",
  picture: "https://lh3.googleusercontent.com/a/photo=s96-c",
  email: "ada@example.com",
  email_verified: true,
  hd: "example.com",
};
const claims = (overrides: Params = {}): Params =>
  Object.fromEntries(
    Object.entries({
      iss: "https://accounts.google.com",
      aud: "key",
      sub: "12345",
      exp: now() + 3600,
      nbf: now() - 60,
      ...overrides,
    }).filter(([, v]) => v !== undefined),
  );

const signingKey = OpenSSL.PKey.RSA.generate(2048);
const sign = (payload: Params, key: unknown = signingKey, alg = "RS256", kid = "current") =>
  JWT.encode(payload, key, alg, { kid });

describe("OmniAuth::Strategies::GoogleOauth2", () => {
  const provider = useProvider({
    tokenPath: TOKEN,
    token: { body: { access_token: "tok", token_type: "bearer", expires_in: 3600 } },
    userInfo: { [USERINFO]: { body: profile } },
    unauthenticated: {
      [TOKENINFO]: { body: { aud: "key", scope: "email profile" } },
      [CERTS]: { body: { keys: [JWK.new(signingKey, { kid: "current" }).export()] } },
    },
  });

  const connectionBuild: ConnectionBuild = (builder) => {
    builder.request("urlEncoded");
    builder.adapter((url, init) =>
      fetch(url.replace(/^https:\/\/\w+\.googleapis\.com/, provider.site), init as RequestInit),
    );
  };

  const mount = (options: Params = {}) =>
    new Session(
      new Builder(null, {}, (b) => {
        b.use(Cookie, { secret: SecureRandom.hex(64) });
        b.use(OmniAuthBuilder, {}, (builder: OmniAuthBuilder) => {
          builder.provider("google_oauth2", "key", "secret", {
            clientOptions: { connectionBuild },
            ...options,
          });
        });
        b.run((async (env: Record<string, unknown>) => [
          200,
          {},
          [
            JSON.stringify({
              auth: env["omniauth.auth"] ?? null,
              body: new TextDecoder().decode(
                (env["rack.input"] as { read(): Uint8Array | null } | null)?.read() ?? undefined,
              ),
            }),
          ],
        ]) as unknown as RackApp);
      }).toApp() as RackApp,
    );

  const start = async (session: Session, params: Record<string, string> = {}): Promise<URL> => {
    await session.post("/auth/google_oauth2", params);
    return new URL(session.lastResponse().getHeader("Location"));
  };
  const finish = (session: Session, params: Record<string, string>) =>
    session.get("/auth/google_oauth2/callback", params);
  const signIn = async (session: Session): Promise<URL> => {
    const authorize = await start(session);
    await finish(session, { code: "the-code", state: authorize.searchParams.get("state")! });
    return authorize;
  };
  const postJson = (session: Session, body: unknown) =>
    session.post(
      "/auth/google_oauth2/callback",
      typeof body === "string" ? body : JSON.stringify(body),
      { CONTENT_TYPE: "application/json" },
    );

  const error = (session: Session) =>
    session.lastRequest().env["omniauth.error"] as (Error & { error?: string }) | undefined;
  const response = (session: Session): { auth: Record<string, Params>; body: string } => {
    expect(error(session)).toBeUndefined();
    return JSON.parse(session.lastResponse().body);
  };
  const expectFailure = (session: Session, type: string) => {
    expect(session.lastRequest().env["omniauth.error.type"]).toBe(type);
    expect(session.lastRequest().env["omniauth.auth"]).toBeUndefined();
  };

  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;
  let warn: Mock;
  const warnings = () => warn.mock.calls.map(([line]) => (line as string).replace(/\n$/, ""));

  beforeEach(async () => {
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
    warn = vi.spyOn(Warning, "warn").mockReturnValue(null as never);
    await GoogleOauth2.resetJwksCacheBang();
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("resolves from its provider name", () => {
    expect(OmniAuth.Utils.camelize("google_oauth2")).toBe("GoogleOauth2");
    expect(Strategies.GoogleOauth2).toBe(GoogleOauth2);
  });

  describe("the authorize request", () => {
    it("goes to Google with the default parameters", async () => {
      const { origin, pathname, searchParams } = await start(mount());
      expect(origin + pathname).toBe("https://accounts.google.com/o/oauth2/auth");
      expect(Object.fromEntries(searchParams)).toEqual({
        access_type: "offline",
        client_id: "key",
        redirect_uri: "http://example.org/auth/google_oauth2/callback",
        response_type: "code",
        scope: "email profile",
        state: expect.stringMatching(/^[0-9a-f]{48}$/),
      });
    });

    it("sends openid_realm as openid.realm", async () => {
      const { searchParams } = await start(mount({ openid_realm: "https://realm.example" }));
      expect(searchParams.get("openid.realm")).toBe("https://realm.example");
      expect(searchParams.has("openid_realm")).toBe(false);
    });

    it.each([
      ["both lists", {}, "evil"],
      ["only authorizeOptions", { overridableAuthorizeOptions: ["scope"] }, "good"],
      ["only overridableAuthorizeOptions", { authorizeOptions: ["scope"] }, null],
    ])("takes a request parameter that is in %s", async (_name, options, expected) => {
      const session = mount({ login_hint: "good", ...options });
      const { searchParams } = await start(session, { login_hint: "evil" });
      expect(searchParams.get("login_hint")).toBe(expected);
    });

    it("ignores an empty request parameter", async () => {
      const { searchParams } = await start(mount({ hd: "example.com" }), { hd: "" });
      expect(searchParams.get("hd")).toBe("example.com");
    });
  });

  describe("the state", () => {
    const origins: [string, Record<string, string>, unknown][] = [
      ["generated", {}, expect.stringMatching(/^[0-9a-f]{48}$/)],
      ["supplied by the request", { state: "from-the-request" }, "from-the-request"],
    ];

    it.each(origins)("signs in with the state %s", async (_name, params, expected) => {
      const session = mount({ pkce: true });
      const state = (await start(session, params)).searchParams.get("state")!;
      expect(state).toEqual(expected);
      await finish(session, { code: "the-code", state });
      expect(response(session).auth.uid).toBe("12345");
    });

    it.each(origins)(
      "fails without a token request when a state %s is missing or wrong",
      async (_name, params) => {
        const callbacks: Record<string, string>[] = [{}, { state: "" }, { state: "forged" }];
        for (const callback of callbacks) {
          const session = mount();
          await start(session, params);
          await finish(session, { code: "the-code", ...callback });
          expectFailure(session, "csrf-detected");
        }
        expect(provider.requests).toEqual([]);
      },
    );
  });

  describe("the auth hash", () => {
    it("signs in with PKCE", async () => {
      const idToken = JWT.encode(claims(), "secret");
      provider.token = {
        body: {
          access_token: "tok",
          token_type: "bearer",
          expires_at: 2_000_000_000,
          refresh_token: "ref",
          id_token: idToken,
        },
      };
      const session = mount({ pkce: true, imageSize: 50 });
      const { searchParams } = await signIn(session);
      expect(response(session).auth).toEqual({
        provider: "google_oauth2",
        uid: "12345",
        info: {
          name: "Ada Lovelace",
          email: "ada@example.com",
          unverifiedEmail: "ada@example.com",
          emailVerified: true,
          firstName: "Ada",
          lastName: "Lovelace",
          image: "https://lh3.googleusercontent.com/a/photo=s50",
        },
        credentials: {
          token: "tok",
          refreshToken: "ref",
          expiresAt: 2_000_000_000,
          expires: true,
          scope: "email profile",
        },
        extra: { idToken, idInfo: JWT.decode(idToken, null, false)[0], rawInfo: profile },
      });

      const { form } = provider.requestsTo(TOKEN)[0];
      expect(form).toMatchObject({
        grant_type: "authorization_code",
        code: "the-code",
        redirect_uri: "http://example.org/auth/google_oauth2/callback",
      });
      expect(searchParams.get("code_challenge_method")).toBe("S256");
      expect(createHash("sha256").update(form.code_verifier).digest("base64url")).toBe(
        searchParams.get("code_challenge"),
      );
      expect(provider.requestsTo(USERINFO)).toHaveLength(1);
      expect(provider.requestsTo(TOKENINFO)).toHaveLength(1);
    });

    it("leaves out an email that Google has not verified", async () => {
      provider.userInfo[USERINFO] = { body: { ...profile, email_verified: false } };
      const session = mount();
      await signIn(session);
      const { info } = response(session).auth;
      expect(info).not.toHaveProperty("email");
      expect(info).toMatchObject({ unverifiedEmail: "ada@example.com", emailVerified: false });
    });

    it("leaves out idInfo with skipJwt", async () => {
      const idToken = JWT.encode(claims(), "secret");
      provider.token = { body: { access_token: "tok", id_token: idToken } };
      const session = mount({ skipJwt: true });
      await signIn(session);
      const { extra } = response(session).auth;
      expect(extra).toHaveProperty("idToken", idToken);
      expect(extra).not.toHaveProperty("idInfo");
    });

    it.each([
      ["expired inside the leeway", { exp: now() - 30 }, {}],
      ["not yet valid inside the leeway", { nbf: now() + 30 }, {}],
      ["for an authorized client", { aud: "ios" }, { authorizedClientIds: ["ios"] }],
    ])("accepts an ID token from the token endpoint %s", async (_name, overrides, options) => {
      const payload = claims(overrides);
      provider.token = { body: { access_token: "tok", id_token: JWT.encode(payload, "secret") } };
      const session = mount(options);
      await signIn(session);
      expect(response(session).auth.extra["idInfo"]).toEqual(payload);
    });

    it.each<[string, Params, Params]>([
      ["from another issuer", { iss: "https://evil.example" }, {}],
      ["for another audience", { aud: "other" }, {}],
      ["that expired", { exp: now() - 120 }, {}],
      ["that expired, with no leeway", { exp: now() - 30 }, { jwtLeeway: 0 }],
      ["that is not yet valid", { nbf: now() + 600 }, {}],
      ["with no iss", { iss: undefined }, {}],
      ["with no aud", { aud: undefined }, {}],
      ["with no exp", { exp: undefined }, {}],
      ["with no sub", { sub: undefined }, {}],
    ])("fails on an ID token from the token endpoint %s", async (_name, overrides, options) => {
      const idToken = JWT.encode(claims(overrides), "secret");
      provider.token = { body: { access_token: "tok", id_token: idToken } };
      const session = mount(options);
      await signIn(session);
      expect(error(session)).toBeInstanceOf(DecodeError);
      expect(session.lastRequest().env["omniauth.auth"]).toBeUndefined();
    });
  });

  describe("a callback with an access token", () => {
    const mobile = (options: Params = {}) => mount({ providerIgnoresState: true, ...options });
    const form = (session: Session, params: Record<string, string>) =>
      session.post("/auth/google_oauth2/callback", params);
    const routes: [string, (session: Session, params: Record<string, string>) => unknown][] = [
      ["a form", form],
      ["a JSON body", postJson],
    ];

    describe.each(routes)("in %s", (_route, post) => {
      it.each([
        ["clientId", "key", {}],
        ["authorizedClientIds", "android", { authorizedClientIds: ["ios", "android"] }],
      ])("signs in when its audience is in %s", async (_name, aud, options) => {
        provider.unauthenticated[TOKENINFO] = { body: { aud, scope: "email" } };
        const session = mobile(options);
        await post(session, {
          access_token: "tok",
          refresh_token: "forged",
          expires_at: "2000000000",
          expires_in: "3600",
        });
        const { uid, credentials, extra } = response(session).auth;
        expect(uid).toBe("12345");
        expect(credentials).toEqual({ token: "tok", expires: false, scope: "email" });
        expect(extra).toEqual({ rawInfo: profile });
        expect(provider.requestsTo(TOKENINFO).map((r) => r.form)).toEqual([
          { access_token: "tok" },
        ]);
      });

      it.each<[string, Params]>([
        ["another audience", { aud: "other" }],
        ["no audience", { scope: "email" }],
        ["a list of audiences", { aud: ["key"] }],
      ])("fails when tokeninfo gives %s", async (_name, tokeninfo) => {
        provider.unauthenticated[TOKENINFO] = { body: tokeninfo };
        const session = mobile();
        await post(session, { access_token: "tok" });
        expectFailure(session, "invalid-credentials");
        expect(provider.requestsTo(USERINFO)).toEqual([]);
      });

      it("fails when tokeninfo refuses it", async () => {
        provider.unauthenticated[TOKENINFO] = { status: 400, body: { error: "invalid_token" } };
        const session = mobile();
        await post(session, { access_token: "tok" });
        expectFailure(session, "invalid-credentials");
      });
    });

    it("still needs a state unless providerIgnoresState is set", async () => {
      const session = mount();
      await form(session, { access_token: "tok" });
      expectFailure(session, "csrf-detected");
      expect(provider.requests).toEqual([]);
    });

    it("uses postmessage as the redirect_uri of an AJAX request's code", async () => {
      const session = mobile();
      await session.post(
        "/auth/google_oauth2/callback",
        { code: "the-code" },
        { HTTP_X_REQUESTED_WITH: "XMLHttpRequest" },
      );
      expect(response(session).auth.uid).toBe("12345");
      expect(provider.requestsTo(TOKEN)[0].form.redirect_uri).toBe("postmessage");
    });

    it("uses postmessage when the JSON body's redirect_uri is false", async () => {
      const session = mobile();
      await postJson(session, { code: "the-code", redirect_uri: false });
      expect(response(session).auth.uid).toBe("12345");
      expect(provider.requestsTo(TOKEN)[0].form.redirect_uri).toBe("postmessage");
    });

    it("leaves the JSON body readable for a later middleware", async () => {
      const session = mobile();
      const body = '{"code":"the-code","note":"café"}';
      await postJson(session, body);
      expect(response(session).body).toBe(body);
      expect(provider.requestsTo(TOKEN)[0].form.redirect_uri).toBe("postmessage");
    });

    it.each([
      ["an array", "[1,2,3]"],
      ["a number", "42"],
      ["null", "null"],
      ["an object with no credential", '{"id_token":"x"}'],
      ["an object with a false credential", '{"access_token":false}'],
      ["empty", ""],
      ["not UTF-8 text", '{"access_token":"\\ud800'],
    ])("fails when the JSON body is %s", async (_name, body) => {
      const session = mobile();
      await postJson(session, body);
      expectFailure(session, "invalid-credentials");
      expect(error(session)!.message).toBe(
        "invalid-credentials | No valid credentials were supplied in the callback request",
      );
      expect(provider.requests).toEqual([]);
    });

    it("logs a body that does not parse as one bounded line", async () => {
      const session = mobile();
      await postJson(session, `x\r\nFORGED\u0085LINE${"y".repeat(5000)}`);
      expectFailure(session, "invalid-credentials");
      expect(warnings()).toHaveLength(1);
      expect(warnings()[0]).toMatch(/^\[omniauth google-oauth2\] JSON parse error=\P{Cc}{1,200}$/u);
    });
  });

  describe("hd", () => {
    it.each<[string, unknown]>([
      ["a string", "example.com"],
      ["an array", ["other.com", "example.com"]],
      ["a function", () => "example.com"],
      ["an async function", async () => ["other.com", "example.com"]],
      ["a wildcard", "*"],
    ])("lets in a user whose domain matches %s", async (_name, hd) => {
      const session = mount({ hd, authorizeOptions: ["scope"] });
      await signIn(session);
      expect(response(session).auth.uid).toBe("12345");
    });

    const { hd: _hd, ...consumer } = profile;

    it.each<[string, unknown, Params]>([
      ["a string", "other.com", profile],
      ["an array", ["other.com"], profile],
      ["a function", () => "other.com", profile],
      ["a function that returns nothing", () => null, profile],
      ["a string, with no domain", "example.com", consumer],
      ["an array, with no domain", ["example.com"], consumer],
      ["a function, with no domain", () => "example.com", consumer],
    ])("refuses a user whose domain does not match %s", async (_name, hd, user) => {
      provider.userInfo[USERINFO] = { body: user };
      const session = mount({ hd, authorizeOptions: ["scope"] });
      await signIn(session);
      expectFailure(session, "invalid-credentials");
      expect(error(session)!.error).toBe("invalid-hd");
    });

    it("calls the function again for each sign-in", async () => {
      const hd = vi.fn(() => "example.com");
      const session = mount({ hd, authorizeOptions: ["scope"] });
      await signIn(session);
      hd.mockReturnValue("other.com");
      await signIn(session);
      expectFailure(session, "invalid-credentials");
    });

    it("applies to an access token from the request", async () => {
      const session = mount({ hd: "other.com", providerIgnoresState: true });
      await postJson(session, { access_token: "tok" });
      expect(error(session)!.error).toBe("invalid-hd");
    });
  });

  describe("a caller's ID token", () => {
    const post = async (idToken: string, options: Params = {}, session = mobile(options)) => {
      await postJson(session, { access_token: "tok", id_token: idToken });
      return response(session).auth;
    };
    const mobile = (options: Params = {}) => mount({ providerIgnoresState: true, ...options });
    const expectDiscarded = (auth: Record<string, Params>) => {
      expect(auth.uid).toBe("12345");
      expect(auth.extra).toEqual({ rawInfo: profile });
      expect(warnings()).toHaveLength(1);
      expect(warnings()[0]).toMatch(/^\P{Cc}{1,280}$/u);
    };

    it("reaches the auth hash when Google signed it for this user", async () => {
      const idToken = sign(claims());
      expect((await post(idToken)).extra).toEqual({
        idToken,
        idInfo: JWT.decode(idToken, null, false)[0],
        rawInfo: profile,
      });
      expect(provider.requestsTo(USERINFO)).toHaveLength(1);
      expect(warnings()).toEqual([]);
    });

    it("accepts a matching at_hash without asking for the user", async () => {
      const at_hash = createHash("sha256").update("tok").digest().subarray(0, 16);
      const strategy = new GoogleOauth2(null, "key", "secret", {
        clientOptions: { connectionBuild },
      });
      const idToken = sign(claims({ at_hash: at_hash.toString("base64url") }));
      const { verifiedIdToken } = strategy as unknown as {
        verifiedIdToken(rawIdToken: string, accessToken: string): Promise<unknown>;
      };
      expect(await verifiedIdToken.call(strategy, idToken, "tok")).toBe(idToken);
      expect(provider.requestsTo(USERINFO)).toEqual([]);
    });

    const stranger = OpenSSL.PKey.RSA.generate(2048);

    it.each<[string, () => string]>([
      ["not signed", () => sign(claims(), null, "none")],
      ["signed by another key", () => sign(claims(), stranger)],
      ["signed by a key Google does not publish", () => sign(claims(), stranger, "RS256", "new")],
      ["signed with HS256", () => sign(claims(), "guessed", "HS256")],
      [
        "signed with Google's public key as an HMAC secret",
        () => signUnchecked(claims(), signingKey.publicKey.toPem(), "current"),
      ],
      ["signed with RS512", () => sign(claims(), signingKey, "RS512")],
      ["altered after signing", () => alter(sign(claims()))],
      ["not a JWT", () => "not-a-jwt"],
      ["for another audience", () => sign(claims({ aud: "other" }))],
      ["from another issuer", () => sign(claims({ iss: "https://evil.example" }))],
      ["expired", () => sign(claims({ exp: now() - 120 }))],
      ["not yet valid", () => sign(claims({ nbf: now() + 600 }))],
      ["missing iss", () => sign(claims({ iss: undefined }))],
      ["missing aud", () => sign(claims({ aud: undefined }))],
      ["missing exp", () => sign(claims({ exp: undefined }))],
      ["missing sub", () => sign(claims({ sub: undefined }))],
      ["for another user", () => sign(claims({ sub: "victim" }))],
      ["for another user, with a stale at_hash", () => sign(claims({ sub: "v", at_hash: "x" }))],
      [
        "with a hostile kid",
        () => sign(claims(), signingKey, "RS256", `a\r\nFORGED${"x".repeat(5000)}`),
      ],
    ])("is discarded when it is %s", async (_name, idToken) => {
      expectDiscarded(await post(idToken()));
    });

    it("is discarded for another user with skipInfo and skipJwt on", async () => {
      const auth = await post(sign(claims({ sub: "victim" })), { skipInfo: true, skipJwt: true });
      expect(auth.extra ?? {}).toEqual({});
      expect(warnings()).toHaveLength(1);
    });

    it("never gives way to a forged one in the form parameters", async () => {
      const session = mobile();
      await session.post("/auth/google_oauth2/callback", {
        access_token: "tok",
        id_token: sign(claims({ email: "victim@example.com" }), stranger),
      });
      expectDiscarded(response(session).auth);
    });

    it.each<[string, () => void]>([
      ["fail", () => (provider.unauthenticated[CERTS] = { status: 500, body: "" })],
      ["are not an object", () => (provider.unauthenticated[CERTS] = { body: "[1]" })],
      ["have no keys array", () => (provider.unauthenticated[CERTS] = { body: '{"keys":"x"}' })],
      ["are empty", () => (provider.unauthenticated[CERTS] = { body: '{"keys":[]}' })],
    ])("is discarded when Google's keys %s", async (_name, arrange) => {
      arrange();
      expectDiscarded(await post(sign(claims())));
    });

    it("is discarded when the user-info request fails", async () => {
      let failed = false;
      provider.userInfo[USERINFO] = () => {
        if (failed) return { body: profile };
        failed = true;
        return { status: 503, body: "" };
      };
      expectDiscarded(await post(sign(claims())));
      expect(failed).toBe(true);
    });

    it("shares one key request between concurrent sign-ins", async () => {
      const auths = await Promise.all([1, 2, 3, 4, 5].map(() => post(sign(claims()))));
      for (const { extra } of auths) expect(extra).toHaveProperty("idToken");
      expect(provider.requestsTo(CERTS)).toHaveLength(1);
    });

    it("asks for the keys again at most once a minute, whatever kid it names", async () => {
      vi.useFakeTimers({ toFake: ["Date", "performance"] });
      const certs = () => provider.requestsTo(CERTS).length;
      const unknown = () => post(sign(claims(), stranger, "RS256", SecureRandom.hex(8)));
      await post(sign(claims()));
      expect(certs()).toBe(1);
      for (let i = 0; i < 5; i++) await unknown();
      expect(certs()).toBe(2);
      vi.advanceTimersByTime(GoogleOauth2.JWKS_RETRY_INTERVAL * 1000);
      await unknown();
      expect(certs()).toBe(3);
    });

    it("uses a key that Google published after the last request", async () => {
      await post(sign(claims()));
      const keys = [JWK.new(stranger, { kid: "rotated" }).export()];
      provider.unauthenticated[CERTS] = { body: { keys } };
      expect((await post(sign(claims(), stranger, "RS256", "rotated"))).extra).toHaveProperty(
        "idToken",
      );
    });

    it("keeps using the last keys through an outage", async () => {
      vi.useFakeTimers({ toFake: ["Date", "performance"] });
      await post(sign(claims()));
      provider.unauthenticated[CERTS] = { status: 500, body: "" };
      vi.advanceTimersByTime(GoogleOauth2.JWKS_CACHE_TTL * 1000);
      for (let i = 0; i < 3; i++) {
        expect((await post(sign(claims()))).extra).toHaveProperty("idToken");
      }
      expect(provider.requestsTo(CERTS)).toHaveLength(2);
    });

    it("backs off for a minute when there are no keys to use", async () => {
      vi.useFakeTimers({ toFake: ["Date", "performance"] });
      const published = provider.unauthenticated[CERTS];
      provider.unauthenticated[CERTS] = { status: 500, body: "" };
      for (let i = 0; i < 3; i++) {
        expect((await post(sign(claims()))).extra).not.toHaveProperty("idToken");
      }
      expect(provider.requestsTo(CERTS)).toHaveLength(1);
      provider.unauthenticated[CERTS] = published;
      vi.advanceTimersByTime(GoogleOauth2.JWKS_RETRY_INTERVAL * 1000);
      expect((await post(sign(claims()))).extra).toHaveProperty("idToken");
    });
  });
});

function alter(token: string): string {
  const [header, , signature] = token.split(".");
  const payload = Buffer.from(JSON.stringify(claims({ email: "victim@example.com" })));
  return [header, payload.toString("base64url"), signature].join(".");
}
