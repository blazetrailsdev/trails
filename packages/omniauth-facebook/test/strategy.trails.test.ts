import { createHmac } from "node:crypto";
import { Builder as OmniAuthBuilder, OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder, MockRequest, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProvider } from "../../omniauth-oauth2/test/support/provider.js";
import { Facebook } from "../lib/omniauth-facebook.js";
import "./helper.js";
import { signedRequest } from "./support/signed-request-helpers.js";

type Params = Record<string, unknown>;

const [ID, SECRET] = ["123", "53cr3tz"];
const PROOF = createHmac("sha256", SECRET).update("tok").digest("hex");
const profile = { id: "42", name: "Ada", email: "ada@example.com" };
const payload = { algorithm: "HMAC-SHA256", code: "cookie-code", user_id: "42" };

const cookie = (value: string) => ({ HTTP_COOKIE: `fbsr_${ID}=${value}` });

function setSignedRequest(session: Session, value: string | null): void {
  if (value != null) session.setCookie(`fbsr_${ID}=${value}`);
}

describe("OmniAuth::Strategies::Facebook", () => {
  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;

  const provider = useProvider({
    tokenPath: "/v24.0/oauth/access_token",
    token: { body: { access_token: "tok", token_type: "bearer", expires_in: 5183944 } },
    authorization: "OAuth tok",
    userInfo: { "/v24.0/me": { body: { ...profile, bio: "" } } },
  });

  beforeEach(() => {
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase);
  });

  const options = () => ({ clientOptions: { site: `${provider.site}/v24.0` } });

  const mount = () =>
    new Session(
      new Builder(null, {}, (b) => {
        b.use(Cookie, { secret: SecureRandom.hex(64) });
        b.use(OmniAuthBuilder, {}, (builder: OmniAuthBuilder) => {
          builder.provider("facebook", ID, SECRET, options());
        });
        b.run((async (env: Params) => [
          200,
          {},
          [JSON.stringify(env["omniauth.auth"] ?? null)],
        ]) as unknown as RackApp);
      }).toApp() as RackApp,
    );

  const start = async (session: Session): Promise<URL> => {
    await session.post("/auth/facebook?display=popup");
    return new URL(session.lastResponse().getHeader("Location"));
  };

  const tokenRequests = () => provider.requestsTo(provider.tokenPath).map(({ form }) => form);

  const callback = (value: string | null, query = "", session: Params = {}): Facebook => {
    const strategy = new Facebook(async () => [200, {}, []], ID, SECRET, options());
    strategy.env = MockRequest.envFor(`http://example.org/auth/facebook/callback${query}`, {
      "rack.session": session,
      ...(value == null ? {} : cookie(value)),
    });
    return strategy;
  };

  it("signs in with a code from the dialog", async () => {
    const session = mount();
    const url = await start(session);
    const query = url.searchParams;
    expect(url.origin + url.pathname).toBe("https://www.facebook.com/v24.0/dialog/oauth");
    expect(Object.fromEntries(query)).toMatchObject({
      client_id: ID,
      display: "popup",
      scope: "email",
      redirect_uri: "http://example.org/auth/facebook/callback",
    });

    await session.get("/auth/facebook/callback", { code: "the-code", state: query.get("state") });
    expect(session.lastRequest().env["omniauth.error"]).toBeUndefined();
    expect(JSON.parse(session.lastResponse().body)).toEqual({
      provider: "facebook",
      uid: "42",
      info: { name: "Ada", email: "ada@example.com", image: "https://127.0.0.1/v24.0/42/picture" },
      credentials: { token: "tok", expires: true, expiresAt: expect.any(Number) as number },
      extra: { rawInfo: profile },
    });
    expect(tokenRequests()).toEqual([
      expect.objectContaining({
        code: "the-code",
        redirect_uri: "http://example.org/auth/facebook/callback",
      }),
    ]);
    const [me] = provider.requestsTo("/v24.0/me");
    expect(me.headers.authorization).toBe("OAuth tok");
    expect(me.query).toEqual({ appsecret_proof: PROOF, fields: "name,email" });
  });

  it("signs in with the code of a signed cookie, without a state", async () => {
    const session = mount();
    setSignedRequest(session, signedRequest(payload, SECRET));
    await session.get("/auth/facebook/callback");
    expect(session.lastRequest().env["omniauth.error"]).toBeUndefined();
    expect(JSON.parse(session.lastResponse().body)).toMatchObject({
      uid: "42",
      info: { name: "Ada", email: "ada@example.com" },
    });
    expect(tokenRequests()).toEqual([
      expect.objectContaining({ code: "cookie-code", redirect_uri: "" }),
    ]);
  });

  it("sends the redirect_uri of an abandoned dialog with the code of a cookie", async () => {
    const session = mount();
    await start(session);
    setSignedRequest(session, signedRequest(payload, SECRET));
    await session.get("/auth/facebook/callback");
    expect(session.lastRequest().env["omniauth.error"]).toBeUndefined();
    expect(tokenRequests()).toEqual([
      expect.objectContaining({
        code: "cookie-code",
        redirect_uri: "http://example.org/auth/facebook/callback",
      }),
    ]);
  });

  it("checks the state of a code parameter, whatever the cookie holds", async () => {
    const session = mount();
    await start(session);
    setSignedRequest(session, signedRequest(payload, SECRET));
    for (const params of [{ code: "c" }, { code: "c", state: "wrong" }, { code: "" }]) {
      await session.get("/auth/facebook/callback", params);
      expect(session.lastRequest().env["omniauth.error.type"]).toBe("csrf-detected");
    }
    expect(tokenRequests()).toEqual([]);
  });

  it.each([
    ["no cookie", null, "no-authorization-code"],
    ["an empty cookie", "", "no-authorization-code"],
    ["a cookie signed with another secret", signedRequest(payload, "x"), "no-authorization-code"],
    [
      "a cookie without a code",
      signedRequest({ ...payload, code: null }, SECRET),
      "no-authorization-code",
    ],
    [
      "a cookie with another algorithm",
      signedRequest({ ...payload, algorithm: "none" }, SECRET),
      "unknown-signature-algorithm",
    ],
  ])("fails without a token request for %s", async (_name, value, type) => {
    const session = mount();
    setSignedRequest(session, value);
    await session.get("/auth/facebook/callback");
    expect(session.lastRequest().env["omniauth.error.type"]).toBe(type);
    expect(tokenRequests()).toEqual([]);
  });

  it("fails without a token request for a cookie it cannot parse", async () => {
    const session = mount();
    for (const value of ["abc", "abc.def"]) {
      setSignedRequest(session, value);
      await session.get("/auth/facebook/callback");
      expect(session.lastRequest().env["omniauth.error"]).toBeInstanceOf(Error);
    }
    expect(tokenRequests()).toEqual([]);
  });

  it.each([
    ["succeeds", 200, undefined],
    ["fails", 400, "invalid-credentials"],
  ])("ignores the state until the cookie's callback %s, and no longer", async (_, status, type) => {
    const strategy = callback(signedRequest(payload, SECRET));
    const during: unknown[] = [];
    const reply = (body: object) => () => {
      during.push([strategy.options.providerIgnoresState, strategy.request().params["code"]]);
      return { status, body };
    };
    provider.token = reply({ access_token: "tok" });
    provider.userInfo["/v24.0/me"] = reply(profile);

    await strategy.callbackPhase();
    expect(strategy.env["omniauth.error.type"]).toBe(type);
    expect(during.length).toBe(status === 200 ? 2 : 1);
    expect(during.every((seen) => JSON.stringify(seen) === '[true,"cookie-code"]')).toBe(true);
    expect(strategy.options.providerIgnoresState).toBe(false);
    expect(strategy.options.authorizationCodeFromSignedRequestInCookie).toBe(false);
    expect(strategy.request().params).not.toHaveProperty("code");
    expect(strategy.callbackUrl()).toBe("http://example.org/auth/facebook/callback");
  });

  it("restores the state check when the callback raises", async () => {
    const strategy = callback(signedRequest(payload, SECRET));
    vi.spyOn(strategy, "client").mockImplementation(() => {
      throw new RangeError("boom");
    });
    await expect(strategy.callbackPhase()).rejects.toThrow("boom");
    expect(strategy.options.providerIgnoresState).toBe(false);
    expect(strategy.request().params).not.toHaveProperty("code");
  });

  it("does not change the options of the mounted strategy", async () => {
    const mounted = new Facebook(async () => [200, {}, []], ID, SECRET, options());
    const env = MockRequest.envFor("http://example.org/auth/facebook/callback", {
      "rack.session": {},
      ...cookie(signedRequest(payload, SECRET)),
    });
    await (mounted as unknown as { call(env: Params): Promise<unknown> }).call(env);
    expect(tokenRequests()).toHaveLength(1);
    expect(mounted.options.providerIgnoresState).toBe(false);
    expect(mounted.options.authorizationCodeFromSignedRequestInCookie).toBeNull();
  });

  it("returns the refresh token of a token that does not expire", async () => {
    const strategy = callback(null);
    strategy.accessToken = { token: "tok", refreshToken: "XXX", isExpires: () => false } as never;
    expect(await strategy.credentials()).toEqual({
      token: "tok",
      refreshToken: "XXX",
      expires: false,
    });
  });

  it("resolves from its provider name", () => {
    expect(OmniAuth.strategies()).toContain(Facebook);
    expect(Strategies.Facebook).toBe(Facebook);
    expect(new Facebook(null).options.name).toBe("facebook");
  });
});
