import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createServer as createHttpsServer, type ServerOptions } from "node:https";
import { connect, createServer as createNetServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Mash } from "@blazetrails/hashie/mash.js";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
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

  describe.each([
    ["Hash", (entries: Record<string, unknown>) => new Hash<string, unknown>().update(entries)],
    ["Mash", (entries: Record<string, unknown>) => new Mash(entries)],
  ])("with %s options", (_name, build) => {
    it("reads every client option and leaves the caller's object unchanged", () => {
      const connectionOpts = build({ headers: { "X-A": "1" }, request: { timeout: 3 } });
      const options = build({
        site: "https://api.example.com",
        authorizeUrl: "/custom",
        ssl: { verify: false },
        connectionOpts,
      });
      const client = new OAuth2.Client("a", "b", options as never);
      expect(client.site).toBe("https://api.example.com");
      expect(client.authorizeUrl()).toBe("https://api.example.com/custom");
      expect(client.options.tokenUrl).toBe("oauth/token");
      expect(client.connection.headers.get("X-A")).toBe("1");
      expect(client.connection.options.timeout).toBe(3);
      expect(client.connection.ssl.verify).toBe(false);
      expect(options.get("site")).toBe("https://api.example.com");
      expect(options.get("ssl")).toBeTruthy();
    });

    it("reads every request option, on the first request and on each redirect", async () => {
      const seen: unknown[] = [];
      const other = await listen((req, res, body) => {
        seen.push([req.url, req.headers["x-a"], req.headers.authorization, body]);
        res.writeHead(404).end();
      });
      const site = await listen((req, res, body) => {
        seen.push([req.url, req.headers["x-a"], req.headers.authorization, body]);
        const Location = req.url!.startsWith("/p") ? "/moved" : `${other}/landing`;
        res.writeHead(307, { Location }).end();
      });
      const client = new OAuth2.Client("a", "b", { site, allowCrossOriginRedirects: true });
      const response = await client.request(
        "post",
        "/p",
        build({
          params: { q: "1" },
          body: "data",
          headers: { "X-A": "1", Authorization: "Bearer t" },
          raiseErrors: false,
        }) as never,
      );
      expect(response.status()).toBe(404);
      expect(seen).toEqual([
        ["/p?q=1", "1", "Bearer t", "data"],
        ["/moved?q=1", "1", "Bearer t", "data"],
        ["/landing", "1", undefined, ""],
      ]);
    });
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

  it("gives openTimeout to an adapter from the connection block", async () => {
    let seen: AdapterRequest | undefined;
    await adapted((init) => (seen = init), { request: { openTimeout: 1 } }).request("get", "/");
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

describe("OAuth2::Client over Net::HTTP", () => {
  type Certificate = InstanceType<typeof OpenSSL.X509.Certificate>;
  type RSA = InstanceType<typeof OpenSSL.PKey.RSA>;
  type Issued = { cert: Certificate; key: RSA };

  function issueCert(
    cn: string,
    serial: number,
    extension: [string, string],
    ca: Issued | null = null,
  ): Issued {
    const key = new OpenSSL.PKey.RSA(2048);
    const cert = new OpenSSL.X509.Certificate();
    cert.version = 2;
    cert.serial = serial;
    cert.subject = OpenSSL.X509.Name.parse(`/CN=${cn}`);
    cert.issuer = ca?.cert.subject ?? cert.subject;
    cert.publicKey = key.publicKey;
    cert.notBefore = new Date(Date.now() - 3600 * 1000);
    cert.notAfter = new Date(Date.now() + 3600 * 1000);
    cert.addExtension(new OpenSSL.X509.ExtensionFactory().createExtension(...extension));
    cert.sign(ca?.key ?? key, OpenSSL.Digest.SHA256);
    return { cert, key };
  }

  const ca = issueCert("Test CA", 1, ["basicConstraints", "CA:TRUE"]);
  const localhost = issueCert("localhost", 2, ["subjectAltName", "DNS:localhost"], ca);
  const clientCert = issueCert("client", 3, ["basicConstraints", "CA:FALSE"], ca);
  const certStore = new OpenSSL.X509.Store();
  certStore.addCert(ca.cert);

  async function start(server: Server): Promise<number> {
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return (server.address() as AddressInfo).port;
  }

  async function listenTls(options: ServerOptions = {}): Promise<string> {
    const server = createHttpsServer(
      { cert: localhost.cert.toPem(), key: localhost.key.toPem(), ...options },
      (_req, res) => res.end("secure"),
    );
    return `https://localhost:${await start(server)}`;
  }

  const over = (site: string, connectionOpts: object) =>
    new OAuth2.Client("abc", "def", { site, connectionOpts });

  it("raises TimeoutError when the connect exceeds openTimeout", async () => {
    const sockets: { destroy(): void }[] = [];
    const server = createNetServer((socket) => void sockets.push(socket));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const site = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      await expect(
        over(site, { request: { openTimeout: 0.05 } }).request("get", "/"),
      ).rejects.toThrow(OAuth2.TimeoutError);
    } finally {
      for (const socket of sockets) socket.destroy();
      server.close();
    }
  });

  it("does not bound a slow response by openTimeout, and does by timeout", async () => {
    const site = await listen((_req, res) => void setTimeout(() => res.end("slow"), 400));
    const response = await over(site, { request: { openTimeout: 0.2 } }).request("get", "/");
    expect(response.body()).toBe("slow");
    await expect(
      over(site, { request: { openTimeout: 5, timeout: 0.05 } }).request("get", "/"),
    ).rejects.toThrow(OAuth2.TimeoutError);
  });

  it("raises ConnectionError when the connection is refused", async () => {
    const site = await listen(() => {});
    await close(servers.pop()!);
    await expect(over(site, { request: { openTimeout: 5 } }).request("get", "/")).rejects.toThrow(
      OAuth2.ConnectionError,
    );
  });

  it("bounds a slow response by readTimeout, whatever timeout is", async () => {
    const site = await listen((_req, res) => void setTimeout(() => res.end("slow"), 400));
    await expect(
      over(site, { request: { readTimeout: 0.05, timeout: 5 } }).request("get", "/"),
    ).rejects.toThrow(OAuth2.TimeoutError);
    for (const request of [{ readTimeout: 5, timeout: 0.1 }, { writeTimeout: 0.1 }]) {
      expect((await over(site, { request }).request("get", "/")).body()).toBe("slow");
    }
  });

  it("raises ConnectionError for a gzip body it cannot inflate", async () => {
    const site = await listen((_req, res) => {
      res.writeHead(200, { "content-encoding": "gzip" });
      res.end("not gzip");
    });
    await expect(over(site, { request: { openTimeout: 5 } }).request("get", "/")).rejects.toThrow(
      OAuth2.ConnectionError,
    );
  });

  it("sends the method, headers and body, and answers the status, headers and body", async () => {
    const seen: unknown[] = [];
    const site = await listen((req, res, body) => {
      seen.push(req.method, req.url, req.headers["x-a"], req.headers["content-type"], body);
      res.writeHead(201, { "x-b": "2", "set-cookie": ["a=1", "b=2"] });
      res.end("made\u00e9");
    });
    const client = over(site, { request: { openTimeout: 5 } });
    const response = await client.request("post", "/t?q=1", {
      body: { k: "v w" },
      headers: { "X-A": "1" },
    });
    expect(seen).toEqual(["POST", "/t?q=1", "1", "application/x-www-form-urlencoded", "k=v%20w"]);
    expect([response.status(), response.body()]).toEqual([201, "made\u00e9"]);
    const headers = response.headers() as Headers;
    expect(headers.get("x-b")).toBe("2");
    expect(headers.get("set-cookie")).toBe("a=1, b=2");

    const connectionOpts = { request: { openTimeout: 5 } };
    const bare = new OAuth2.Client("abc", "def", { site, connectionOpts }, () => {});
    await bare.request("post", "/p", { body: new Blob(["blob"], { type: "text/x" }) });
    expect(seen.slice(-2)).toEqual(["text/x", "blob"]);

    await bare.request("post", "/p", {
      body: new StringIO("stream"),
      headers: { "Content-Type": "text/y", "Content-Length": "6" },
    });
    expect(seen.slice(-2)).toEqual(["text/y", "stream"]);
  });

  it("sends Content-Length: 0 for a POST, PUT or PATCH with no body, as fetch does", async () => {
    const seen: unknown[] = [];
    const site = await listen((req, res) => {
      seen.push([req.method, req.headers["content-length"]]);
      res.end();
    });
    for (const connectionOpts of [{}, { request: { openTimeout: 5 } }]) {
      for (const verb of ["post", "put", "patch", "delete", "get"]) {
        await over(site, connectionOpts).request(verb, "/");
      }
    }
    const expected = [
      ["POST", "0"],
      ["PUT", "0"],
      ["PATCH", "0"],
      ["DELETE", undefined],
      ["GET", undefined],
    ];
    expect(seen).toEqual([...expected, ...expected]);
  });

  it("verifies the server against the given CA unless verify is false", async () => {
    const site = await listenTls();
    const get = async (ssl: object) => (await over(site, { ssl }).request("get", "/")).body();
    expect(await get({ certStore })).toBe("secure");
    expect(await get({ verify: false })).toBe("secure");
    await expect(get({ verify: true })).rejects.toThrow(OpenSSL.SSL.SSLError);
  });

  it("verifies the server against a caFile and a caPath", async () => {
    const site = await listenTls();
    const caPath = await mkdtemp(join(tmpdir(), "oauth2-ca-"));
    try {
      const caFile = join(caPath, "0a1b2c3d.0");
      await writeFile(caFile, ca.cert.toPem());
      for (const ssl of [{ caFile }, { caPath }]) {
        expect((await over(site, { ssl }).request("get", "/")).body()).toBe("secure");
      }
    } finally {
      await rm(caPath, { recursive: true });
    }
  });

  it("presents the client certificate and key", async () => {
    const site = await listenTls({
      ca: ca.cert.toPem(),
      requestCert: true,
      rejectUnauthorized: true,
      maxVersion: "TLSv1.2",
    });
    const ssl = { certStore, clientCert: clientCert.cert, clientKey: clientCert.key };
    expect((await over(site, { ssl }).request("get", "/")).body()).toBe("secure");
    await expect(over(site, { ssl: { certStore } }).request("get", "/")).rejects.toThrow();
  });

  it("refuses an ssl option it does not know", async () => {
    for (const site of ["https://localhost:1", "http://localhost:1"]) {
      await expect(over(site, { ssl: { ca: "pem" } }).request("get", "/")).rejects.toThrow(
        "ca is not an ssl option",
      );
    }
  });

  it("sends a request through the proxy", async () => {
    const seen: unknown[] = [];
    const proxy = await listen((req, res) => {
      seen.push(req.url, req.headers.host, req.headers["proxy-authorization"]);
      res.end("proxied");
    });
    const client = over("http://provider.invalid", { proxy });
    expect((await client.request("get", "/a?b=1")).body()).toBe("proxied");
    expect(seen).toEqual(["http://provider.invalid/a?b=1", "provider.invalid", undefined]);

    const schemeless = over("http://provider.invalid", { proxy: proxy.slice(7) });
    expect((await schemeless.request("get", "/")).body()).toBe("proxied");

    const bare = over("http://provider.invalid", {
      proxy: { uri: proxy, user: "u", password: "p" },
    });
    expect((await bare.request("get", "/")).body()).toBe("proxied");
    expect(seen.at(-1)).toBe(`Basic ${btoa("u:p")}`);
  });

  it("tunnels an https request through the proxy with its credentials", async () => {
    const site = await listenTls();
    const seen: unknown[] = [];
    const server = createServer();
    server.on("connect", (req, socket) => {
      seen.push(req.url, req.headers["proxy-authorization"]);
      const upstream = connect(Number(new URL(site).port), "127.0.0.1", () => {
        socket.write("HTTP/1.1 200 OK\r\n\r\n");
        upstream.pipe(socket).pipe(upstream);
      });
      upstream.on("error", () => socket.destroy());
      socket.on("error", () => upstream.destroy());
    });
    const proxy = `http://u:p%40s+s@127.0.0.1:${await start(server)}`;
    const client = over(site, { proxy, ssl: { certStore } });
    expect((await client.request("get", "/")).body()).toBe("secure");
    expect(seen).toEqual([new URL(site).host, `Basic ${btoa("u:p@s+s")}`]);
  });

  it("sends a request through the environment's proxy unless no_proxy names the host", async () => {
    const seen: unknown[] = [];
    const proxy = await listen((req, res) => {
      seen.push(req.url);
      res.end("proxied");
    });
    const other = await listen((_req, res) => res.end("option"));
    const names = ["http_proxy", "HTTP_PROXY", "no_proxy", "NO_PROXY", "REQUEST_METHOD"];
    const old = names.map((name): [string, string | null] => [name, env[name] ?? null]);
    for (const name of names) setEnv(name, null);
    setEnv("http_proxy", proxy);
    setEnv("no_proxy", "skipped.invalid");
    try {
      const client = over("http://provider.invalid", {});
      expect((await client.request("get", "/a")).body()).toBe("proxied");
      expect(seen).toEqual(["http://provider.invalid/a"]);
      await expect(over("http://skipped.invalid", {}).request("get", "/")).rejects.toThrow();
      expect(
        (await over("http://provider.invalid", { proxy: other }).request("get", "/")).body(),
      ).toBe("option");
      expect(seen).toHaveLength(1);
    } finally {
      for (const [name, value] of old) setEnv(name, value);
    }
  });

  it("refuses a proxy it cannot speak to", async () => {
    await expect(
      over("http://provider.invalid", { proxy: "https://proxy.invalid" }).request("get", "/"),
    ).rejects.toThrow(NotImplementedError);
  });
});
