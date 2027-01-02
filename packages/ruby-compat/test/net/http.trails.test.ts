import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import net, { createServer as createNetServer, type Socket as NetSocket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ArgumentError } from "../../lib/argument-error.js";
import { Errno, SystemCallError } from "../../lib/errno.js";
import { Hash } from "../../lib/hash.js";
import { rbObjIsKindOf } from "../../lib/include.js";
import { rbDbl2num } from "../../lib/numeric.js";
import { OpenSSL } from "../../lib/openssl.js";
import { rbObjClassname } from "../../lib/object.js";
import { Range } from "../../lib/range.js";
import { type BasicSocket, Socket, SocketError, TCPSocket, UNIXSocket } from "../../lib/socket.js";
import { HTTPS, URI } from "../../lib/uri.js";
import { HTTPHeader } from "../../lib/net/http/header.js";
import { Net } from "../../lib/net/protocol.js";
import "../../lib/net/http.js";

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  while (closers.length) await closers.pop()!();
});

async function listen(server: Server | ReturnType<typeof createNetServer>): Promise<number> {
  const sockets = new Set<NetSocket>();
  server.on("connection", (s: NetSocket) => sockets.add(s));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  closers.push(
    () =>
      new Promise((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  );
  return (server.address() as { port: number }).port;
}

describe("Net::Protocol", () => {
  it("names each class it defines under Net", () => {
    expect(rbObjClassname(new Net.OpenTimeout())).toBe("Net::OpenTimeout");
    expect(rbObjClassname(new Net.ReadTimeout())).toBe("Net::ReadTimeout");
    expect(rbObjClassname(new Net.ProtoAuthError())).toBe("Net::ProtoAuthError");
  });
});

describe("Net::HTTP", () => {
  it("posts and answers the CODE_TO_OBJ class for the status", async () => {
    let seen: { method?: string; url?: string; body: string; type?: string } = { body: "" };
    const port = await listen(
      createServer((req, res) => {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          seen = { method: req.method, url: req.url, body, type: req.headers["content-type"] };
          res.writeHead(req.url === "/denied" ? 401 : 204);
          res.end();
        });
      }),
    );
    const uri = URI.parse(`http://127.0.0.1:${port}/inbound?x=1`);
    const client = new Net.HTTP("127.0.0.1", port);
    client.openTimeout = 1;
    client.readTimeout = 10;
    const response = await client.post(uri as never, "From: a@b", {
      "Content-Type": "message/rfc822",
    });
    expect(response).toBeInstanceOf(Net.HTTPSuccess);
    expect(response.code).toBe("204");
    expect(seen).toEqual({
      method: "POST",
      url: "/inbound?x=1",
      body: "From: a@b",
      type: "message/rfc822",
    });

    const denied = await new Net.HTTP("127.0.0.1", port).post("/denied", "");
    expect(denied).toBeInstanceOf(Net.HTTPUnauthorized);
    expect(denied).not.toBeInstanceOf(Net.HTTPSuccess);
  });

  it("decodes a gzip response body and sets the response uri", async () => {
    let acceptEncoding: string | undefined;
    const port = await listen(
      createServer((req, res) => {
        acceptEncoding = req.headers["accept-encoding"];
        const body = gzipSync("hello");
        res.writeHead(200, { "content-encoding": "gzip", "content-length": body.length });
        res.end(body);
      }),
    );
    const uri = URI.parse(`http://127.0.0.1:${port}/x`);
    const response = await new Net.HTTP("127.0.0.1", port).post(uri as never, "");
    expect(acceptEncoding).toBe("gzip;q=1.0,deflate;q=0.6,identity;q=0.3");
    expect(response).toBeInstanceOf(Net.HTTPOK);
    expect(new TextDecoder().decode(response.body as Uint8Array)).toBe("hello");
    expect(response.get("content-encoding")).toBeNull();
    expect(response.get("content-length")).toBe("5");
    expect(response.uri!.toString()).toBe(`http://127.0.0.1:${port}/x`);
    expect(response.uri).not.toBe(uri);
  });

  it("get yields the body segment to its block", async () => {
    const port = await listen(createServer((_req, res) => res.end("hello")));
    const segments: string[] = [];
    const response = await new Net.HTTP("127.0.0.1", port).get("/", null, null, (segment) => {
      segments.push(new TextDecoder().decode(segment));
    });
    expect(segments).toEqual(["hello"]);
    expect(response.code).toBe("200");
  });

  it("post yields the body segment to its block", async () => {
    const port = await listen(createServer((_req, res) => res.end("posted")));
    const segments: string[] = [];
    await new Net.HTTP("127.0.0.1", port).post("/", "x", null, null, (segment) => {
      segments.push(new TextDecoder().decode(segment));
    });
    expect(segments).toEqual(["posted"]);
  });

  it("start opens the connection, sets its options and answers the block's value", async () => {
    const port = await listen(createServer((_req, res) => res.end("hello")));
    let inside: InstanceType<typeof Net.HTTP> | undefined;
    const body = await Net.HTTP.start(
      "127.0.0.1",
      port,
      { openTimeout: 3, readTimeout: 4 },
      async (http) => {
        inside = http;
        expect(http.isStarted()).toBe(true);
        return new TextDecoder().decode((await http.get("/")).body as Uint8Array);
      },
    );
    expect(body).toBe("hello");
    expect([inside!.openTimeout, inside!.readTimeout]).toEqual([3, 4]);
    expect(inside!.isStarted()).toBe(false);
  });

  it("start takes its port, options and block each on their own", async () => {
    const port = await listen(createServer((_req, res) => res.end("hello")));
    const http = (await Net.HTTP.start("127.0.0.1", port)) as InstanceType<typeof Net.HTTP>;
    expect(http.isStarted()).toBe(true);
    http.finish();
    expect(await Net.HTTP.start("127.0.0.1", port, (http: unknown) => http)).toBeInstanceOf(
      Net.HTTP,
    );
    vi.spyOn(Net.HTTP.prototype, "connect").mockResolvedValue();
    const portOf = (http: InstanceType<typeof Net.HTTP>) => http.port;
    expect(await Net.HTTP.start("127.0.0.1", { openTimeout: 1 }, portOf)).toBe(80);
    expect(await Net.HTTP.start("127.0.0.1", { useSsl: true }, portOf)).toBe(443);
  });

  it("start sends an option only where the connection has its writer", async () => {
    const port = await listen(createServer((_req, res) => res.end("hello")));
    const options = { address: "elsewhere.invalid", port: 1, proxyUser: "u", nope: 1, get: null };
    await Net.HTTP.start(
      "127.0.0.1",
      port,
      options,
      async (http: InstanceType<typeof Net.HTTP>) => {
        expect([http.address, http.port]).toEqual(["127.0.0.1", port]);
        expect("nope" in http).toBe(false);
        expect((await http.get("/")).code).toBe("200");
      },
    );
    await Net.HTTP.start("elsewhere.invalid", port, { ipaddr: "127.0.0.1" }, async (http) => {
      expect((await http.get("/")).code).toBe("200");
    });
  });

  it("start and getResponse read a Hash as they read an object", async () => {
    const seen: unknown[] = [];
    const port = await listen(
      createServer((req, res) => {
        seen.push([req.url, req.headers["x-test"]]);
        res.end("hello");
      }),
    );
    const uri = URI.parse(`http://127.0.0.1:${port}/uri`) as never;
    await Net.HTTP.getResponse(uri, new Hash<string, string>().set("X-Test", "v"));
    expect(seen).toEqual([["/uri", "v"]]);

    const opt = new Hash<string, unknown>().set("openTimeout", 7);
    const http = (await Net.HTTP.start("127.0.0.1", port, opt)) as InstanceType<typeof Net.HTTP>;
    http.finish();
    expect([http.port, http.openTimeout]).toEqual([port, 7]);
  });

  it("start ignores debugOutput, which has no writer", async () => {
    const port = await listen(createServer((_req, res) => res.end("hello")));
    const setDebugOutput = vi.spyOn(Net.HTTP.prototype, "setDebugOutput");
    await Net.HTTP.start("127.0.0.1", port, { debugOutput: null }, () => null);
    expect(setDebugOutput).not.toHaveBeenCalled();
  });

  it("start reads useSsl and ipaddr with Ruby's truthiness", async () => {
    vi.spyOn(Net.HTTP.prototype, "start").mockImplementation(async function (this: unknown) {
      return this;
    });
    const start = async (opt: object) =>
      (await Net.HTTP.start("127.0.0.1", opt as never, () => null)) as unknown as InstanceType<
        typeof Net.HTTP
      >;
    const http = await start({ useSsl: 0 });
    expect([http.port, http.verifyMode]).toEqual([443, OpenSSL.SSL.VERIFY_PEER]);
    expect((await start({ useSsl: false, ipaddr: null })).port).toBe(80);
    expect((await start({ ipaddr: "" })).ipaddr).toBe("");
  });

  it("start reads the proxy positionals, and the environment without them", async () => {
    const port = await listen(createServer((_req, res) => res.end("hello")));
    const started = async (...arg: unknown[]) => {
      const http = (await Net.HTTP.start("127.0.0.1", ...arg)) as InstanceType<typeof Net.HTTP>;
      http.finish();
      return http;
    };
    expect((await started(port)).isProxyFromEnv()).toBe(true);
    expect((await started(port, null)).isProxyFromEnv()).toBe(false);
    const proxied = await started(1, "127.0.0.1", port, "u", "p");
    expect(await proxied.proxyAddress()).toBe("127.0.0.1");
    expect([await proxied.proxyUser(), await proxied.proxyPass()]).toEqual(["u", "p"]);
  });

  it("start closes the connection when the block raises", async () => {
    const port = await listen(createServer((_req, res) => res.end("hello")));
    let inside: InstanceType<typeof Net.HTTP> | undefined;
    await expect(
      Net.HTTP.start("127.0.0.1", port, {}, (http) => {
        inside = http;
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(inside!.isStarted()).toBe(false);
  });

  it("get and get_response take a host, a path and a port, or a URI and headers", async () => {
    const seen: (string | undefined)[][] = [];
    const port = await listen(
      createServer((req, res) => {
        seen.push([req.method, req.url, req.headers["x-key"] as string | undefined]);
        res.end("hello");
      }),
    );
    const uri = URI.parse(`http://127.0.0.1:${port}/uri?q=1`) as never;
    const text = (body: unknown) => new TextDecoder().decode(body as Uint8Array);
    expect(text(await Net.HTTP.get("127.0.0.1", "/host", port))).toBe("hello");
    expect(text(await Net.HTTP.get(uri))).toBe("hello");
    expect(text(await Net.HTTP.get(uri, { "X-Key": "v" }))).toBe("hello");
    const segments: string[] = [];
    const response = await Net.HTTP.getResponse(uri, null, null, (res) =>
      res.readBody(null, (segment) => segments.push(text(segment))),
    );
    expect(response).toBeInstanceOf(Net.HTTPOK);
    expect(segments).toEqual(["hello"]);
    expect(seen).toEqual([
      ["GET", "/host", undefined],
      ["GET", "/uri?q=1", undefined],
      ["GET", "/uri?q=1", "v"],
      ["GET", "/uri?q=1", undefined],
    ]);
  });

  it("get answers the body of any status and follows no redirect", async () => {
    const paths: string[] = [];
    const port = await listen(
      createServer((req, res) => {
        paths.push(req.url!);
        if (req.url === "/moved") res.writeHead(302, { location: "/elsewhere" });
        else res.writeHead(500);
        res.end(`at ${req.url}`);
      }),
    );
    const text = async (path: string) =>
      new TextDecoder().decode((await Net.HTTP.get("127.0.0.1", path, port)) as Uint8Array);
    expect(await text("/moved")).toBe("at /moved");
    expect(await text("/broken")).toBe("at /broken");
    expect(paths).toEqual(["/moved", "/broken"]);
  });

  it("get connects to an https URI over TLS and refuses a certificate it cannot verify", async () => {
    const key = new OpenSSL.PKey.RSA(2048);
    const cert = new OpenSSL.X509.Certificate();
    cert.version = 2;
    cert.serial = 1;
    cert.subject = cert.issuer = OpenSSL.X509.Name.parse("/CN=localhost");
    cert.publicKey = key.publicKey;
    cert.notBefore = new Date(Date.now() - 3600 * 1000);
    cert.notAfter = new Date(Date.now() + 3600 * 1000);
    const extensions = new OpenSSL.X509.ExtensionFactory();
    cert.addExtension(extensions.createExtension("basicConstraints", "CA:TRUE"));
    cert.addExtension(extensions.createExtension("subjectAltName", "DNS:localhost"));
    cert.sign(key, OpenSSL.Digest.SHA256);

    let requests = 0;
    const port = await listen(
      createHttpsServer({ key: key.toPem(), cert: cert.toPem() }, (_req, res) => {
        requests += 1;
        res.end("secure");
      }),
    );
    const uri = URI.parse(`https://localhost:${port}/`);
    await expect(Net.HTTP.get(uri as never)).rejects.toThrow(OpenSSL.SSL.SSLError);
    expect(requests).toBe(0);

    const certStore = new OpenSSL.X509.Store();
    certStore.addCert(cert);
    const body = await Net.HTTP.start("localhost", port, { useSsl: true, certStore }, (http) => {
      expect(http.verifyMode).toBe(OpenSSL.SSL.VERIFY_PEER);
      return http.get("/");
    });
    expect(new TextDecoder().decode(body.body as Uint8Array)).toBe("secure");
    expect(requests).toBe(1);
  });

  it("reads past a 1xx response to the final one", async () => {
    const port = await listen(
      createServer((_req, res) => {
        res.writeEarlyHints({ link: "</a.css>; rel=preload" });
        res.writeHead(201);
        res.end("made");
      }),
    );
    const response = await new Net.HTTP("127.0.0.1", port).post("/", "");
    expect(response).toBeInstanceOf(Net.HTTPCreated);
  });

  it("closes a keep-alive connection when the response says close", async () => {
    const port = await listen(
      createServer((_req, res) => {
        res.writeHead(200, { connection: "close" });
        res.end("x");
      }),
    );
    const http = new Net.HTTP("127.0.0.1", port);
    await http.start();
    const response = await http.post("/", "");
    expect(response.isConnectionClose()).toBe(true);
    expect(http.isKeepAlive(new Net.HTTP.Post("/"), response)).toBe(false);
    http.doFinish();
  });

  it("reconnects when the server closed an idle keep-alive connection", async () => {
    const server = createServer((_req, res) => res.end("ok"));
    server.keepAliveTimeout = 20;
    const port = await listen(server);
    const http = new Net.HTTP("127.0.0.1", port);
    await http.start();
    expect((await http.post("/", "")).code).toBe("200");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect((await http.post("/", "")).code).toBe("200");
    http.doFinish();
  });

  it("connection_close? reads the request's connection header", () => {
    expect(new Net.HTTP.Post("/", { Connection: "keep-alive, close" }).isConnectionClose()).toBe(
      true,
    );
    expect(new Net.HTTP.Post("/").isConnectionClose()).toBe(false);
  });

  it("raises Errno::ETIMEDOUT, Errno::EADDRNOTAVAIL and Errno::ECONNABORTED with their strerror", () => {
    expect(new Errno.ETIMEDOUT("x").message).toBe("Connection timed out - x");
    expect(new Errno.EADDRNOTAVAIL().message).toBe("Cannot assign requested address");
    expect(new Errno.ECONNABORTED().message).toBe("Software caused connection abort");
    expect(Object.assign(new Error(), { code: "ETIMEDOUT" })).toBeInstanceOf(Errno.ETIMEDOUT);
  });

  it("sends accept-encoding and decodes only when the caller set neither it nor range", () => {
    const req = new Net.HTTP.Post("/");
    expect(req.get("accept-encoding")).toBe("gzip;q=1.0,deflate;q=0.6,identity;q=0.3");
    expect(req.decodeContent).toBe(true);
    const ranged = new Net.HTTP.Post("/", { Range: "bytes=0-1" });
    expect(ranged.get("accept-encoding")).toBeNull();
    expect(ranged.decodeContent).toBe(false);
    expect(new Net.HTTP.Post("/", { "Accept-Encoding": "br" }).decodeContent).toBe(false);
  });

  it("update_uri strips the host port and converts the URI class for ssl", () => {
    const req = new Net.HTTP.Post(URI.parse("http://example.com:8080/p?q=1"));
    req.updateUri("example.com", 443, true);
    expect(req.uri).toBeInstanceOf(HTTPS);
    expect(req.uri!.toString()).toBe("https://example.com/p?q=1");
  });

  it("max_retries truncates and rejects a negative count", () => {
    const http = new Net.HTTP("127.0.0.1", 1);
    http.maxRetries = 2.7;
    expect(http.maxRetries).toBe(2);
    expect(() => (http.maxRetries = -1)).toThrow(
      "max_retries should be non-negative integer number",
    );
  });

  it("takes the port as a String, as TCPSocket.open does", async () => {
    const port = await listen(createServer((req, res) => void res.end(req.headers.host)));
    const http = new Net.HTTP("127.0.0.1", String(port));
    expect(http.port).toBe(String(port));
    expect(new TextDecoder().decode((await http.get("/")).body as never)).toBe(`127.0.0.1:${port}`);
    expect((new Net.HTTP("h", "80") as unknown as { addrPort(): string }).addrPort()).toBe("h:80");
    await expect(new Net.HTTP("127.0.0.1", "nope").get("/")).rejects.toThrow(SocketError);
  });

  it("raises Errno::ECONNREFUSED when nothing listens", async () => {
    const port = await listen(createNetServer());
    await closers.pop()!();
    const error = await new Net.HTTP("127.0.0.1", port).post("/", "").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SystemCallError);
    expect((error as Error).name).toBe("Errno::ECONNREFUSED");
    expect((error as Error).message).toBe(
      `Failed to open TCP connection to 127.0.0.1:${port} (Connection refused - connect(2) for "127.0.0.1" port ${port})`,
    );
  });

  describe("a connection reset between connect(2) and its first read", () => {
    function resetOnConnect(server: ReturnType<typeof createNetServer>): void {
      const connect = net.connect;
      vi.spyOn(net, "connect").mockImplementationOnce(((options: net.NetConnectOpts) => {
        const io = connect(options);
        if ("path" in options) server.close();
        else io.once("connectionAttempt", () => process.nextTick(() => server.close()));
        return io;
      }) as typeof net.connect);
    }

    async function listenAndReset(): Promise<number> {
      const server = createNetServer();
      const port = await listen(server);
      resetOnConnect(server);
      return port;
    }

    it("is retried by an idempotent request, whose reconnect raises Errno::ECONNREFUSED", async () => {
      const port = await listenAndReset();
      await expect(
        Net.HTTP.start("127.0.0.1", port, {}, (http) => http.get("/health")),
      ).rejects.toBeInstanceOf(Errno.ECONNREFUSED);
    });

    it("raises Errno::ECONNRESET from a POST, which is not retried", async () => {
      const port = await listenAndReset();
      await expect(
        Net.HTTP.start("127.0.0.1", port, {}, (http) => http.post("/", "")),
      ).rejects.toBeInstanceOf(Errno.ECONNRESET);
    });

    it("raises Errno::ECONNRESET from the TLS handshake", async () => {
      const port = await listenAndReset();
      const error = await Net.HTTP.start("127.0.0.1", port, { useSsl: true }, () => null).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(Errno.ECONNRESET);
      expect((error as Error).message).not.toContain("Failed to open TCP connection");
    });

    it("leaves TCPSocket.open with an open socket", async () => {
      const socket = await TCPSocket.open("127.0.0.1", await listenAndReset());
      expect(socket.isClosed()).toBe(false);
      socket.close();
    });

    it.each<[string, (sock: BasicSocket) => unknown, unknown]>([
      ["read", (sock) => sock.read(), new Uint8Array(0)],
      ["read with a length", (sock) => sock.read(1), null],
      ["readBlocking", (sock) => sock.readBlocking(1), null],
      ["read_nonblock", (sock) => sock.readNonblock(1), "EOFError"],
      [
        "read_nonblock without exceptions",
        (sock) => sock.readNonblock(1, null, { exception: false }),
        null,
      ],
      ["eof?", (sock) => sock.isEof(), true],
      ["write", (sock) => sock.write("x"), "Errno::EPIPE"],
      ["write_nonblock", (sock) => sock.writeNonblock("x"), "Errno::EPIPE"],
      [
        "start_ssl",
        (sock) => sock.startSsl({ sslHostAddress: null, verifyPeer: false, verifyHostname: false }),
        "Errno::EPIPE",
      ],
    ])("is raised once by %s on a Socket.tcp socket", async (_name, call, after) => {
      const sock = await Socket.tcp("127.0.0.1", await listenAndReset());
      expect(await sock.waitReadable(1)).toBe(sock);
      expect(sock.read(0)).toEqual(new Uint8Array(0));
      expect(sock.write("")).toBe(0);
      const attempt = async (): Promise<unknown> => call(sock);
      await expect(attempt()).rejects.toBeInstanceOf(Errno.ECONNRESET);
      expect(await attempt().catch((e: Error) => e.name)).toEqual(after);
      sock.close();
    });

    it("is raised by the first read of a UNIXSocket", async () => {
      const path = join(mkdtempSync(join(tmpdir(), "rc-reset-")), "s.sock");
      const server = createNetServer();
      await new Promise<void>((resolve) => server.listen(path, resolve));
      resetOnConnect(server);
      const sock = await UNIXSocket.new(path);
      expect(() => sock.read(1)).toThrow(Errno.ECONNRESET);
      sock.close();
    });
  });

  it("raises SocketError when the host does not resolve", async () => {
    const error = await new Net.HTTP("nonexistent.invalid", 80)
      .post("/", "")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SocketError);
  });

  it("raises Net::OpenTimeout when the handshake does not finish within open_timeout", async () => {
    const port = await listen(createNetServer());
    const client = new Net.HTTP("127.0.0.1", port);
    client.useSsl = true;
    client.verifyMode = OpenSSL.SSL.VERIFY_PEER;
    client.openTimeout = 0.1;
    const error = await client.post("/", "").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Net.OpenTimeout);
    expect((error as Error).message).toBe("execution expired");
  });

  it("raises Net::ReadTimeout when no response arrives within read_timeout", async () => {
    const port = await listen(createServer(() => {}));
    const client = new Net.HTTP("127.0.0.1", port);
    client.readTimeout = 0.1;
    const error = await client.post("/", "").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Net.ReadTimeout);
    expect((error as Error).message).toBe("Net::ReadTimeout with #<TCPSocket>");
  });
  it("retries an idempotent GET once on a dropped connection and not a POST", async () => {
    let connections = 0;
    const port = await listen(
      createNetServer((socket) => {
        connections += 1;
        socket.once("data", () => {
          if (connections === 1 || connections === 3) socket.destroy();
          else socket.end("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok");
        });
      }),
    );
    const response = await new Net.HTTP("127.0.0.1", port).get("/");
    expect(connections).toBe(2);
    expect(response.code).toBe("200");
    expect(new TextDecoder().decode(response.body as Uint8Array)).toBe("ok");

    const error = await new Net.HTTP("127.0.0.1", port).post("/", "").catch((e: unknown) => e);
    expect(connections).toBe(3);
    expect(error).toBeInstanceOf(Error);
  });

  it("head answers a response without a body", async () => {
    const port = await listen(createServer((_req, res) => res.end("ignored")));
    const response = await new Net.HTTP("127.0.0.1", port).head("/");
    expect(response.code).toBe("200");
    expect(response.body).toBeNull();
  });
});

