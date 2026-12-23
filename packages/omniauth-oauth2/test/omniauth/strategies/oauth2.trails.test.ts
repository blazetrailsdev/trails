import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import { Builder, type RackApp } from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { Session } from "@blazetrails/rack-test";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { OAuth2 } from "../../../lib/omniauth-oauth2.js";
import "../../helper.js";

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
  let server: Server;
  let site: string;
  let tokenType: string;
  let challenge: string;
  let grants: Record<string, string>[];
  let validationPhase: unknown;

  beforeEach(async () => {
    challenge = "";
    grants = [];
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += String(chunk)));
      req.on("end", () => {
        if (req.url === "/oauth/token") {
          const grant = Object.fromEntries(new URLSearchParams(body));
          grants.push(grant);
          const sent = createHash("sha256").update(grant.code_verifier).digest("base64url");
          if (sent !== challenge) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end('{"error":"invalid_grant"}');
            return;
          }
          res.writeHead(200, { "Content-Type": tokenType });
          res.end(
            tokenType === "application/json"
              ? '{"access_token":"tok","token_type":"bearer"}'
              : "access_token=tok&token_type=bearer",
          );
        } else if (req.headers.authorization === "Bearer tok") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end('{"id":"42","name":"Ada"}');
        } else {
          res.writeHead(401).end();
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
  });

  afterEach(async () => {
    OmniAuth.config().setRequestValidationPhase(validationPhase as never);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const mount = () =>
    new Session(
      new Builder(null, {}, (b) => {
        b.use(Cookie, { secret: SecureRandom.hex(64) });
        b.use(Example, "abc", "def", { pkce: true, clientOptions: { site } });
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
      expect(grants).toEqual([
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
    expect(grants.map((grant) => grant.redirect_uri)).toEqual([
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
    expect(grants).toEqual([]);
  });

  it("times out when the provider cannot be reached", async () => {
    const session = mount();
    const state = await start(session);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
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
