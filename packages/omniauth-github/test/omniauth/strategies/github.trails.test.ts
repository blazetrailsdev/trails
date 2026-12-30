import { Builder as OmniAuthBuilder, OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useProvider } from "../../../../omniauth-oauth2/test/support/provider.js";
import { GitHub } from "../../../lib/omniauth-github.js";
import "../../helper.js";

type Params = Record<string, unknown>;

const profile = {
  id: 583231,
  login: "octocat",
  name: "The Octocat",
  email: "public@example.com",
  avatar_url: "https://github.com/images/octocat.gif",
  html_url: "https://github.com/octocat",
  blog: "https://github.blog",
};
const unverified = { email: "primary@example.com", primary: true, verified: false };
const secondary = { email: "secondary@example.com", primary: false, verified: true };
const verified = { email: "octocat@example.com", primary: true, verified: true };

describe("OmniAuth::Strategies::GitHub", () => {
  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;

  const provider = useProvider({
    tokenPath: "/login/oauth/access_token",
    token: {
      contentType: "application/x-www-form-urlencoded",
      body: "access_token=tok&scope=user%3Aemail&token_type=bearer",
    },
    userInfo: {
      "/api/v3/user": { body: profile },
      "/api/v3/user/emails": { body: [unverified, secondary, verified] },
    },
  });

  beforeEach(() => {
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase);
  });

  const mount = (options: Params = {}) =>
    new Session(
      new Builder(null, {}, (b) => {
        b.use(Cookie, { secret: SecureRandom.hex(64) });
        b.use(OmniAuthBuilder, {}, (builder: OmniAuthBuilder) => {
          builder.provider("github", "abc", "def", {
            clientOptions: {
              site: `${provider.site}/api/v3`,
              authorizeUrl: `${provider.site}/login/oauth/authorize`,
              tokenUrl: `${provider.site}/login/oauth/access_token`,
            },
            ...options,
          });
        });
        b.run((async (env: Params) => [
          200,
          {},
          [JSON.stringify(env["omniauth.auth"] ?? null)],
        ]) as unknown as RackApp);
      }).toApp() as RackApp,
    );

  async function start(session: Session, path = "/auth/github", params = {}): Promise<URL> {
    await session.post(path, params);
    return new URL(session.lastResponse().getHeader("Location"));
  }

  async function signIn(options: Params = {}) {
    const session = mount(options);
    const state = (await start(session)).searchParams.get("state");
    await session.get("/auth/github/callback", { code: "the-code", state });
    expect(session.lastRequest().env["omniauth.error"]).toBeUndefined();
    return JSON.parse(session.lastResponse().body) as { info: Params; extra: Params };
  }

  it("signs in against an Enterprise host with the verified primary email", async () => {
    expect(await signIn({ scope: "repo,user:email" })).toEqual({
      provider: "github",
      uid: "583231",
      info: {
        nickname: "octocat",
        email: "octocat@example.com",
        name: "The Octocat",
        image: "https://github.com/images/octocat.gif",
        urls: { GitHub: "https://github.com/octocat", Blog: "https://github.blog" },
      },
      credentials: { token: "tok", expires: false },
      extra: {
        rawInfo: profile,
        allEmails: [unverified, secondary, verified],
        scope: "user:email",
      },
    });
    expect(provider.requests.map(({ path }) => path)).toEqual([
      "/login/oauth/access_token",
      "/api/v3/user",
      "/api/v3/user/emails",
    ]);
  });

  it("sends the access token in the Authorization header only", async () => {
    await signIn({ scope: "user", authTokenParams: { mode: "query" } });
    const requests = provider.requests.slice(1);
    expect(requests).toHaveLength(2);
    for (const { headers, query } of requests) {
      expect(headers.authorization).toBe("Bearer tok");
      expect(query).toEqual({});
    }
  });

  it("does not fall back to the profile's email when no address is primary and verified", async () => {
    provider.userInfo["/api/v3/user/emails"] = { body: [unverified, secondary] };
    expect((await signIn({ scope: "user" })).info.email).toBeNull();
  });

  it("uses the profile's email and requests no others without an email scope", async () => {
    const auth = await signIn({ scope: "repo" });
    expect(auth.info.email).toBe("public@example.com");
    expect(auth.extra.allEmails).toEqual([]);
    expect(provider.requestsTo("/api/v3/user/emails")).toEqual([]);
  });

  it.each([{}, { state: "wrong" }])("refuses a callback with the state %o", async (params) => {
    const session = mount();
    await start(session);
    await session.get("/auth/github/callback", { code: "the-code", ...params });
    expect(session.lastRequest().env["omniauth.error.type"]).toBe("csrf-detected");
    expect(provider.requests).toEqual([]);
  });

  it("takes the scope from the request and leaves its query out of the callback URL", async () => {
    const url = await start(mount({ scope: "user" }), "/auth/github?tab=1", { scope: "repo" });
    expect(url.origin + url.pathname).toBe(`${provider.site}/login/oauth/authorize`);
    expect(url.searchParams.get("scope")).toBe("repo");
    expect(url.searchParams.get("redirect_uri")).toBe("http://example.org/auth/github/callback");
  });

  it("resolves from its provider name", () => {
    expect(OmniAuth.Utils.camelize("github")).toBe("GitHub");
    expect(Strategies.GitHub).toBe(GitHub);
    expect(new GitHub(null).name()).toBe("github");
  });
});