describe("Net::HTTP surface rack-proxy reaches", () => {
  it("resolves every request class by Net::HTTP const name", () => {
    const H = Net.HTTP as unknown as Record<string, { METHOD: string }>;
    for (const m of ["Get", "Head", "Post", "Put", "Delete", "Options", "Trace", "Patch"]) {
      expect(H[m].METHOD).toBe(m.toUpperCase());
    }
  });

  it("initialize_http_header downcases keys, strips values and rejects CR/LF", () => {
    const req = new Net.HTTP.Get("/", { "X-Foo": " bar ", "X-Nil": null });
    expect(req.get("x-foo")).toBe("bar");
    expect(req.get("x-nil")).toBeNull();
    expect(req.isKey("X-FOO")).toBe(true);
    expect(() => new Net.HTTP.Get("/", { "X-Bad": "a\nb" })).toThrow(
      'header X-Bad has field value "a\\nb", this cannot include CR/LF',
    );
  });

  it("basic_auth, content_length= and content_type= write their headers", () => {
    const req = new Net.HTTP.Post("/");
    req.basicAuth("my_account", "my_password");
    expect(req.get("Authorization")).toBe("Basic bXlfYWNjb3VudDpteV9wYXNzd29yZA==");
    req.contentLength = "12";
    expect(req.contentLength).toBe(12);
    req.contentLength = 1e21;
    expect(req.get("content-length")).toBe("1000000000000000000000");
    req.contentLength = null;
    expect(req.get("content-length")).toBeNull();
    req.contentType = "text/plain";
    expect(req.contentType).toBe("text/plain");
    req.set("Content-Length", "x");
    expect(() => req.contentLength).toThrow(Net.HTTPHeaderSyntaxError);
    req.setContentType("text/html", { charset: "utf-8" });
    expect(req.get("content-type")).toBe("text/html; charset=utf-8");
  });

  it("request_body_permitted?, response_body_permitted? and body_stream=", () => {
    expect(new Net.HTTP.Post("/").isRequestBodyPermitted()).toBe(true);
    expect(new Net.HTTP.Get("/").isRequestBodyPermitted()).toBe(false);
    expect(new Net.HTTP.Head("/").isResponseBodyPermitted()).toBe(false);
    const req = new Net.HTTP.Put("/");
    req.body = "x";
    const io = { read: () => null };
    expect(req.setBodyStream(io)).toBe(io);
    expect(req.body).toBeNull();
    expect(req.bodyStream).toBe(io);
    expect(() => req.setBodyInternal("y")).toThrow(
      "both of body argument and HTTPRequest#body set",
    );
  });

  it("HTTP's SSL and timeout accessors and set_debug_output", () => {
    const http = new Net.HTTP("example.com", 443);
    expect(http.writeTimeout).toBe(60);
    http.openTimeout = 5;
    http.writeTimeout = 7;
    http.verifyMode = OpenSSL.SSL.VERIFY_NONE;
    http.caFile = "/ca.pem";
    http.certStore = {};
    http.minVersion = "TLS1_2";
    http.maxVersion = "TLS1_3";
    http.sslVersion = "TLSv1_2";
    http.cert = "cert";
    http.key = "key";
    http.setDebugOutput(null);
    expect([http.openTimeout, http.writeTimeout, http.caFile, http.minVersion]).toEqual([
      5,
      7,
      "/ca.pem",
      "TLS1_2",
    ]);
  });

  it("read_body yields the body to a block and to_hash answers the header lists", async () => {
    const port = await listen(
      createServer((_req, res) => {
        res.writeHead(200, { "X-A": "1" });
        res.end("hello");
      }),
    );
    const http = new Net.HTTP("127.0.0.1", port);
    const chunks: string[] = [];
    await http.start(async (h) => {
      await h.request(
        new Net.HTTP.Get("/"),
        null,
        async (res: InstanceType<typeof Net.HTTPResponse>) => {
          expect(res.toHash()["x-a"]).toEqual(["1"]);
          const headers: [string, string][] = [];
          res.eachHeader((key, value) => headers.push([key, value]));
          expect(headers).toContainEqual(["x-a", "1"]);
          await expect(res.readBody({ append: () => {} }, () => {})).rejects.toThrow(
            "both arg and block given for HTTP method",
          );
          await res.readBody(null, (c: Uint8Array) => chunks.push(new TextDecoder().decode(c)));
        },
      );
    });
    expect(chunks).toEqual(["hello"]);
  });

  it("content_length= reads a String the way String#to_i does", () => {
    const req = new Net.HTTP.Get("/");
    req.contentLength = "1_000";
    expect(req.get("content-length")).toBe("1000");
  });

  it("add_field and []= append, replace and check a field", () => {
    const req = new Net.HTTP.Get("/");
    req.addField("X-Foo", "bar");
    req.addField("x-foo", ["baz", "bam"]);
    expect(req.get("X-Foo")).toBe("bar, baz, bam");
    const message = "header field value cannot include CR/LF";
    expect(() => req.addField("X-Foo", "a\r\nb")).toThrow(message);
    expect(() => req.set("X-Foo", "a\r\nb")).toThrow(message);
    expect(() => req.set("X-Foo", ["a", "a\r\nb"])).toThrow(message);
    req.set("X-Foo", null);
    expect(req.isKey("X-Foo")).toBe(false);
    expect(req.get("constructor")).toBeNull();
    req.addField("constructor", "a");
    expect(req.get("constructor")).toBe("a");
    const res = new Net.HTTPResponse("1.1", "200", "OK");
    expect(() => res.addField("constructor", "a")).not.toThrow();
  });

  it("add_field and []= on a response append, replace and check a field", () => {
    const res = new Net.HTTPResponse("1.1", "200", "OK");
    res.addField("X-Foo", "a");
    res.addField("x-foo", ["b", ["c"]]);
    expect(res.get("X-Foo")).toBe("a, b, c");
    res.set("X-Foo", ["d", "e"]);
    expect(res.toHash()).toEqual({ "x-foo": ["d", "e"] });
    for (const value of ["a\r\nb", "a\nb", "a\rb", ["a", "a\r\nb"]]) {
      const message = "header field value cannot include CR/LF";
      expect(() => res.addField("X-Foo", value)).toThrow(new ArgumentError(message));
      expect(() => res.addField("X-Bar", value)).toThrow(new ArgumentError(message));
      expect(() => res.set("X-Foo", value)).toThrow(new ArgumentError(message));
    }
    res.set("X-Num", 5);
    res.addField("X-Num", [6, null]);
    expect(res.toHash()["x-num"]).toEqual(["5", "6", ""]);
    res.set("X-Num", rbDbl2num(5));
    res.addField("X-Num", rbDbl2num(6));
    expect(res.toHash()["x-num"]).toEqual(["5.0", "6.0"]);
    res.set("X-Num", new Set(["a", "b"]));
    res.addField("X-Num", new Set(["c"]));
    expect(res.toHash()["x-num"]).toEqual(["a", "b", "c"]);
    res.set("X-Foo", null);
    expect(res.isKey("X-Foo")).toBe(false);
    expect(res.get("X-Foo")).toBeNull();
  });

  it("answers Content-Range as a Range", () => {
    const res = new Net.HTTPResponse("1.1", "206", "Partial Content");
    expect(res.contentRange()).toBeNull();
    expect(res.rangeLength()).toBeNull();
    res.set("Content-Range", "bytes 0-499/1000");
    expect(res.contentRange()).toEqual(new Range(0, 499));
    expect(res.rangeLength()).toBe(500);
  });

  it("drops the empty field after a last separator", () => {
    const res = new Net.HTTPResponse("1.1", "200", "OK");
    for (const [value, main, sub, type] of [
      ["text/", "text", null, "text"],
      ["/", "", null, ""],
      ["", "", null, ""],
      ["text/html; x=1", "text", "html", "text/html"],
      ["/html", "", "html", "/html"],
    ] as const) {
      res.set("Content-Type", value);
      expect([res.mainType(), res.subType(), res.contentType]).toEqual([main, sub, type]);
    }
    res.delete("Content-Type");
    res.set("Foo-", "1");
    res.set("-a--b-", "2");
    const names: string[] = [];
    res.eachCapitalized((key) => names.push(key));
    expect(names).toEqual(["Foo", "-A--B"]);
  });

  it("reads the header limits and sets form data on a response", () => {
    expect(Net.HTTPResponse.MAX_KEY_LENGTH).toBe(1024);
    expect(Net.HTTPResponse.MAX_FIELD_LENGTH).toBe(65536);
    expect(Net.HTTP.Post.MAX_KEY_LENGTH).toBe(1024);
    const res = new Net.HTTPResponse("1.1", "200", "OK");
    res.setFormData({ a: "1", b: "2" });
    expect(res.body).toBe("a=1&b=2");
    expect(res.contentType).toBe("application/x-www-form-urlencoded");
    res.setForm([["a", "1"]], "multipart/form-data");
    expect(res.body).toBeNull();
    expect(res.contentType).toBe("multipart/form-data");
  });

  it("a request and a response include Net::HTTPHeader", () => {
    const res = new Net.HTTPResponse("1.1", "200", "OK");
    expect(rbObjIsKindOf(new Net.HTTP.Get("/"), HTTPHeader)).toBe(true);
    expect(rbObjIsKindOf(res, HTTPHeader)).toBe(true);
    res.set("Content-Length", "x");
    expect(() => res.contentLength).toThrow("wrong Content-Length format");
  });

  it("set_debug_output receives the connection and wire traffic", async () => {
    const port = await listen(
      createServer((_req, res) => {
        res.writeHead(200, { "Content-Length": "2" });
        res.end("hi");
      }),
    );
    let out = "";
    const http = new Net.HTTP("127.0.0.1", port);
    http.setDebugOutput({ write: (s: string) => (out += s) });
    await http.get("/x");
    expect(out).toContain(`opening connection to 127.0.0.1:${port}...\nopened\n`);
    expect(out).toMatch(/<- "GET \/x HTTP\/1\.1\\r\\n.*Connection: close\\r\\n/);
    expect(out).toContain('-> "HTTP/1.1 200 OK\\r\\n"\n');
    expect(out).toContain('-> "Content-Length: 2\\r\\n"\n');
    expect(out).toContain('reading 2 bytes...\n-> "hi"\nread 2 bytes\n');
    expect(out).toContain("Conn close\n");
  });

  it("write_timeout= reaches the open socket and raises Net::WriteTimeout", async () => {
    const server = createNetServer((s) => s.pause());
    const port = await listen(server);
    const http = new Net.HTTP("127.0.0.1", port);
    await http.start();
    http.writeTimeout = 0.2;
    expect((http as unknown as { _socket: { writeTimeout: number } })._socket.writeTimeout).toBe(
      0.2,
    );
    await expect(http.post("/", "x".repeat(64 * 1024 * 1024))).rejects.toThrow(Net.WriteTimeout);
  });

  it("read_body streams each chunk through a ReadAdapter as it arrives", async () => {
    let release!: () => void;
    const released = new Promise<void>((r) => (release = r));
    const port = await listen(
      createServer((_req, res) => {
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.write("first");
        released.then(
          () => res.end("second"),
          () => res.destroy(),
        );
      }),
    );
    const http = new Net.HTTP("127.0.0.1", port);
    const chunks: string[] = [];
    await http.start(async (h) => {
      await h.request(
        new Net.HTTP.Get("/"),
        null,
        async (res: InstanceType<typeof Net.HTTPResponse>) => {
          await res.readBody(null, (c: Uint8Array) => {
            chunks.push(new TextDecoder().decode(c));
            release();
          });
          expect(res.body).toBeInstanceOf(Net.ReadAdapter);
        },
      );
    });
    expect(chunks).toEqual(["first", "second"]);
  });
});

describe("Net::HTTP over Net::BufferedIO", () => {
  it("opens TCP before SSL and closes the socket on a failed handshake", async () => {
    let closed = false;
    const port = await listen(
      createNetServer((s) => {
        s.on("close", () => (closed = true));
        s.once("data", () => s.write("HTTP/1.1 400 Bad Request\r\n\r\n"));
      }),
    );
    let out = "";
    const client = new Net.HTTP("127.0.0.1", port);
    client.useSsl = true;
    client.setDebugOutput({ write: (s: string) => (out += s) });
    const error = await client.post("/", "").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(OpenSSL.SSL.SSLError);
    expect(out).toBe(
      `opening connection to 127.0.0.1:${port}...\nopened\n` +
        `starting SSL for 127.0.0.1:${port}...\n` +
        `Conn close because of connect error ${(error as Error).message}\n`,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(closed).toBe(true);
  });

  it("debug_output shows the bytes the server received and sent", async () => {
    const sent = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nX-A: 1\r\n\r\nok";
    let received = "";
    const port = await listen(
      createNetServer((s) => {
        s.on("data", (c) => {
          received += c.toString("latin1");
          if (received.endsWith("body")) s.end(sent);
        });
      }),
    );
    let out = "";
    const http = new Net.HTTP("127.0.0.1", port);
    http.setDebugOutput({ write: (s: string) => (out += s) });
    const res = await http.post("/p", "body", { "Content-Type": "text/plain" });
    expect(res.code).toBe("200");
    const writes = [...out.matchAll(/^<- (.*)$/gm)].map((m) => JSON.parse(m[1]) as string);
    expect(writes.join("")).toBe(received);
    const reads = [...out.matchAll(/^-> (.*)$/gm)].map((m) => JSON.parse(m[1]) as string);
    expect(reads.join("")).toBe(sent);
    expect(reads.slice(0, 3)).toEqual([
      "HTTP/1.1 200 OK\r\n",
      "Content-Length: 2\r\n",
      "X-A: 1\r\n",
    ]);
  });

  it("reads a chunked response body", async () => {
    const port = await listen(
      createNetServer((s) =>
        s.once("data", () =>
          s.end(
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\nok\r\n1\r\n!\r\n0\r\n\r\n",
          ),
        ),
      ),
    );
    const res = await new Net.HTTP("127.0.0.1", port).get("/");
    expect(new TextDecoder().decode(res.body as Uint8Array)).toBe("ok!");
  });

  it("reads a header line split across socket reads", async () => {
    const port = await listen(
      createNetServer((s) =>
        s.once("data", () => {
          s.write("HTTP/1.1 200 OK\r\nX-A: 1");
          setTimeout(() => s.end("\r\nContent-Length: 2\r\n\r\nok"), 20);
        }),
      ),
    );
    const res = await new Net.HTTP("127.0.0.1", port).get("/");
    expect([res.get("x-a"), new TextDecoder().decode(res.body as Uint8Array)]).toEqual(["1", "ok"]);
  });

  it("raises Net::HTTPBadResponse for a wrong status line", async () => {
    const port = await listen(createNetServer((s) => s.once("data", () => s.end("nope\r\n\r\n"))));
    const http = new Net.HTTP("127.0.0.1", port);
    http.maxRetries = 0;
    await expect(http.get("/")).rejects.toThrow(Net.HTTPBadResponse);
  });

  function rawServer(until: (received: string) => boolean, reply: string) {
    const seen = { received: "" };
    const server = createNetServer((s) => {
      s.on("data", (c) => {
        seen.received += c.toString("latin1");
        if (until(seen.received)) s.end(reply);
      });
    });
    return { seen, server };
  }

  function source(...pieces: string[]) {
    return { read: () => pieces.shift() ?? null };
  }

  it("send_request_with_body_stream copies the stream after the header", async () => {
    const { seen, server } = rawServer(
      (r) => r.endsWith("hello world"),
      "HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n",
    );
    const port = await listen(server);
    const req = new Net.HTTP.Post("/p", { "Content-Type": "text/plain", "Content-Length": "11" });
    req.setBodyStream(source("hello ", "world"));
    const res = await new Net.HTTP("127.0.0.1", port).request(req);
    expect(res.code).toBe("200");
    expect(seen.received.startsWith("POST /p HTTP/1.1\r\n")).toBe(true);
    expect(seen.received).toContain("Content-Length: 11\r\n");
    expect(seen.received.endsWith("\r\n\r\nhello world")).toBe(true);
  });

  it("send_request_with_body_stream writes each read through Chunker when chunked", async () => {
    const { seen, server } = rawServer(
      (r) => r.endsWith("0\r\n\r\n"),
      "HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n",
    );
    const port = await listen(server);
    const req = new Net.HTTP.Post("/p", {
      "Content-Type": "text/plain",
      "Transfer-Encoding": "chunked",
    });
    expect(req.isChunked()).toBe(true);
    req.setBodyStream(source("hello ", "world"));
    await new Net.HTTP("127.0.0.1", port).request(req);
    expect(seen.received.endsWith("\r\n\r\n6\r\nhello \r\n5\r\nworld\r\n0\r\n\r\n")).toBe(true);
  });

  it("send_request_with_body_stream raises without Content-Length or chunked", async () => {
    const { server } = rawServer(() => false, "");
    const port = await listen(server);
    const req = new Net.HTTP.Post("/p");
    req.setBodyStream(source("x"));
    await expect(new Net.HTTP("127.0.0.1", port).request(req)).rejects.toThrow(
      "Content-Length not given and Transfer-Encoding is not `chunked'",
    );
  });

  it("request sends the proxy credentials to an http proxy", async () => {
    const seen: unknown[] = [];
    const port = await listen(
      createServer((req, res) => {
        seen.push(req.headers["proxy-authorization"]);
        res.end();
      }),
    );
    await new Net.HTTP("origin.invalid", 80, "127.0.0.1", port, "u", "p").get("/");
    await new Net.HTTP("origin.invalid", 80, "127.0.0.1", port, "u").get("/");
    await new Net.HTTP("origin.invalid", 80, "127.0.0.1", port).get("/");
    expect(seen).toEqual([`Basic ${btoa("u:p")}`, `Basic ${btoa("u:")}`, undefined]);
  });

  it("connect sends an empty proxy user to the tunnel", async () => {
    let head = "";
    const port = await listen(
      createNetServer((socket) => {
        socket.once("data", (chunk) => {
          head = String(chunk);
          socket.end("HTTP/1.1 407 Proxy Authentication Required\r\n\r\n");
        });
      }),
    );
    const http = new Net.HTTP("origin.invalid", 443, "127.0.0.1", port, "");
    http.useSsl = true;
    await expect(http.get("/")).rejects.toThrow("407");
    expect(head).toContain(`Proxy-Authorization: Basic ${btoa(":")}\r\n`);
  });

  it("edit_path sends an absolute URI through a proxy", async () => {
    const { seen, server } = rawServer(
      (r) => r.endsWith("\r\n\r\n"),
      "HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n",
    );
    const port = await listen(server);
    const http = new Net.HTTP("127.0.0.1", port, null);
    expect(await http.isProxy()).toBe(false);
    http.setProxyAddress("127.0.0.1");
    http.setProxyPort(port);
    expect(await http.isProxy()).toBe(true);
    await http.get("/x");
    expect(seen.received.startsWith(`GET http://127.0.0.1:${port}/x HTTP/1.1\r\n`)).toBe(true);
  });

  it("ipaddr= sets the address connect opens to, and raises once started", async () => {
    const { server } = rawServer(
      (r) => r.endsWith("\r\n\r\n"),
      "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok",
    );
    const port = await listen(server);
    const http = new Net.HTTP("backend.invalid", port, null);
    expect(http.ipaddr).toBeNull();
    http.ipaddr = "127.0.0.1";
    expect(http.ipaddr).toBe("127.0.0.1");
    await http.start();
    expect(http.ipaddr).toBe("127.0.0.1");
    expect(() => (http.ipaddr = "10.0.0.1")).toThrow(
      "ipaddr value changed, but session already started",
    );
    http.finish();
  });

  it("connect opens to the proxy address, not the target", async () => {
    const { seen, server } = rawServer(
      (r) => r.endsWith("\r\n\r\n"),
      "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok",
    );
    const port = await listen(server);
    const http = new Net.HTTP("backend.invalid", 8080, "127.0.0.1", port);
    expect(await http.proxyAddress()).toBe("127.0.0.1");
    const res = await http.get("/x");
    expect(res.code).toBe("200");
    expect(seen.received.startsWith("GET http://backend.invalid:8080/x HTTP/1.1\r\n")).toBe(true);
  });

  it("connect sends CONNECT with Proxy-Authorization for use_ssl and raises on a refusal", async () => {
    const { seen, server } = rawServer(
      (r) => r.endsWith("\r\n\r\n"),
      "HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n",
    );
    const port = await listen(server);
    const klass = Net.HTTP.Proxy("127.0.0.1", port, "us er", "pa:ss");
    expect(klass.isProxyClass()).toBe(true);
    expect(Net.HTTP.isProxyClass()).toBe(false);
    const http = new klass("backend.invalid", 443);
    http.useSsl = true;
    expect(await http.proxyUser()).toBe("us er");
    const error = await http.start().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Net.HTTPClientException);
    expect((error as InstanceType<typeof Net.HTTPClientException>).message).toBe(
      '407 "Proxy Authentication Required"',
    );
    expect(seen.received).toBe(
      "CONNECT backend.invalid:443 HTTP/1.1\r\nHost: backend.invalid:443\r\n" +
        `Proxy-Authorization: Basic ${btoa("us er:pa:ss")}\r\n\r\n`,
    );
  });

  it("find_proxy reads *_proxy and honours no_proxy and loopback", async () => {
    const uri = URI.parse("http://10.0.0.1/");
    const env = { http_proxy: "http://proxy.example:3128" };
    expect(String(await uri.findProxy(env))).toBe("http://proxy.example:3128");
    expect(await uri.findProxy({})).toBeNull();
    expect(await uri.findProxy({ ...env, no_proxy: "10.0.0.0/8" })).toBeNull();
    expect(await uri.findProxy({ ...env, NO_PROXY: "other.example, 10.0.0.1" })).toBeNull();
    expect(await URI.parse("http://127.0.0.1/").findProxy(env)).toBeNull();
    expect(
      String(await URI.parse("https://10.0.0.1/").findProxy({ HTTPS_PROXY: "http://s:1" })),
    ).toBe("http://s:1");
    expect(
      await URI.parse("http://10.0.0.1/").findProxy({ REQUEST_METHOD: "GET", HTTP_PROXY: "x" }),
    ).toBeNull();
  });

  it("wait_for_continue answers a final response without sending the body", async () => {
    const { seen, server } = rawServer(
      (r) => r.endsWith("\r\n\r\n"),
      "HTTP/1.1 417 Expectation Failed\r\nContent-Length: 0\r\n\r\n",
    );
    const port = await listen(server);
    const http = new Net.HTTP("127.0.0.1", port);
    http.continueTimeout = 5;
    const res = await http.post("/p", "body", {
      Expect: "100-continue",
      "Content-Type": "text/plain",
    });
    expect(res.code).toBe("417");
    expect(seen.received.endsWith("\r\n\r\n")).toBe(true);
  });

  it("reads the body after the server has closed its end", async () => {
    const { server } = rawServer(() => true, "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok");
    const port = await listen(server);
    let body: unknown;
    await new Net.HTTP("127.0.0.1", port).request(new Net.HTTP.Get("/"), null, async (res) => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      body = await res.readBody();
    });
    expect(new TextDecoder().decode(body as Uint8Array)).toBe("ok");
  });

  it("set_form posts urlencoded params", async () => {
    const { seen, server } = rawServer(
      (r) => r.endsWith("a=1&b=x+y"),
      "HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n",
    );
    const port = await listen(server);
    const req = new Net.HTTP.Post("/f");
    req.setForm([
      ["a", 1],
      ["b", "x y"],
    ]);
    await new Net.HTTP("127.0.0.1", port).request(req);
    expect(seen.received).toContain("Content-Type: application/x-www-form-urlencoded\r\n");
    expect(seen.received).toContain("Content-Length: 9\r\n");
  });

  it("set_form_data replaces the separator and sets the body", () => {
    const req = new Net.HTTP.Post("/f");
    req.setFormData({ a: "1", b: "2" }, ";");
    expect([req.body, req.contentType]).toEqual(["a=1;b=2", "application/x-www-form-urlencoded"]);
    req.formData = { c: "3" };
    expect(req.body).toBe("c=3");
    expect(() => req.setForm({}, "text/plain")).toThrow("invalid enctype: text/plain");
  });

  const multipart =
    '--B\r\nContent-Disposition: form-data; name="a"\r\n\r\n1\r\n' +
    '--B\r\nContent-Disposition: form-data; name="f\\"q"; filename="t.txt"\r\n' +
    "Content-Type: text/plain\r\n\r\nhello\r\n--B--\r\n";

  it("set_form posts multipart form data with a Content-Length", async () => {
    const { seen, server } = rawServer(
      (r) => r.endsWith("--B--\r\n"),
      "HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n",
    );
    const port = await listen(server);
    const req = new Net.HTTP.Post("/m");
    req.setForm(
      [
        ["a", "1"],
        ['f"q', source("hello"), { filename: "t.txt", contentType: "text/plain" }],
      ],
      "multipart/form-data",
      { boundary: "B" },
    );
    await new Net.HTTP("127.0.0.1", port).request(req);
    expect(seen.received).toContain("Content-Type: multipart/form-data; boundary=B\r\n");
    expect(seen.received).toContain(`Content-Length: ${multipart.length}\r\n`);
    expect(seen.received.endsWith(`\r\n\r\n${multipart}`)).toBe(true);
  });

  it("set_form posts chunked multipart form data", async () => {
    const { seen, server } = rawServer(
      (r) => r.endsWith("0\r\n\r\n"),
      "HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n",
    );
    const port = await listen(server);
    const req = new Net.HTTP.Post("/m", { "Transfer-Encoding": "chunked" });
    req.setForm([["a", "1"]], "multipart/form-data", { boundary: "B" });
    await new Net.HTTP("127.0.0.1", port).request(req);
    const body = '--B\r\nContent-Disposition: form-data; name="a"\r\n\r\n1\r\n--B--\r\n';
    expect(
      seen.received.endsWith(`\r\n\r\n${body.length.toString(16)}\r\n${body}\r\n0\r\n\r\n`),
    ).toBe(true);
  });

  it("protocol and unreachable errors are seated", () => {
    expect(new Net.ProtocolError("x")).toBeInstanceOf(Error);
    expect(new Errno.EHOSTUNREACH().message).toBe("No route to host");
    expect(new Errno.ENETUNREACH("a").message).toBe("Network is unreachable - a");
    expect(new Errno.ENOTSOCK().message).toBe("Socket operation on non-socket");
    expect(new Errno.ENOTSOCK().errno).toBe(88);
  });
});

describe("Net::HTTPResponse content_type (trails)", () => {
  it("joins main_type and sub_type, without parameters", () => {
    const res = new Net.HTTPResponse("1.1", "200", "OK");
    expect(res.contentType).toBeNull();
    res.set("Content-Type", " Text/HTML ; charset=utf-8");
    expect(res.mainType()).toBe("Text");
    expect(res.subType()).toBe("HTML");
    expect(res.contentType).toBe("Text/HTML");
    res.set("Content-Type", "text");
    expect(res.subType()).toBeNull();
    expect(res.contentType).toBe("text");
  });
});
