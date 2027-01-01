import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Builder as OmniAuthBuilder, OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { KeyError } from "@blazetrails/ruby-compat/key-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useProvider,
  type ProviderRequest,
} from "../../../../../omniauth-oauth2/test/support/provider.js";
import { JWK, KidNotFound } from "../../../../lib/json-jwt/jwk.js";
import { UnexpectedAlgorithm, VerificationFailed } from "../../../../lib/json-jwt/jwt.js";
import { OpenIDConnect } from "../../../../lib/omniauth-openid-connect.js";
import { Exception } from "../../../../lib/openid-connect/exception.js";
import {
  ExpiredToken,
  InvalidAudience,
  InvalidIssuer,
  InvalidNonce,
} from "../../../../lib/openid-connect/id-token.js";
import { rsaKey, sign, signUnchecked } from "../../../strategy-test-case.js";
import "../../../test-helper.js";

type Params = Record<string, unknown>;

const DISCOVERY = "/.well-known/openid-configuration";
const SECRET = "the-client-secret-that-hs256-needs-to-be-long";
const now = () => Math.floor(Date.now() / 1000);
const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");
const kid = (key: unknown) => new JWK(key).kid as string;
const publicJwk = (key: unknown) => new JWK(key).params;
const segment = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

describe("OmniAuth::Strategies::OpenIDConnect", () => {
  const provider = useProvider({
    tokenPath: "/token",
    userInfo: {
      "/userinfo": { body: { sub: "1", name: "Ada", email: "ada@example.com" } },
    },
  });

  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;
  let appCalls: number;
  let signingKey: ReturnType<typeof rsaKey>;

  const discoveryDocument = (): Params => ({
    issuer: provider.site,
    authorization_endpoint: `${provider.site}/authorize`,
    token_endpoint: `${provider.site}/token`,
    userinfo_endpoint: `${provider.site}/userinfo`,
    jwks_uri: `${provider.site}/jwks`,
    end_session_endpoint: `${provider.site}/logout`,
    response_types_supported: ["code"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["RS256"],
  });

  beforeEach(() => {
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
    appCalls = 0;
    signingKey = rsaKey(0);
    provider.unauthenticated[DISCOVERY] = () => ({ body: discoveryDocument() });
    provider.unauthenticated["/jwks"] = () => ({ body: { keys: [publicJwk(signingKey)] } });
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase);
    vi.restoreAllMocks();
  });

  const mount = ({ clientOptions, ...options }: Params = {}) =>
    new Session(
      new Builder(null, {}, (b) => {
        b.use(Cookie, { secret: SecureRandom.hex(64) });
        b.use(OmniAuthBuilder, {}, (builder: OmniAuthBuilder) => {
          builder.provider("openid_connect", {
            issuer: provider.site,
            discovery: true,
            ...options,
            clientOptions: {
              identifier: "client",
              secret: SECRET,
              redirectUri: "http://example.org/auth/openid_connect/callback",
              ...(clientOptions as Params),
            },
          });
        });
        b.run((async (env: Record<string, unknown>) => {
          appCalls++;
          return [200, {}, [JSON.stringify(env["omniauth.auth"] ?? null)]];
        }) as unknown as RackApp);
      }).toApp() as RackApp,
    );

  const manual = (overrides: Params = {}): Params => {
    const { hostname, port } = new URL(provider.site);
    return {
      discovery: false,
      ...overrides,
      clientOptions: {
        scheme: "http",
        host: hostname,
        port,
        jwksUri: `${provider.site}/jwks`,
        ...(overrides["clientOptions"] as Params),
      },
    };
  };

  const start = async (session: Session, params: Record<string, string> = {}) => {
    await session.post("/auth/openid_connect", params);
    const url = new URL(session.lastResponse().getHeader("Location"));
    return { url, query: Object.fromEntries(url.searchParams) as Record<string, string> };
  };
  const callback = (session: Session, params: Record<string, string>) =>
    session.get("/auth/openid_connect/callback", params);

  const claims = (nonce: string | undefined, overrides: Params = {}): Params => ({
    iss: provider.site,
    sub: "1",
    aud: "client",
    exp: now() + 60,
    iat: now(),
    nonce,
    name: "Ada",
    email: "ada@example.com",
    ...overrides,
  });
  const idToken = (nonce: string, overrides: Params = {}) =>
    sign(claims(nonce, overrides), signingKey, "RS256", { kid: kid(signingKey) });

  type Forge = (nonce: string) => string;

  const signInWithCode = async (
    session: Session,
    forge: Forge | null = (nonce) => idToken(nonce),
    params: Record<string, string> = {},
  ) => {
    const { query } = await start(session);
    provider.token = {
      body: {
        access_token: "tok",
        token_type: "Bearer",
        refresh_token: "ref",
        expires_in: 3600,
        ...(forge && { id_token: forge(query["nonce"]) }),
      },
    };
    await callback(session, { code: "the-code", state: query["state"], ...params });
    return query;
  };
  const signInWithIdToken = async (
    session: Session,
    forge: Forge = (nonce) => idToken(nonce),
    params: Record<string, string> = {},
  ) => {
    const { query } = await start(session);
    await callback(session, { id_token: forge(query["nonce"]), state: query["state"], ...params });
    return query;
  };
  const FLOWS = [
    ["code", signInWithCode],
    ["id_token", signInWithIdToken],
  ] as const;

  const lastEnv = (session: Session) => session.lastRequest().env as Params;
  const auth = (session: Session): Record<string, Params> & { uid: string } => {
    expect(lastEnv(session)["omniauth.error"]).toBeUndefined();
    expect(session.lastResponse().status).toBe(200);
    expect(appCalls).toBe(1);
    return JSON.parse(session.lastResponse().body);
  };
  const expectRejected = (
    session: Session,
    type: string | null,
    klass: abstract new (...args: never[]) => unknown = Error,
  ) => {
    const env = lastEnv(session);
    expect(env["omniauth.auth"]).toBeUndefined();
    expect(appCalls).toBe(0);
    expect(session.lastResponse().status).toBe(302);
    expect(session.lastResponse().getHeader("Location")).toContain("/auth/failure?message=");
    expect(env["omniauth.error"]).toBeInstanceOf(klass);
    if (type != null) expect(env["omniauth.error.type"]).toBe(type);
  };

  it("is found by its name", () => {
    expect(Strategies.OpenIDConnect).toBe(OpenIDConnect);
    expect(OmniAuth.Utils.camelize("openid_connect")).toBe("OpenIDConnect");
  });

  describe("request phase", () => {
    it("redirects to the configured authorize URL", async () => {
      const { url, query } = await start(mount(manual()));
      expect(url.origin + url.pathname).toBe(`${provider.site}/authorize`);
      expect(query).toEqual({
        client_id: "client",
        nonce: expect.stringMatching(/^\w{32}$/),
        redirect_uri: "http://example.org/auth/openid_connect/callback",
        response_type: "code",
        scope: "openid",
        state: expect.stringMatching(/^\w{32}$/),
      });
      expect(provider.requests).toEqual([]);
    });

    it("makes a fresh state and nonce for each request", async () => {
      const session = mount();
      const [a, b] = [(await start(session)).query, (await start(session)).query];
      expect(a["state"]).not.toBe(b["state"]);
      expect(a["nonce"]).not.toBe(b["nonce"]);
    });

    it("awaits a state callback, with and without the env", async () => {
      for (const [state, expected] of [
        [async () => "mine", "mine"],
        [async (env: Params) => `mine${String(env["PATH_INFO"])}`, "mine/auth/openid_connect"],
      ] as const) {
        appCalls = 0;
        const session = mount({ state });
        expect((await signInWithCode(session))["state"]).toBe(expected);
        expect(auth(session).uid).toBe("1");
      }
    });

    it("sends and stores no nonce with sendNonce false", async () => {
      const session = mount({ sendNonce: false, allowAuthorizeParams: ["nonce"] });
      const { query } = await start(session, { nonce: "mine" });
      expect(query).not.toHaveProperty("nonce");
      await signInWithCode(session, () => sign(claims(undefined), signingKey, "RS256"));
      expect(auth(session).uid).toBe("1");
    });

    it("sends no challenge unless pkce is on, and never the verifier", async () => {
      expect((await start(mount())).query).not.toHaveProperty("code_challenge");

      const session = mount({ pkce: true, pkceVerifier: async () => "my-verifier" });
      const { url, query } = await start(session);
      expect(query).toMatchObject({
        code_challenge: s256("my-verifier"),
        code_challenge_method: "S256",
      });
      expect(url.href).not.toContain("my-verifier");
    });

    it("awaits a custom challenge", async () => {
      const pkceOptions = {
        codeChallenge: async (verifier: string) => `<${verifier}>`,
        codeChallengeMethod: "mine",
      };
      const { query } = await start(mount({ pkce: true, pkceVerifier: () => "v", pkceOptions }));
      expect(query).toMatchObject({ code_challenge: "<v>", code_challenge_method: "mine" });
    });

    it("forwards only the parameters allowAuthorizeParams names, and replaces none", async () => {
      const session = mount({
        allowAuthorizeParams: ["state", "nonce", "scope", "response_type", "resource", "logo"],
        extraAuthorizeParams: { resource: "fixed" },
      });
      const forged = {
        state: "x",
        nonce: "x",
        scope: "x",
        response_type: "x",
        resource: "x",
        logo: "l",
        other: "x",
      };
      const { query } = await start(session, forged);
      expect(query).toMatchObject({
        scope: "openid",
        response_type: "code",
        resource: "fixed",
        logo: "l",
      });
      expect(query["state"]).toHaveLength(32);
      expect(query["nonce"]).toHaveLength(32);
      expect(query).not.toHaveProperty("other");
    });

    it("discovers the endpoints once per request, and again after a failure", async () => {
      const session = mount();
      await start(session);
      expect(provider.requestsTo(DISCOVERY)).toHaveLength(1);

      const strategy = new OpenIDConnect(null, { issuer: provider.site, discovery: true });
      provider.unauthenticated[DISCOVERY] = { status: 500, body: "" };
      await expect(strategy.config()).rejects.toThrow();
      provider.unauthenticated[DISCOVERY] = { body: discoveryDocument() };
      const [a, b] = await Promise.all([strategy.config(), strategy.config()]);
      expect(a).toBe(b);
      expect(provider.requestsTo(DISCOVERY)).toHaveLength(3);
    });

    it("ignores display, maxAge, uiLocales and idTokenHint, as the gem does", async () => {
      const options = { display: "popup", maxAge: 1, uiLocales: "en", idTokenHint: "x" };
      const { query } = await start(mount(options));
      expect(Object.keys(query).sort()).toEqual([
        "client_id",
        "nonce",
        "redirect_uri",
        "response_type",
        "scope",
        "state",
      ]);
    });
  });

  describe("logout", () => {
    it("redirects to the discovered endpoint", async () => {
      const session = mount({ postLogoutRedirectUri: "http://example.org/bye" });
      await session.get("/auth/openid_connect/logout");
      expect(session.lastResponse().getHeader("Location")).toBe(
        `${provider.site}/logout?post_logout_redirect_uri=http%3A%2F%2Fexample.org%2Fbye`,
      );
      expect(appCalls).toBe(0);
    });

    it("passes the request to the app when there is no valid endpoint", async () => {
      for (const endSessionEndpoint of [null, "/logout"]) {
        await mount(manual({ clientOptions: { endSessionEndpoint } })).get(
          "/auth/openid_connect/logout",
        );
      }
      expect(appCalls).toBe(2);
    });
  });

  describe("sign-in", () => {
    it("with code", async () => {
      const session = mount();
      await signInWithCode(session);
      expect(auth(session)).toMatchObject({
        provider: "openid_connect",
        uid: "1",
        info: { name: "Ada", email: "ada@example.com" },
        credentials: { token: "tok", refreshToken: "ref", expiresIn: 3600 },
        extra: { rawInfo: { sub: "1", iss: provider.site } },
      });
      expect(provider.requestsTo("/token")).toHaveLength(1);
      expect(provider.requestsTo("/userinfo")).toHaveLength(1);
    });

    it("with code, without discovery", async () => {
      const session = mount(manual());
      await signInWithCode(session);
      expect(auth(session).uid).toBe("1");
      expect(provider.requestsTo(DISCOVERY)).toEqual([]);
    });

    it("with code and PKCE", async () => {
      const session = mount({ pkce: true });
      const { query } = await start(session);
      provider.token = ({ form }: ProviderRequest) =>
        s256(form["code_verifier"]) === query["code_challenge"]
          ? {
              body: {
                access_token: "tok",
                token_type: "Bearer",
                id_token: idToken(query["nonce"]),
              },
            }
          : { status: 400, body: { error: "invalid_grant" } };
      await callback(session, { code: "the-code", state: query["state"] });
      expect(auth(session).uid).toBe("1");
    });

    it("with id_token", async () => {
      const session = mount({ responseType: "id_token" });
      await signInWithIdToken(session);
      expect(auth(session)).toMatchObject({
        uid: "1",
        info: { name: "Ada", email: "ada@example.com" },
        extra: { rawInfo: { sub: "1" } },
      });
      expect(provider.requestsTo("/token")).toEqual([]);
    });

    it("with code and no ID token in the response", async () => {
      const session = mount();
      await signInWithCode(session, null);
      expect(auth(session).uid).toBe("1");
    });
  });

  describe("state", () => {
    it.each(FLOWS)("rejects a wrong, missing or reused one (%s)", async (responseType, signIn) => {
      for (const state of ["wrong", ""]) {
        const session = mount({ responseType });
        await signIn(session, undefined, { state });
        expectRejected(session, "csrf-detected");
      }
      const session = mount({ responseType });
      const query = await signIn(session);
      expect(auth(session).uid).toBe("1");
      appCalls = 0;
      await callback(session, {
        code: "the-code",
        id_token: idToken(query["nonce"]),
        state: query["state"],
      });
      expectRejected(session, "csrf-detected");
    });

    it("still rejects a wrong one with requireState false", async () => {
      const session = mount({ requireState: false });
      await signInWithCode(session, undefined, { state: "wrong" });
      expectRejected(session, "csrf-detected");
    });

    it("fails with the provider's error", async () => {
      const session = mount();
      const { query } = await start(session);
      await callback(session, { error: "access_denied", state: query["state"] });
      expectRejected(session, "access_denied");
    });
  });

  describe("nonce", () => {
    it.each(FLOWS)("rejects a wrong, missing or reused one (%s)", async (responseType, signIn) => {
      const session = mount({ responseType });
      const first = await signIn(session);
      appCalls = 0;
      for (const nonce of [first["nonce"], "wrong", undefined]) {
        await signIn(session, () => idToken(nonce as string));
        expectRejected(session, "Invalid ID Token: Nonce does not match", InvalidNonce);
      }
    });

    it.each(FLOWS)("does not let a parameter replace it (%s)", async (responseType, signIn) => {
      const session = mount({ responseType });
      await signIn(session, () => idToken("mine"), { nonce: "mine" });
      expectRejected(session, null, InvalidNonce);
    });

    it("uses the parameter when the session has none, as the gem does", async () => {
      const session = mount({ responseType: "id_token", sendNonce: false });
      await signInWithIdToken(session, () => idToken("mine"), { nonce: "mine" });
      expect(auth(session).uid).toBe("1");
    });
  });

  describe("PKCE", () => {
    it("sends the stored verifier once", async () => {
      const session = mount({ pkce: true, pkceVerifier: () => "v", requireState: false });
      await signInWithCode(session);
      expect(provider.requestsTo("/token")[0].form["code_verifier"]).toBe("v");
      await callback(session, { code: "the-code" });
      expect(provider.requestsTo("/token")[1].form).not.toHaveProperty("code_verifier");
    });

    it("fails with the provider's error code for a wrong verifier", async () => {
      const session = mount({ pkce: true });
      const { query } = await start(session);
      provider.token = { status: 400, body: { error: "invalid_grant" } };
      await callback(session, { code: "the-code", state: query["state"], code_verifier: "wrong" });
      expectRejected(session, "invalid_grant");
      expect(provider.requestsTo("/token")[0].form["code_verifier"]).toBe("wrong");
    });
  });

  describe("ID token", () => {
    const none = (alg: string) => (nonce: string) =>
      `${segment({ alg })}.${segment(claims(nonce))}.`;
    const FORGED: [string, Forge, string | null, abstract new (...args: never[]) => unknown][] = [
      [
        "a bad signature",
        (nonce) => sign(claims(nonce), rsaKey(1), "RS256", { kid: kid(rsaKey(0)) }),
        null,
        VerificationFailed,
      ],
      [
        "an edited payload",
        (nonce) => {
          const [header, , signature] = idToken(nonce).split(".");
          return `${header}.${segment(claims(nonce, { sub: "2" }))}.${signature}`;
        },
        null,
        VerificationFailed,
      ],
      ["another issuer", (nonce) => idToken(nonce, { iss: "https://x.test" }), null, InvalidIssuer],
      ["another audience", (nonce) => idToken(nonce, { aud: "x" }), null, InvalidAudience],
      ["an expired token", (nonce) => idToken(nonce, { exp: now() - 1 }), null, ExpiredToken],
      ["alg none", none("none"), "invalid-jwt-algorithm", OpenIDConnect.CallbackError],
      ["alg None", none("None"), null, UnexpectedAlgorithm],
      [
        "an HMAC token signed with the public key",
        (nonce) =>
          signUnchecked(claims(nonce), rsaKey(0).publicKey.toPem(), { kid: kid(rsaKey(0)) }),
        null,
        VerificationFailed,
      ],
      [
        "an unknown kid",
        (nonce) => sign(claims(nonce), rsaKey(0), "RS256", { kid: "gone" }),
        null,
        KidNotFound,
      ],
      [
        "no kid and no key that fits",
        (nonce) => sign(claims(nonce), rsaKey(1), "RS256"),
        null,
        KidNotFound,
      ],
      ["something else", () => "a.b", null, Error],
    ];

    for (const [responseType, signIn] of FLOWS) {
      it.each(FORGED)(`rejects %s (${responseType})`, async (_name, forge, type, klass) => {
        const session = mount({ responseType });
        await signIn(session, forge);
        expectRejected(session, type, klass);
      });
    }

    it.each(FLOWS)(
      "rejects an HMAC token when there is no secret (%s)",
      async (responseType, signIn) => {
        const session = mount({ responseType, clientOptions: { secret: null } });
        await signIn(session, (nonce) => sign(claims(nonce), SECRET, "HS256"));
        expectRejected(session, "invalid-jwt-key", OpenIDConnect.CallbackError);
      },
    );

    it.each(FLOWS)(
      "checks the audience option in place of the client id (%s)",
      async (responseType, signIn) => {
        const clientOptions = { audience: "api" };
        const session = mount({ responseType, clientOptions });
        await signIn(session);
        expectRejected(session, null, InvalidAudience);
        await signIn(session, (nonce) => idToken(nonce, { aud: "api" }));
        expect(auth(session).uid).toBe("1");
      },
    );

    it.each(FLOWS)(
      "accepts only the algorithm clientSigningAlg names (%s)",
      async (responseType, signIn) => {
        const session = mount({ responseType, clientSigningAlg: "RS256" });
        await signIn(session, (nonce) => sign(claims(nonce), SECRET, "HS256"));
        expectRejected(session, "invalid-jwt-algorithm", OpenIDConnect.CallbackError);
        await signIn(session);
        expect(auth(session).uid).toBe("1");
      },
    );

    it.each(FLOWS)(
      "checks an HMAC token with the secret, or jwtSecretBase64 before it (%s)",
      async (responseType, signIn) => {
        const hmac = (secret: string) => (nonce: string) => sign(claims(nonce), secret, "HS256");
        let session = mount({ responseType });
        await signIn(session, hmac(SECRET));
        expect(auth(session).uid).toBe("1");

        appCalls = 0;
        const other = SECRET.toUpperCase();
        session = mount({ responseType, jwtSecretBase64: Buffer.from(other).toString("base64") });
        await signIn(session, hmac(SECRET));
        expectRejected(session, null, VerificationFailed);
        await signIn(session, hmac(other));
        expect(auth(session).uid).toBe("1");
      },
    );
  });

  describe("keys", () => {
    const signedBy = (index: number, header?: Params) => (nonce: string) =>
      sign(claims(nonce), rsaKey(index), "RS256", header);

    it.each(FLOWS)(
      "come from a configured key or set, before jwksUri (%s)",
      async (responseType, signIn) => {
        for (const clientJwkSigningKey of [
          publicJwk(rsaKey(1)),
          JSON.stringify(publicJwk(rsaKey(1))),
          { keys: [publicJwk(rsaKey(2)), publicJwk(rsaKey(1))] },
        ]) {
          appCalls = 0;
          const session = mount(manual({ responseType, clientJwkSigningKey }));
          await signIn(session, signedBy(0));
          expectRejected(session, null);
          await signIn(session, signedBy(1));
          expect(auth(session).uid).toBe("1");
        }
        expect(provider.requestsTo("/jwks")).toEqual([]);
      },
    );

    it.each(FLOWS)(
      "come from discovery before a configured one (%s)",
      async (responseType, signIn) => {
        const session = mount({ responseType, clientJwkSigningKey: publicJwk(rsaKey(1)) });
        await signIn(session, signedBy(1));
        expectRejected(session, null);
        await signIn(session, signedBy(0));
        expect(auth(session).uid).toBe("1");
      },
    );

    it.each(FLOWS)("come from a certificate (%s)", async (responseType, signIn) => {
      const clientX509SigningKey = readFileSync(
        new URL("../../../fixtures/test.crt", import.meta.url),
        "utf8",
      );
      const session = mount(manual({ responseType, clientX509SigningKey }));
      await signIn(session, signedBy(0));
      expectRejected(session, null, VerificationFailed);
      expect(provider.requestsTo("/jwks")).toEqual([]);
    });

    it.each(FLOWS)(
      "fail with invalid-jwt-key when there is none (%s)",
      async (responseType, signIn) => {
        const session = mount(manual({ responseType, clientOptions: { jwksUri: null } }));
        await signIn(session);
        expectRejected(session, "invalid-jwt-key", OpenIDConnect.CallbackError);
      },
    );

    it("are tried one by one when the token has no kid", async () => {
      provider.unauthenticated["/jwks"] = {
        body: { keys: [{ kty: "OKP" }, publicJwk(rsaKey(1)), publicJwk(rsaKey(0))] },
      };
      const session = mount();
      await signInWithCode(session, signedBy(0));
      expect(auth(session).uid).toBe("1");
    });

    it("may change without a restart", async () => {
      const session = mount();
      await signInWithCode(session);
      expect(auth(session).uid).toBe("1");
      appCalls = 0;
      signingKey = rsaKey(1);
      await signInWithCode(session);
      expect(auth(session).uid).toBe("1");
    });
  });

  describe("user info", () => {
    it("gives the sub as the uid when the uidField claim is false or missing, as the gem does", async () => {
      for (const claims of [{ staff_id: false }, {}]) {
        provider.userInfo["/userinfo"] = { body: { sub: "1", ...claims } };
        appCalls = 0;
        const session = mount({ uidField: "staff_id" });
        await signInWithCode(session);
        expect(auth(session).uid).toBe("1");
      }
    });

    it("fails when its sub is not the ID token's", async () => {
      provider.userInfo["/userinfo"] = { body: { sub: "2", email: "mallory@example.com" } };
      const session = mount();
      await signInWithCode(session);
      expectRejected(session, null, Exception);
    });
  });

  describe("response type", () => {
    it("fails with missing-code or missing-id-token", async () => {
      for (const [responseType, type] of [
        ["code", "missing-code"],
        ["id_token", "missing-id-token"],
      ]) {
        const session = mount({ responseType });
        const { query } = await start(session);
        await callback(session, { state: query["state"] });
        expectRejected(session, type);
      }
    });

    it("supports nothing but code and id_token", async () => {
      for (const responseType of ["token", "code id_token", ["code", "id_token"], "toString"]) {
        const session = mount({ responseType });
        const { query } = await start(session);
        const token = idToken(query["nonce"]);
        await callback(session, {
          state: query["state"],
          code: "c",
          id_token: token,
          token,
          [String(responseType)]: token,
        });
        expectRejected(session, null, KeyError);
      }
    });
  });

  describe("transport", () => {
    it("fails with timeout", async () => {
      const session = mount(manual());
      const { query } = await start(session);
      vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("late", "TimeoutError"));
      await callback(session, { code: "the-code", state: query["state"] });
      expectRejected(session, "timeout");
    });

    it("fails with failed-to-connect", async () => {
      const session = mount(manual());
      const { query } = await start(session);
      await provider.close();
      await callback(session, { code: "the-code", state: query["state"] });
      expectRejected(session, "failed-to-connect");
    });
  });
});
