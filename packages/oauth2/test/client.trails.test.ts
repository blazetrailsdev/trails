import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { afterEach, describe, expect, it } from "vitest";
import { OAuth2 } from "../lib/oauth2.js";

type Handler = (req: IncomingMessage, res: ServerResponse, body: string) => void;

const servers: Server[] = [];

async function listen(handler: Handler): Promise<string> {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += String(chunk)));
    req.on("end", () => handler(req, res, body));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map(close));
  (OAuth2 as { OAUTH_DEBUG: boolean }).OAUTH_DEBUG = false;
});

describe("OAuth2::Client over fetch", () => {
  it("raises ConnectionError when the connection is refused", async () => {
    const site = await listen(() => {});
    await close(servers.pop()!);
    await expect(new OAuth2.Client("abc", "def", { site }).request("get", "/")).rejects.toThrow(
      OAuth2.ConnectionError,
    );
  });

  it("raises TimeoutError when no response arrives in time", async () => {
    const site = await listen(() => {});
    const client = new OAuth2.Client("abc", "def", {
      site,
      connectionOpts: { request: { timeout: 0.05 } },
    });
    await expect(client.request("get", "/")).rejects.toThrow(OAuth2.TimeoutError);
  });

  it.each([
    ["JSON", "application/json", '{"access_token":"tok","refresh_token":"ref","expires_in":600}'],
    [
      "form-encoded",
      "application/x-www-form-urlencoded",
      "access_token=tok&refresh_token=ref&expires_in=600",
    ],
  ])("reads a %s token response", async (_name, type, reply) => {
    let sent = "";
    const site = await listen((_req, res, body) => {
      sent = body;
      res.writeHead(200, { "Content-Type": type }).end(reply);
    });
    const token = await new OAuth2.Client("abc", "def", { site })
      .authCode()
      .getToken("the code", { redirect_uri: "https://app.example/cb?a=1" });
    expect([token!.token, token!.refreshToken, token!.isExpires()]).toEqual(["tok", "ref", true]);
    expect(Object.fromEntries(new URLSearchParams(sent))).toEqual({
      grant_type: "authorization_code",
      code: "the code",
      redirect_uri: "https://app.example/cb?a=1",
    });
  });

  async function redirectAcrossOrigins(allowCrossOriginRedirects: boolean) {
    const seen: (string | undefined)[] = [];
    const other = await listen((req, res) => {
      seen.push(req.headers.authorization);
      res.end("other");
    });
    const site = await listen((_req, res) => {
      res.writeHead(302, { Location: `${other}/landing` }).end();
    });
    const client = new OAuth2.Client("abc", "def", { site, allowCrossOriginRedirects });
    return { seen, response: new OAuth2.AccessToken(client, "secret-token").get("/me") };
  }

  it("does not follow a redirect to another origin", async () => {
    const { seen, response } = await redirectAcrossOrigins(false);
    await expect(response).rejects.toThrow(OAuth2.Error);
    expect(seen).toEqual([]);
  });

  it("never sends Authorization to another origin it is allowed to follow", async () => {
    const { seen, response } = await redirectAcrossOrigins(true);
    expect((await response).body()).toBe("other");
    expect(seen).toEqual([undefined]);
  });

  it("keeps Authorization on a same-origin redirect", async () => {
    const seen: (string | undefined)[] = [];
    const site = await listen((req, res) => {
      seen.push(req.headers.authorization);
      if (req.url === "/me") res.writeHead(302, { Location: "/moved" });
      res.end();
    });
    const client = new OAuth2.Client("abc", "def", { site });
    await new OAuth2.AccessToken(client, "tok").get("/me");
    expect(seen).toEqual(["Bearer tok", "Bearer tok"]);
  });

  it("filters tokens and secrets from debug output", async () => {
    (OAuth2 as { OAUTH_DEBUG: boolean }).OAUTH_DEBUG = true;
    const site = await listen((_req, res) => {
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end('{"access_token":"tok-secret","refresh_token":"ref-secret"}');
    });
    const io = new StringIO();
    const client = new OAuth2.Client("abc", "client-secret", {
      site,
      authScheme: "requestBody",
      logger: new Logger(io),
    });
    const token = await client.authCode().getToken("code", { code_verifier: "pkce-secret" });
    await token!.get("/me");
    const output = String(io.string());
    expect(output).toContain("[FILTERED]");
    expect(output).toContain("/oauth/token");
    for (const secret of ["tok-secret", "ref-secret", "client-secret", "pkce-secret"]) {
      expect(output).not.toContain(secret);
    }
  });
});
