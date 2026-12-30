import { Builder as OmniAuthBuilder, OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useProvider } from "../../../../omniauth-oauth2/test/support/provider.js";
import {
  requests,
  stubRequest,
  useWebMock,
} from "../../../../omniauth-oauth2/test/support/webmock.js";
import { GitLab } from "../../../lib/omniauth-gitlab.js";
import "../../helper.js";

const token = { access_token: "tok", token_type: "bearer" };
const profile = {
  id: 42,
  name: "Ada",
  username: "ada",
  email: "ada@example.com",
  avatar_url: "https://example.com/a.png",
  state: "active",
};
const auth = {
  provider: "gitlab",
  uid: "42",
  info: {
    name: "Ada",
    username: "ada",
    email: "ada@example.com",
    image: "https://example.com/a.png",
  },
  credentials: { token: "tok", expires: false },
  extra: { rawInfo: profile },
};

const mount = (options: Record<string, unknown> = {}) =>
  new Session(
    new Builder(null, {}, (b) => {
      b.use(Cookie, { secret: SecureRandom.hex(64) });
      b.use(OmniAuthBuilder, {}, (builder: OmniAuthBuilder) => {
        builder.provider("gitlab", "key", "secret", options);
      });
      b.run((async (env: Record<string, unknown>) => [
        200,
        {},
        [JSON.stringify(env["omniauth.auth"] ?? null)],
      ]) as unknown as RackApp);
    }).toApp() as RackApp,
  );

async function start(session: Session): Promise<URL> {
  await session.post("/auth/gitlab");
  return new URL(session.lastResponse().getHeader("Location"));
}

const finish = (session: Session, params: Record<string, string>) =>
  session.get("/auth/gitlab/callback", { code: "the-code", ...params });

async function signIn(session: Session): Promise<URL> {
  const authorize = await start(session);
  await finish(session, { state: authorize.searchParams.get("state")! });
  expect(session.lastRequest().env["omniauth.error"]).toBeUndefined();
  expect(JSON.parse(session.lastResponse().body)).toEqual(auth);
  return authorize;
}

describe("OmniAuth::Strategies::GitLab", () => {
  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;

  beforeEach(() => {
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase);
  });

  it("resolves from its provider name", () => {
    expect(OmniAuth.Utils.camelize("gitlab")).toBe("GitLab");
    expect(Strategies.GitLab).toBe(GitLab);
  });

  describe("on gitlab.com", () => {
    useWebMock();

    it("signs in without a site option", async () => {
      const headers = { "Content-Type": "application/json" };
      stubRequest("POST", "https://gitlab.com/oauth/token", {
        body: JSON.stringify(token),
        headers,
      });
      stubRequest("GET", "https://gitlab.com/api/v4/user", {
        body: JSON.stringify(profile),
        headers,
      });
      const authorize = await signIn(mount());
      expect(authorize.origin + authorize.pathname).toBe("https://gitlab.com/oauth/authorize");
      expect(requests("/oauth/token")).toHaveLength(1);
      expect(requests("/api/v4/user")).toHaveLength(1);
    });
  });

  describe("on a self-hosted server", () => {
    const provider = useProvider({
      token: { body: token },
      userInfo: { "/api/v4/user": { body: profile } },
    });

    it.each([
      ["at the root", "", ""],
      ["under a path", "/gitlab", "/gitlab"],
      ["under a path with a trailing slash", "/gitlab/", "/gitlab"],
    ])("signs in %s", async (_name, path, base) => {
      provider.tokenPath = `${base}/oauth/token`;
      provider.userInfo = { [`${base}/api/v4/user`]: { body: profile } };
      const authorize = await signIn(mount({ clientOptions: { site: provider.site + path } }));
      expect(authorize.origin + authorize.pathname).toBe(`${provider.site}${base}/oauth/authorize`);
      expect(authorize.searchParams.get("client_id")).toBe("key");
      expect(provider.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
        `POST ${base}/oauth/token`,
        `GET ${base}/api/v4/user`,
      ]);
      const [exchange, user] = provider.requests;
      expect(exchange.form).toMatchObject({ grant_type: "authorization_code", code: "the-code" });
      expect(user.headers.authorization).toBe("Bearer tok");
      expect(user.query).toEqual({});
    });

    it("sends redirectUrl in the authorize and the token request", async () => {
      const redirectUrl = "https://proxy.example.com/auth/gitlab/callback";
      const { searchParams } = await signIn(
        mount({ clientOptions: { site: provider.site }, redirectUrl }),
      );
      expect(searchParams.get("redirect_uri")).toBe(redirectUrl);
      expect(provider.requestsTo("/oauth/token")[0].form.redirect_uri).toBe(redirectUrl);
    });

    it.each([
      ["missing", {}],
      ["wrong", { state: "forged" }],
    ])("fails without a token request when the state is %s", async (_name, params) => {
      const session = mount({ clientOptions: { site: provider.site } });
      await start(session);
      await finish(session, params);
      expect(session.lastRequest().env["omniauth.error.type"]).toBe("csrf-detected");
      expect(provider.requests).toEqual([]);
    });
  });
});
