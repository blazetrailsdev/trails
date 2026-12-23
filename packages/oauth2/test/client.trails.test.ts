import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdapterRequest } from "../lib/connection.js";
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

  const params = (entries: Record<string, string>) => new Hash().update(entries) as never;

  it("sends every pair of Hash params", async () => {
    const sent: Record<string, string>[] = [];
    const site = await listen((_req, res, body) => {
      sent.push(Object.fromEntries(new URLSearchParams(body)));
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end('{"access_token":"tok","refresh_token":"ref"}');
    });
    const client = new OAuth2.Client("abc", "def", { site });
    const token = await client.getToken(params({ a: "1" }));
    await client.authCode().getToken("c", params({ a: "1" }));
    await client.clientCredentials().getToken(params({ a: "1" }));
    await client.password().getToken("u", "p", params({ a: "1" }));
    await token!.refresh(params({ a: "1" }));
    expect(sent).toEqual([
      { a: "1" },
      { a: "1", grant_type: "authorization_code", code: "c" },
      { a: "1", grant_type: "client_credentials" },
      { a: "1", grant_type: "password", username: "u", password: "p" },
      { a: "1", grant_type: "refresh_token", refresh_token: "ref" },
    ]);
  });

  it("reads Hash params in the authorize and revoke URLs", async () => {
    let revoked: string | undefined;
    const site = await listen((req, res) => {
      revoked = req.url;
      res.end();
    });
    const client = new OAuth2.Client("abc", "def", { site });
    expect(client.authCode().authorizeUrl(params({ a: "1" }))).toContain("a=1");
    expect(client.implicit().authorizeUrl(params({ a: "1" }))).toContain("a=1");
    expect(() => client.authCode().authorizeUrl(params({ client_secret: "x" }))).toThrow(
      /client_secret is not allowed/,
    );
    await client.revokeToken("tok", "access_token", params({ a: "1" }));
    expect(revoked).toBe("/oauth/revoke?a=1&token=tok&token_type_hint=access_token");
  });

  const adapted = (
    adapter: (init: AdapterRequest) => void,
    connectionOpts: Record<string, unknown> = {},
  ) =>
    new OAuth2.Client(
      "abc",
      "def",
      { site: "https://api.example.com", connectionOpts },
      (builder) =>
        builder.adapter(async (_url, init) => {
          adapter(init);
          return { status: 200, headers: [], arrayBuffer: async () => "ok" };
        }),
    );

  it("refuses openTimeout with the default adapter and gives it to another", async () => {
    const connectionOpts = { request: { openTimeout: 1 } };
    const client = new OAuth2.Client("abc", "def", { site: "http://127.0.0.1:1", connectionOpts });
    await expect(client.request("get", "/")).rejects.toThrow(NotImplementedError);

    let seen: AdapterRequest | undefined;
    await adapted((init) => (seen = init), connectionOpts).request("get", "/");
    expect(seen!.openTimeout).toBe(1);
    expect(seen!.signal).toBeUndefined();
  });

  it.each(["DEPTH_ZERO_SELF_SIGNED_CERT", "CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID"])(
    "does not raise ConnectionError for the TLS failure %s",
    async (code) => {
      const failure = new TypeError("fetch failed", { cause: { code, message: code } });
      const client = adapted(() => {
        throw failure;
      });
      await expect(client.request("get", "/")).rejects.toBe(failure);
    },
  );

  describe("extractAccessToken", () => {
    const getToken = async (extractAccessToken: () => unknown) => {
      const site = await listen((_req, res) => {
        res.writeHead(200, { "Content-Type": "application/json" }).end('{"access_token":"tok"}');
      });
      vi.spyOn(process.stderr, "write").mockReturnValue(true);
      const client = new OAuth2.Client("abc", "def", { site, raiseErrors: false });
      return client.getToken({}, {}, extractAccessToken);
    };
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("may return a promise", async () => {
      await expect(getToken(async () => "token")).resolves.toBe("token");
      await expect(getToken(() => Promise.reject(new Error("no")))).resolves.toBeNull();
    });

    it("rescues a StandardError only", async () => {
      await expect(
        getToken(() => {
          throw new NotImplementedError("no");
        }),
      ).rejects.toThrow(NotImplementedError);
    });
  });
});
