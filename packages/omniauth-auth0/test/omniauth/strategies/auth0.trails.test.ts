import { Builder as OmniAuthBuilder, OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Time } from "@blazetrails/date";
import { JWT, VerificationError } from "@blazetrails/jwt";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { describe, expect, it } from "vitest";
import {
  useProvider,
  type ProviderRequest,
} from "../../../../omniauth-oauth2/test/support/provider.js";
import { Auth0, TokenValidationError } from "../../../lib/omniauth-auth0.js";
import { useOpenRequestPhase } from "../../helper.js";
import { makeJwks, makeRs256Token } from "../../support/jwks.js";

type Claims = Record<string, unknown>;

const key = OpenSSL.PKey.RSA.generate(2048);
const signingKey = OpenSSL.PKey.RSA.generate(2048);
const jwks = makeJwks(key);

describe("OmniAuth::Strategies::Auth0", () => {
  const provider = useProvider({
    authorization: undefined,
    userInfo: { "/.well-known/jwks.json": { body: jwks } },
  });
  let appCalls: Record<string, unknown>[];

  useOpenRequestPhase();

  function mount(options: Record<string, unknown> = {}, secret: string | null = "secret"): Session {
    appCalls = [];
    return new Session(
      new Builder(null, {}, (b) => {
        b.use(Cookie, { secret: SecureRandom.hex(64) });
        b.use(OmniAuthBuilder, {}, (builder: OmniAuthBuilder) => {
          builder.provider("auth0", "id", secret, provider.site, {
            authorizeParams: { scope: "openid profile" },
            ...options,
          });
        });
        b.run((async (env: Record<string, unknown>) => {
          appCalls.push(env);
          return [200, {}, [JSON.stringify(env["omniauth.auth"] ?? null)]];
        }) as unknown as RackApp);
      }).toApp() as RackApp,
    );
  }

  async function start(session: Session, params: Record<string, string> = {}): Promise<URL> {
    await session.post("/auth/auth0", params);
    return new URL(session.lastResponse().getHeader("Location"));
  }

  const finish = (session: Session, params: Record<string, string>) =>
    session.get("/auth/auth0/callback", { code: "the-code", ...params });

  const claims = (authorize: URL, overrides: Claims = {}): Claims => ({
    iss: `${provider.site}/`,
    sub: "auth0|1",
    aud: "id",
    exp: Time.now().toI() + 3600,
    iat: Time.now().toI(),
    nonce: authorize.searchParams.get("nonce"),
    name: "Ada",
    nickname: "ada",
    email: "ada@example.com",
    picture: "https://example.com/a.png",
    ...overrides,
  });

  const answer = (idToken: string | null) => {
    provider.token = {
      body: {
        access_token: "tok",
        token_type: "bearer",
        ...(idToken === null ? {} : { id_token: idToken }),
      },
    };
  };

  async function signIn(
    session: Session,
    {
      params = {},
      claims: overrides = {},
    }: { params?: Record<string, string>; claims?: Claims } = {},
  ): Promise<URL> {
    const authorize = await start(session, params);
    answer(makeRs256Token(claims(authorize, overrides), key));
    await finish(session, { state: authorize.searchParams.get("state")! });
    return authorize;
  }

  const errorOf = (session: Session) => {
    const { env } = session.lastRequest();
    return [env["omniauth.error.type"], (env["omniauth.error"] as Error | undefined)?.message];
  };

  function expectFailure(session: Session, message: RegExp | string): void {
    const [type, error] = errorOf(session);
    expect(type).toBe("token-validation-error");
    expect(error).toMatch(message);
    expect(session.lastRequest().env["omniauth.error"]).toBeInstanceOf(TokenValidationError);
    expect(session.lastRequest().env["omniauth.auth"]).toBeUndefined();
    expect(appCalls).toEqual([]);
    expect(session.lastResponse().getHeader("Location")).toMatch(
      /^\/auth\/failure\?message=token-validation-error/,
    );
  }

  it("resolves from its provider name", () => {
    expect(OmniAuth.Utils.camelize("auth0")).toBe("Auth0");
    expect(Strategies.Auth0).toBe(Auth0);
  });

  it("signs in with an RS256 ID token and answers the whole auth hash", async () => {
    const session = mount();
    const authorize = await signIn(session);
    expect(errorOf(session)).toEqual([undefined, undefined]);
    const auth = JSON.parse(session.lastResponse().body);
    expect(auth).toEqual({
      provider: "auth0",
      uid: "auth0|1",
      info: {
        name: "Ada",
        nickname: "ada",
        email: "ada@example.com",
        image: "https://example.com/a.png",
      },
      credentials: {
        token: "tok",
        expires: true,
        idToken: auth.credentials.idToken,
        tokenType: "bearer",
        refreshToken: null,
      },
      extra: { rawInfo: { ...auth.extra.rawInfo, sub: "auth0|1", aud: "id" } },
    });
    expect(authorize.origin + authorize.pathname).toBe(`${provider.site}/authorize`);
    expect(authorize.searchParams.get("nonce")).toMatch(/^[0-9a-f]{32}$/);
    expect(provider.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "POST /oauth/token",
      "GET /.well-known/jwks.json",
    ]);
    const [exchange] = provider.requests;
    expect(exchange.form).toMatchObject({ grant_type: "authorization_code", code: "the-code" });
    expect(exchange.form).not.toHaveProperty("headers");
    expect(
      JSON.parse(Buffer.from(exchange.headers["auth0-client"]!, "base64url").toString()),
    ).toEqual({ name: "omniauth-auth0", version: "3.2.0", env: { ruby: "3.3.11" } });
  });

  it.each([
    ["missing", {}],
    ["wrong", { state: "forged" }],
  ])("fails without a token request when the state is %s", async (_name, params) => {
    const session = mount();
    await start(session);
    await finish(session, params);
    expect(errorOf(session)[0]).toBe("csrf-detected");
    expect(provider.requests).toEqual([]);
    expect(appCalls).toEqual([]);
  });

  describe("ID token claims", () => {
    it.each<[string, Claims, RegExp]>([
      ["iss", { iss: "https://evil.example/" }, /^Issuer \(iss\) claim mismatch/],
      ["aud", { aud: "another-client" }, /^Audience \(aud\) claim mismatch/],
      ["nonce", { nonce: "replayed" }, /^Nonce \(nonce\) claim value mismatch/],
      ["exp", { exp: 1 }, /^Expiration time \(exp\) claim error/],
    ])("fails the sign-in for a wrong %s", async (_claim, overrides, message) => {
      const session = mount();
      await signIn(session, { claims: overrides });
      expectFailure(session, message);
    });

    it("fails the sign-in for an ID token without a nonce", async () => {
      const session = mount();
      await signIn(session, { claims: { nonce: undefined } });
      expectFailure(session, "Nonce (nonce) claim must be a string present in the ID token");
    });

    it("fails the sign-in for a wrong organization, by ID and by name", async () => {
      for (const [organization, wrong, right, message] of [
        [
          "org_1",
          { org_id: "org_2" },
          { org_id: "org_1" },
          /^Organization Id \(org_id\) claim value/,
        ],
        [
          "Acme",
          { org_name: "evil" },
          { org_name: "acme" },
          /^Organization Name \(org_name\) claim/,
        ],
      ] as const) {
        let session = mount({ authorizeParams: { scope: "openid", organization } });
        await signIn(session, { claims: wrong });
        expectFailure(session, message);

        session = mount();
        const authorize = await signIn(session, { params: { organization }, claims: wrong });
        expect(authorize.searchParams.get("organization")).toBe(organization);
        expectFailure(session, message);

        session = mount();
        await signIn(session, { params: { organization }, claims: right });
        expect(session.lastResponse().status).toBe(200);
      }
    });

    it("fails the sign-in when max_age has passed", async () => {
      const options = { authorizeParams: { scope: "openid", max_age: 60 } };
      let session = mount(options);
      await signIn(session, { claims: { auth_time: Time.now().toI() - 1000 } });
      expectFailure(session, /too much time has passed/);

      session = mount(options);
      await signIn(session, { claims: { auth_time: Time.now().toI() - 30 } });
      expect(session.lastResponse().status).toBe(200);
    });

    it("fails the sign-in when an openid scope brings no ID token", async () => {
      const session = mount();
      const authorize = await start(session);
      answer(null);
      provider.userInfo["/userinfo"] = { body: { sub: "auth0|1" } };
      await finish(session, { state: authorize.searchParams.get("state")! });
      expectFailure(session, "ID token is required but missing");
    });

    it("fails the sign-in for a token the domain did not sign", async () => {
      const session = mount();
      const authorize = await start(session);
      answer(makeRs256Token(claims(authorize), signingKey));
      await finish(session, { state: authorize.searchParams.get("state")! });
      expect(session.lastRequest().env["omniauth.error"]).toBeInstanceOf(VerificationError);
      expect(appCalls).toEqual([]);
    });

    it("reads the profile from /userinfo without an openid scope", async () => {
      const session = mount({ authorizeParams: { scope: "profile" } });
      const authorize = await start(session);
      answer(null);
      provider.authorization = "Bearer tok";
      provider.userInfo["/userinfo"] = { body: { sub: "auth0|1", name: "Ada" } };
      await finish(session, { state: authorize.searchParams.get("state")! });
      expect(JSON.parse(session.lastResponse().body)).toMatchObject({
        uid: "auth0|1",
        credentials: { idToken: null },
        extra: { rawInfo: { sub: "auth0|1", name: "Ada" } },
      });
    });
  });

  it("uses the stored parameters once and drops them, whether the sign-in passes or fails", async () => {
    const stored = (session: Session) =>
      (session.lastRequest().env["rack.session"] as { get(key: string): Promise<unknown> }).get(
        "authorize_params",
      );
    for (const overrides of [{}, { nonce: "replayed" }]) {
      const session = mount();
      const authorize = await start(session);
      expect(await stored(session)).toBeTruthy();
      answer(makeRs256Token(claims(authorize, overrides), key));
      await finish(session, { state: authorize.searchParams.get("state")! });
      expect((await stored(session)) ?? null).toBeNull();
      await session.get("/");
      expect((await stored(session)) ?? null).toBeNull();
    }
  });

  describe("two tabs", () => {
    const options = { authorizeParams: { scope: "openid", organization: "org_1" } };
    const right = { org_id: "org_1" };

    async function complete(session: Session, authorize: URL, overrides: Claims): Promise<void> {
      answer(makeRs256Token(claims(authorize, overrides), key));
      await finish(session, { state: authorize.searchParams.get("state")! });
    }

    it("completes both, in either order", async () => {
      for (const order of [
        [0, 1],
        [1, 0],
      ]) {
        const session = mount(options);
        const tabs = [await start(session), await start(session)];
        for (const i of order) {
          await complete(session, tabs[i], { ...right, sub: `user-${i}` });
          expect(errorOf(session)).toEqual([undefined, undefined]);
          expect(JSON.parse(session.lastResponse().body).uid).toBe(`user-${i}`);
        }
      }
    });

    it.each<[string, Claims]>([
      ["iss", { iss: "https://evil.example/" }],
      ["aud", { aud: "another-client" }],
      ["exp", { exp: 1 }],
      ["nonce", { nonce: "replayed" }],
      ["org_id", { org_id: "org_2" }],
    ])("rejects a wrong %s in the second, after the first signs in", async (claim, wrong) => {
      const session = mount(options);
      const [first, second] = [await start(session), await start(session)];
      await complete(session, first, right);
      expect(appCalls).toHaveLength(1);
      appCalls = [];
      await complete(session, second, { ...right, ...wrong });
      expectFailure(session, `(${claim}) claim`);
    });

    it("rejects the nonce of the other", async () => {
      const session = mount(options);
      const [first, second] = [await start(session), await start(session)];
      await complete(session, second, { ...right, nonce: first.searchParams.get("nonce") });
      expectFailure(session, "Nonce (nonce) claim value mismatch");
    });
  });

  it.each<[string, object]>([
    ["none", {}],
    ["another sign-in's", { authorize_params: { other: { scope: "openid" } } }],
    ["one set for the whole session", { authorize_params: { scope: "openid", state: "s" } }],
  ])("fails a callback when the session holds %s", async (_name, stored) => {
    const session = mount();
    answer(makeRs256Token(claims(new URL(`${provider.site}/?nonce=n`)), key));
    await session.get(
      "/auth/auth0/callback",
      { code: "the-code", state: "s" },
      { "rack.session": { "omniauth.state": "s", ...stored } },
    );
    expectFailure(session, "Authorize params are required but missing from the session");
  });

  it("keeps the last three abandoned sign-ins, in a session cookie that stays under 4 KB", async () => {
    const session = mount({ pkce: true });
    const sizes: number[] = [];
    const unescaped: number[] = [];
    const tabs: URL[] = [];
    for (let i = 0; i < 8; i++) {
      tabs.push(
        await start(session, {
          organization: "org_0123456789abcdef",
          login_hint: "ada@example.com",
        }),
      );
      const cookie = String(session.lastResponse().getHeader("Set-Cookie"));
      sizes.push(cookie.length);
      unescaped.push(decodeURIComponent(cookie).length);
    }
    expect(Math.max(...sizes)).toBeLessThan(4096);
    expect(Math.max(...unescaped.slice(3)) - unescaped[2]).toBeLessThan(64);
    for (const [i, tab] of tabs.entries()) {
      answer(makeRs256Token(claims(tab, { org_id: "org_0123456789abcdef" }), key));
      await finish(session, { state: tab.searchParams.get("state")! });
      expect(errorOf(session)[0]).toBe(i < 5 ? "csrf-detected" : undefined);
    }
  });

  it("drops the parameters of a sign-in the provider refused", async () => {
    const session = mount();
    const state = (await start(session)).searchParams.get("state")!;
    await session.get("/auth/auth0/callback", { state, error: "access_denied" });
    const stored = session.lastRequest().env["rack.session"] as {
      get(key: string): Promise<unknown>;
    };
    expect((await stored.get("authorize_params")) ?? null).toBeNull();
  });

  describe("client assertion", () => {
    const options = { clientAssertionSigningKey: signingKey };

    it("sends a signed assertion and no secret", async () => {
      const session = mount(options, null);
      await signIn(session);
      expect(session.lastResponse().status).toBe(200);
      const [{ form, headers }] = provider.requestsTo("/oauth/token");
      expect(headers.authorization).toBeUndefined();
      expect(form).not.toHaveProperty("client_secret");
      expect(form).toMatchObject({
        client_id: "id",
        client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer",
      });
      const [assertion] = JWT.decode(form.client_assertion, signingKey.publicKey, true, {
        algorithm: "RS256",
      }) as [Claims, unknown];
      expect(assertion).toMatchObject({
        iss: "id",
        sub: "id",
        aud: `${provider.site}/oauth/token`,
      });
    });

    it("refuses an HS256 ID token when there is no secret", async () => {
      const session = mount(options, null);
      const authorize = await start(session);
      answer(JWT.encode(claims(authorize), "guess", "HS256"));
      await finish(session, { state: authorize.searchParams.get("state")! });
      expect(errorOf(session)[0]).toBe("No verification key available");
      expect(appCalls).toEqual([]);
    });
  });

  it("does not share token parameters between two overlapping sign-ins", async () => {
    const app = mount({
      setup: (env: Record<string, unknown>) => {
        const { options } = env["omniauth.strategy"] as Auth0;
        if (env["HTTP_X_TENANT"] === "a") options.set("clientAssertionSigningKey", signingKey);
      },
    });
    const sessions = ["a", "b"].map((tenant) => {
      const session = new Session((app as unknown as { app: RackApp }).app);
      session.header("X-Tenant", tenant);
      return session;
    });
    const authorizes = await Promise.all(sessions.map((session) => start(session)));
    const tokens = new Map(
      authorizes.map((authorize, i) => [
        `code-${i}`,
        makeRs256Token(claims(authorize, { sub: `user-${i}` }), key),
      ]),
    );
    provider.token = ({ form }: ProviderRequest) => ({
      body: { access_token: "tok", token_type: "bearer", id_token: tokens.get(form.code) },
    });
    await Promise.all(
      sessions.map((session, i) =>
        finish(session, {
          state: authorizes[i].searchParams.get("state")!,
          code: `code-${i}`,
        }),
      ),
    );
    expect(sessions.map((session) => JSON.parse(session.lastResponse().body).uid)).toEqual([
      "user-0",
      "user-1",
    ]);
    const forms = Object.fromEntries(
      provider.requestsTo("/oauth/token").map(({ form }) => [form.code, form]),
    );
    expect(forms["code-0"]).toHaveProperty("client_assertion");
    expect(forms["code-1"]).not.toHaveProperty("client_assertion");
  });

  it("keeps an empty userinfo body, as Ruby's truthiness does", async () => {
    const strategy = new Auth0(null, "id", "secret", "example.com");
    let requests = 0;
    strategy.accessToken = {
      aref: () => null,
      get: async () => {
        requests++;
        return { parsed: () => "" };
      },
    } as unknown as Auth0["accessToken"];
    expect([await strategy.rawInfo(), await strategy.rawInfo()]).toEqual(["", ""]);
    expect(requests).toBe(1);
  });
});
