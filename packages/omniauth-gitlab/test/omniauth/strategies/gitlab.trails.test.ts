import { Builder as OmniAuthBuilder, OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  requests,
  stubRequest,
  useWebMock,
} from "../../../../omniauth-oauth2/test/support/webmock.js";
import { GitLab } from "../../../lib/omniauth-gitlab.js";
import "../../helper.js";

const JSON_TYPE = { "Content-Type": "application/json" };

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

function stubGitlab(site: string): void {
  stubRequest("POST", `${site}/oauth/token`, {
    body: '{"access_token":"tok","token_type":"bearer"}',
    headers: JSON_TYPE,
  });
  stubRequest("GET", `${site}/api/v4/user`, {
    body: '{"id":42,"name":"Ada","username":"ada","email":"ada@example.com","avatar_url":"https://example.com/a.png"}',
    headers: JSON_TYPE,
  });
}

describe("OmniAuth::Strategies::GitLab", () => {
  let validationPhase: unknown;

  useWebMock();

  beforeEach(() => {
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase as never);
  });

  it("resolves from its provider name", () => {
    expect(OmniAuth.Utils.camelize("gitlab")).toBe("GitLab");
    expect(Strategies.GitLab).toBe(GitLab);
  });

  it.each([
    ["the default site", undefined, "https://gitlab.com"],
    ["a self-hosted site", "https://git.example.com", "https://git.example.com"],
    ["a site under a path", "https://example.com/gitlab", "https://example.com/gitlab"],
    [
      "a site under a path with a slash",
      "https://example.com/gitlab/",
      "https://example.com/gitlab",
    ],
  ])("sends every request to %s", async (_name, site, base) => {
    stubGitlab(base);
    const session = mount(site === undefined ? {} : { clientOptions: { site } });
    const authorize = await start(session);
    expect(`${authorize.origin}${authorize.pathname}`).toBe(`${base}/oauth/authorize`);
    expect(authorize.searchParams.get("client_id")).toBe("key");
    await finish(session, { state: authorize.searchParams.get("state")! });
    expect(session.lastRequest().env["omniauth.error"]).toBeUndefined();
    expect(JSON.parse(session.lastResponse().body)).toMatchObject({
      provider: "gitlab",
      uid: "42",
      info: {
        name: "Ada",
        username: "ada",
        email: "ada@example.com",
        image: "https://example.com/a.png",
      },
      credentials: { token: "tok", expires: false },
      extra: { rawInfo: { id: 42, avatar_url: "https://example.com/a.png" } },
    });
    const [profile, ...rest] = requests(`${new URL(base).pathname.replace(/\/$/, "")}/api/v4/user`);
    expect(profile.headers.authorization).toBe("Bearer tok");
    expect(rest).toEqual([]);
  });

  it("sends redirectUrl in the authorize and the token request", async () => {
    stubGitlab("https://gitlab.com");
    const redirectUrl = "https://proxy.example.com/auth/gitlab/callback";
    const session = mount({ redirectUrl });
    const { searchParams } = await start(session);
    expect(searchParams.get("redirect_uri")).toBe(redirectUrl);
    await finish(session, { state: searchParams.get("state")! });
    const [token] = requests("/oauth/token");
    expect(new URLSearchParams(token.body).get("redirect_uri")).toBe(redirectUrl);
  });

  it.each([
    ["missing", {}],
    ["wrong", { state: "forged" }],
  ])("fails without a token request when the state is %s", async (_name, params) => {
    stubGitlab("https://gitlab.com");
    const session = mount();
    await start(session);
    await finish(session, params);
    expect(session.lastRequest().env["omniauth.error.type"]).toBe("csrf-detected");
    expect(requests("/oauth/token")).toEqual([]);
  });
});
