import { createHash } from "node:crypto";
import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OAuth2 } from "../../../lib/omniauth-oauth2.js";
import "../../helper.js";
import { useProvider } from "../../support/provider.js";

class Example extends OAuth2 {
  private _rawInfo?: Record<string, unknown>;

  async rawInfo(): Promise<Record<string, unknown>> {
    return (this._rawInfo ??= (await (await this.accessToken!.get("/me")).parsed()) as Record<
      string,
      unknown
    >);
  }
}

Example.option("name", "example");
Example.uid(async function () {
  return (await this.rawInfo())["id"];
});
Example.info(async function () {
  return { name: (await this.rawInfo())["name"] };
});
Example.extra(async function () {
  return { rawInfo: await this.rawInfo() };
});

class Child extends Example {}

describe("OmniAuth::Strategies::OAuth2", () => {
  let tokenType: string;
  let challenge: string;
  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;

  const provider = useProvider({
    token: ({ form }) => {
      const sent = createHash("sha256").update(form.code_verifier).digest("base64url");
      if (sent !== challenge) return { status: 400, body: { error: "invalid_grant" } };
      return {
        contentType: tokenType,
        body:
          tokenType === "application/json"
            ? { access_token: "tok", token_type: "bearer" }
            : "access_token=tok&token_type=bearer",
      };
    },
    userInfo: { "/me": { body: { id: "42", name: "Ada" } } },
  });
  const grants = () => provider.requestsTo("/oauth/token").map((request) => request.form);

  beforeEach(() => {
    challenge = "";
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase);
  });

  const mount = () =>
    new Session(
      new Builder(null, {}, (b) => {
        b.use(Cookie, { secret: SecureRandom.hex(64) });
        b.use(Example, "abc", "def", { pkce: true, clientOptions: { site: provider.site } });
        b.run((async (env: Record<string, unknown>) => [
          200,
          {},
          [JSON.stringify(env["omniauth.auth"] ?? null)],
        ]) as unknown as RackApp);
      }).toApp() as RackApp,
    );

  async function start(session: Session, path = "/auth/example"): Promise<string> {
    await session.post(path);
    const query = new URL(session.lastResponse().getHeader("Location")).searchParams;
    expect(query.get("code_challenge_method")).toBe("S256");
    challenge = query.get("code_challenge")!;
    return query.get("state")!;
  }

  it.each(["application/json", "application/x-www-form-urlencoded"])(
    "signs in against an HTTP provider with PKCE and a %s token response",
    async (type) => {
      tokenType = type;
      const session = mount();
      const state = await start(session);
      await session.get("/auth/example/callback", { code: "the-code", state });
      expect(session.lastRequest().env["omniauth.error"]).toBeUndefined();
      expect(JSON.parse(session.lastResponse().body)).toMatchObject({
        provider: "example",
        uid: "42",
        info: { name: "Ada" },
        credentials: { token: "tok", expires: false },
        extra: { rawInfo: { id: "42" } },
      });
      expect(grants()).toEqual([
        {
          grant_type: "authorization_code",
          code: "the-code",
          redirect_uri: "http://example.org/auth/example/callback",
          code_verifier: expect.stringMatching(/^[\w-]{43}$/) as string,
        },
      ]);
    },
  );

  it("keeps two sign-ins apart in a cookie session", async () => {
    tokenType = "application/json";
    const session = mount();
    const first = await start(session, "/auth/example?tab=1");
    const firstChallenge = challenge;
    const second = await start(session, "/auth/example?tab=2");
    const secondChallenge = challenge;

    for (const [state, sent] of [
      [first, firstChallenge],
      [second, secondChallenge],
    ]) {
      challenge = sent;
      await session.get("/auth/example/callback", { code: "the-code", state });
      expect(session.lastRequest().env["omniauth.error"]).toBeUndefined();
    }
    expect(grants().map((grant) => grant.redirect_uri)).toEqual([
      "http://example.org/auth/example/callback?tab=1",
      "http://example.org/auth/example/callback?tab=2",
    ]);
  });

  it("fails without a request to the provider when the state is another browser's", async () => {
    tokenType = "application/json";
    const state = await start(mount());
    const session = mount();
    await start(session);
    await session.get("/auth/example/callback", { code: "the-code", state });
    expect(session.lastRequest().env["omniauth.error.type"]).toBe("csrf-detected");
    expect(provider.requests).toEqual([]);
  });

  it("times out when the provider cannot be reached", async () => {
    const session = mount();
    const state = await start(session);
    await provider.close();
    await session.get("/auth/example/callback", { code: "the-code", state });
    expect(session.lastRequest().env["omniauth.error.type"]).toBe("timeout");
  });

  it("resolves from its provider name", () => {
    expect(OmniAuth.Utils.camelize("oauth2")).toBe("OAuth2");
    expect(Strategies.OAuth2).toBe(OAuth2);
  });

  it("registers a subclass of a subclass, with its own options", () => {
    Child.option("name", "child");
    expect(OmniAuth.strategies()).toContain(Child);
    expect(new Example(null).options.name).toBe("example");
    expect(new Child(null).options.name).toBe("child");
    expect(new Child(null, "id", "secret").options.clientSecret).toBe("secret");
  });
});
