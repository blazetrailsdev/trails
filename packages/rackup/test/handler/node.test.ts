import { describe, it, expect, onTestFinished, vi } from "vitest";
import type { IncomingMessage, Server } from "node:http";
import { connect, type Socket } from "node:net";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { HttpRequest, HttpResponse, StringIO } from "@blazetrails/ruby-compat";
import * as Ruby from "@blazetrails/ruby-compat";
import { b, stderr, stdout, strNew, TCPSocket, Thread } from "@blazetrails/ruby-compat";
import type { RackApp, RackBody, RackEnv, RackMiddleware } from "@blazetrails/rack";
import { Files, Lint, RACK_HIJACK, RACK_INPUT, RACK_IS_HIJACK } from "@blazetrails/rack";
import { Node } from "../../lib/handler/node.js";

async function serving(
  app: RackApp | RackMiddleware,
  body: (url: string) => Promise<void>,
): Promise<void> {
  const server = await Node.start(app, { Port: 0, Host: "127.0.0.1" });
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : 0;
  try {
    await body(`http://127.0.0.1:${port}`);
  } finally {
    await Node.shutdown();
  }
}

async function envFor(path: string, init?: RequestInit): Promise<RackEnv> {
  let env: RackEnv = {};
  await serving(
    async (e) => {
      env = e;
      return [200, {}, [""]];
    },
    async (url) => void (await fetch(`${url}${path}`, init)),
  );
  return env;
}

async function mockReq(req: Partial<HttpRequest>): Promise<HttpRequest> {
  const listeners: Record<string, ((...args: never[]) => void)[]> = {};
  const built = {
    method: "GET",
    url: "/",
    httpVersion: "1.1",
    headers: { host: "localhost:3000" },
    socket: { remoteAddress: "127.0.0.1" },
    on(event: string, listener: (...args: never[]) => void) {
      (listeners[event] ??= []).push(listener);
      return built;
    },
    destroy() {},
    ...req,
  } as unknown as HttpRequest;
  setTimeout(() => {
    for (const listener of listeners["end"] ?? []) listener();
  }, 0);
  return built;
}

async function metaVars(req: Partial<HttpRequest>): Promise<RackEnv> {
  const app: RackApp = async () => [200, {}, [""]];
  return new Node(app).metaVars(await mockReq(req));
}

describe("Rack::Handler::Node", () => {
  it("builds a Rack env from a basic GET request", async () => {
    const env = await envFor("/users?page=2");

    expect(env.REQUEST_METHOD).toBe("GET");
    expect(env.PATH_INFO).toBe("/users");
    expect(env.QUERY_STRING).toBe("page=2");
    expect(env.HTTP_HOST).toBe(env.SERVER_NAME + ":" + env.SERVER_PORT);
    expect(env["rack.url_scheme"]).toBe("http");
    expect(env.GATEWAY_INTERFACE).toBe("CGI/1.1");
    expect(env.SCRIPT_NAME).toBe("");
    expect(env.REQUEST_URI).toBe(`http://${env.HTTP_HOST as string}/users?page=2`);
    expect(env.REQUEST_PATH).toBe("/users");
    expect(env.SERVER_PROTOCOL).toBe("HTTP/1.1");
    expect(env.REMOTE_ADDR).toBe("127.0.0.1");
    expect(env.REMOTE_HOST).toBe("127.0.0.1");
    expect(env).not.toHaveProperty("REMOTE_USER");
  });

  it("handle OPTIONS * requests through the Rack app", async () => {
    const app: RackApp = async (env) =>
      env.REQUEST_METHOD === "OPTIONS" && env.PATH_INFO === "*" && env.REQUEST_PATH === "*"
        ? [200, { allow: "GET,HEAD,POST,PUT,DELETE,OPTIONS" }, [""]]
        : [404, { "content-type": "text/plain" }, ["Not Found"]];

    await serving(new Lint(app), async (url) => {
      const { hostname, port } = new URL(url);
      const response = await new Promise<string>((resolve, reject) => {
        let data = "";
        const socket = connect(Number(port), hostname, () =>
          socket.write(`OPTIONS * HTTP/1.1\r\nHost: ${hostname}\r\nConnection: close\r\n\r\n`),
        );
        socket.on("data", (chunk) => (data += String(chunk)));
        socket.on("end", () => resolve(data));
        socket.on("error", reject);
      });
      expect(response).toMatch(/HTTP\/1.1 200/);
      expect(response).toMatch(/Allow: GET,HEAD,POST,PUT,DELETE,OPTIONS/i);
    });
  });

  it("reads request body", async () => {
    const env = await envFor("/users", { method: "POST", body: '{"name":"dean"}' });

    expect(env.REQUEST_METHOD).toBe("POST");
    const input = env["rack.input"] as StringIO;
    expect(typeof input.read).toBe("function");
    expect(input.read()).toEqual(b('{"name":"dean"}'));
  });

  it("reads a binary request body byte-identically", async () => {
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f,
      0x15, 0xc4, 0x89,
    ]);
    const env = await envFor("/upload", {
      method: "POST",
      body: png,
      headers: { "content-type": "application/octet-stream" },
    });

    const input = env["rack.input"] as StringIO<Uint8Array>;
    expect(input.size()).toBe(png.length);
    const read = input.read();
    expect(Array.from(read)).toEqual(Array.from(png));
  });

  it("maps content-type and content-length to CGI keys", async () => {
    const env = await envFor("/", {
      method: "POST",
      body: "a=1",
      headers: { "content-type": "application/json" },
    });

    expect(env.CONTENT_TYPE).toBe("application/json");
    expect(env.CONTENT_LENGTH).toBe("3");
    expect(env).not.toHaveProperty("HTTP_CONTENT_TYPE");
    expect(env).not.toHaveProperty("HTTP_CONTENT_LENGTH");
  });

  it("maps other headers to HTTP_ prefixed keys", async () => {
    const env = await envFor("/", { headers: { "x-request-id": "abc-123", accept: "text/html" } });

    expect(env.HTTP_X_REQUEST_ID).toBe("abc-123");
    expect(env.HTTP_ACCEPT).toBe("text/html");
  });

  it("normalizes array header values to comma-separated strings", async () => {
    const env = await metaVars({ headers: { host: "x", "set-cookie": ["a=1", "b=2"] } });

    expect(env.HTTP_SET_COOKIE).toBe("a=1, b=2");
  });

  it("skips undefined header values", async () => {
    const env = await metaVars({ headers: { host: "x", "x-undefined": undefined } });

    expect(env).not.toHaveProperty("HTTP_X_UNDEFINED");
  });

  it("sets rack.url_scheme to https for TLS sockets", async () => {
    const env = await metaVars({ socket: { remoteAddress: "127.0.0.1", encrypted: true } });

    expect(env.HTTPS).toBe("on");
    expect(env.REQUEST_URI).toBe("https://localhost:3000/");
  });

  it("collapses leading slashes rather than reading an authority", async () => {
    const env = await metaVars({ url: "//evil.example/x" });

    expect(env.REQUEST_URI).toBe("http://localhost:3000/evil.example/x");
    expect(env.PATH_INFO).toBe("/evil.example/x");
  });

  it("skips rack. headers and keeps set-cookie repeatable", async () => {
    const headers = {
      "rack.protocol": "websocket",
      "set-cookie": ["a=1", "b=2"],
      vary: ["accept", "origin"],
    } as unknown as Record<string, string>;

    await serving(
      async () => [200, headers, [""]],
      async (url) => {
        const response = await fetch(url);

        expect(response.headers.get("rack.protocol")).toBeNull();
        expect(response.headers.getSetCookie()).toEqual(["a=1", "b=2"]);
        expect(response.headers.get("vary")).toBe("accept, origin");
      },
    );
  });

  it("writes the bytes of a binary header value", async () => {
    const location = new TextEncoder().encode("/café");

    await serving(
      async () => [302, { location }, [""]],
      async (url) => {
        const response = await fetch(url, { redirect: "manual" });

        expect(response.headers.get("location")).toBe(String.fromCharCode(...location));
      },
    );
  });

  it("writes the bytes of each binary element of an array header value", async () => {
    const cookie = new TextEncoder().encode("a=é");

    await serving(
      async () => [200, { "set-cookie": [cookie], vary: [new TextEncoder().encode("é")] }, [""]],
      async (url) => {
        const response = await fetch(url);

        expect(response.headers.getSetCookie()).toEqual([String.fromCharCode(...cookie)]);
        expect(response.headers.get("vary")).toBe("Ã©");
      },
    );
  });

  it("leaves out a response header whose value is nil", async () => {
    const headers = { "x-rev": undefined, "x-version": "0" } as unknown as Record<string, string>;

    await serving(
      async () => [200, headers, [""]],
      async (url) => {
        const response = await fetch(url);

        expect(response.status).toBe(200);
        expect(response.headers.has("x-rev")).toBe(false);
        expect(response.headers.get("x-version")).toBe("0");
      },
    );
  });

  it("keeps the raw path request_uri carries", async () => {
    const env = await envFor("/a%20b/c");

    expect(env.PATH_INFO).toBe("/a%20b/c");
    expect(env.REQUEST_PATH).toBe("/a%20b/c");
    expect(env.REQUEST_URI).toBe(`http://${env.HTTP_HOST as string}/a%20b/c`);
  });

  it("closes the body when the response cannot be written", async () => {
    let closed = false;
    const body = {
      async *[Symbol.asyncIterator]() {
        yield "never";
      },
      async return() {
        closed = true;
        return { done: true as const, value: undefined };
      },
    };
    const app: RackApp = async () => [200, {}, body];
    const boom = new Error("headers already sent");
    const res = {
      writeHead() {
        throw boom;
      },
      write() {},
      end() {},
    };

    await expect(
      new Node(app).service(await mockReq({}), res as unknown as HttpResponse),
    ).rejects.toThrow(boom);
    expect(closed).toBe(true);
  });

  function streamingRes() {
    const listeners: Record<string, (() => void)[]> = {};
    const written: unknown[] = [];
    const res = {
      writable: true,
      writeHead() {},
      write(chunk: unknown) {
        written.push(chunk);
        return res.writable;
      },
      end() {},
      on(event: string, listener: () => void) {
        (listeners[event] ??= []).push(listener);
      },
      removeListener() {},
      emit(event: string) {
        for (const listener of listeners[event] ?? []) listener();
      },
    };
    return { res, written };
  }

  const POOL_THREADS = 5;

  function abandon(url: string, request: string): Promise<Socket> {
    const socket = connect(Number(new URL(url).port), "127.0.0.1");
    return new Promise((resolve) =>
      socket.once("connect", () => {
        socket.write(request);
        resolve(socket);
      }),
    );
  }

  function serverRequests(path: string): { arrived: () => number; closed: () => number } {
    let arrived = 0;
    let closed = 0;
    (Node.server as unknown as Server).on("request", (req: IncomingMessage) => {
      if (req.url !== path) return;
      arrived += 1;
      req.on("close", () => (closed += 1));
    });
    return { arrived: () => arrived, closed: () => closed };
  }

  it("frees the pool thread of a queued request whose client hung up", async () => {
    let busy = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    await serving(
      async (env) => {
        if (env.PATH_INFO === "/hold") {
          busy += 1;
          await gate;
        }
        return [200, { "content-length": "2" }, ["ok"]];
      },
      async (url) => {
        const queued = serverRequests("/abandoned");
        const held = Array.from({ length: POOL_THREADS }, () =>
          fetch(`${url}/hold`).then((r) => r.text()),
        );
        await vi.waitFor(() => expect(busy).toBe(POOL_THREADS));

        const abandoned = await Promise.all(
          Array.from({ length: POOL_THREADS }, () =>
            abandon(url, "GET /abandoned HTTP/1.1\r\nhost: 127.0.0.1\r\n\r\n"),
          ),
        );
        await vi.waitFor(() => expect(queued.arrived()).toBe(POOL_THREADS));
        for (const socket of abandoned) socket.destroy();
        await vi.waitFor(() => expect(queued.closed()).toBe(POOL_THREADS));

        release();
        await Promise.all(held);
        const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
        expect(await res.text()).toBe("ok");
      },
    );
  });

  it("frees the pool thread of a request whose client hung up mid-response", async () => {
    let answering = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    await serving(
      async (env) => {
        if (env.PATH_INFO === "/abandoned") {
          answering += 1;
          await gate;
        }
        return [200, { "content-length": "2" }, ["ok"]];
      },
      async (url) => {
        const requests = serverRequests("/abandoned");
        const abandoned = await Promise.all(
          Array.from({ length: POOL_THREADS }, () =>
            abandon(url, "GET /abandoned HTTP/1.1\r\nhost: 127.0.0.1\r\n\r\n"),
          ),
        );
        await vi.waitFor(() => expect(answering).toBe(POOL_THREADS));
        for (const socket of abandoned) socket.destroy();
        await vi.waitFor(() => expect(requests.closed()).toBe(POOL_THREADS));

        release();
        const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
        expect(await res.text()).toBe("ok");
      },
    );
  });

  it("drops a request whose client hung up mid-body, quietly, and serves the next", async () => {
    const written: string[] = [];
    const spy = vi.spyOn(stderr, "write").mockImplementation((chunk) => {
      written.push(String(chunk));
      return true;
    });
    try {
      await serving(
        async () => [200, { "content-length": "2" }, ["ok"]],
        async (url) => {
          const requests = serverRequests("/upload");
          const abandoned = await Promise.all(
            Array.from({ length: POOL_THREADS }, () =>
              abandon(
                url,
                "POST /upload HTTP/1.1\r\nhost: 127.0.0.1\r\ncontent-length: 100\r\n\r\npartial",
              ),
            ),
          );
          await vi.waitFor(() => expect(requests.arrived()).toBe(POOL_THREADS));
          for (const socket of abandoned) socket.destroy();
          await vi.waitFor(() => expect(requests.closed()).toBe(POOL_THREADS));

          const res = await fetch(url, { signal: AbortSignal.timeout(1000) });
          expect(await res.text()).toBe("ok");
        },
      );
    } finally {
      spy.mockRestore();
    }
    expect(written).toEqual([]);
  });

  it("closes a stalled streamed body once the client disconnects", async () => {
    let closed = false;
    let release: () => void = () => {};
    const body = {
      async *[Symbol.asyncIterator]() {
        yield "first";
        await new Promise<void>((resolve) => (release = resolve));
      },
      close() {
        closed = true;
        release();
      },
    };
    const app: RackApp = async () => [200, {}, body];
    const { res, written } = streamingRes();
    const serving = new Node(app).service(await mockReq({}), res as unknown as HttpResponse);
    await vi.waitFor(() => expect(written).toEqual(["first"]));
    res.emit("close");
    await serving;
    expect(closed).toBe(true);
  });

  it("waits for drain before reading the next chunk of a streamed body", async () => {
    let pulled = 0;
    const body = {
      async *[Symbol.asyncIterator]() {
        for (const chunk of ["a", "b"]) {
          pulled += 1;
          yield chunk;
        }
      },
    };
    const app: RackApp = async () => [200, {}, body];
    const { res, written } = streamingRes();
    res.writable = false;
    const serving = new Node(app).service(await mockReq({}), res as unknown as HttpResponse);
    await vi.waitFor(() => expect(written).toEqual(["a"]));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(pulled).toBe(1);
    res.writable = true;
    res.emit("drain");
    await serving;
    expect(written).toEqual(["a", "b"]);
  });

  function captureStderr(): { lines: string[]; restore: () => void } {
    const lines: string[] = [];
    const spy = vi.spyOn(stderr, "write").mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    return { lines, restore: () => spy.mockRestore() };
  }

  it("keeps an idle connection for Puma's default persistent_timeout, with headersTimeout above it", async () => {
    const server = await Node.start(async () => [200, {}, ["ok"]], { Port: 0, Host: "127.0.0.1" });
    try {
      expect(server.keepAliveTimeout).toBe(65_000);
      expect(server.headersTimeout).toBe(66_000);
    } finally {
      await Node.shutdown();
    }
  });

  it("reads persistentTimeout from the config file, and the rackup option overrides it", async () => {
    const configFiles = `${import.meta.dirname}/../fixtures/persistent-timeout.mjs`;
    const app = async (): Promise<[number, object, string[]]> => [200, {}, ["ok"]];
    let server = await Node.start(app, { Port: 0, Host: "127.0.0.1", configFiles });
    try {
      expect(server.keepAliveTimeout).toBe(30_000);
      expect(server.headersTimeout).toBe(31_000);
    } finally {
      await Node.shutdown();
    }
    server = await Node.start(app, {
      Port: 0,
      Host: "127.0.0.1",
      configFiles,
      persistentTimeout: 75,
    });
    try {
      expect(server.keepAliveTimeout).toBe(75_000);
    } finally {
      await Node.shutdown();
    }
  });

  it("keeps an idle connection open past 5 s when persistentTimeout is set", async () => {
    const server = await Node.start(async () => [200, { "content-length": "2" }, ["ok"]], {
      Port: 0,
      Host: "127.0.0.1",
      persistentTimeout: 75,
    });
    const address = server.address();
    const port = address && typeof address === "object" ? address.port : 0;
    const socket = connect(port, "127.0.0.1");
    try {
      let received = "";
      let closed = false;
      socket.on("data", (chunk) => (received += String(chunk)));
      socket.on("close", () => (closed = true));
      const request = "GET / HTTP/1.1\r\nhost: localhost\r\n\r\n";
      socket.write(request);
      await vi.waitFor(() => expect(received).toContain("\r\n\r\nok"));
      await new Promise((resolve) => setTimeout(resolve, 5500));

      expect(closed).toBe(false);
      received = "";
      socket.write(request);
      await vi.waitFor(() => expect(received).toContain("200 OK"));
    } finally {
      socket.destroy();
      await Node.shutdown();
    }
  }, 15000);

  it("runs requests on long-lived pool threads, clearing each request's thread locals", async () => {
    const seen: unknown[] = [];
    const threads = new Set<Thread>();
    await serving(
      async () => {
        const thread = Thread.current();
        threads.add(thread);
        seen.push(thread.get("request_id"));
        thread.set("request_id", seen.length);
        return [200, { "content-length": "2" }, ["ok"]];
      },
      async (url) => {
        for (let i = 0; i < 3; i++) await (await fetch(url)).text();
      },
    );
    expect(seen).toEqual([null, null, null]);
    expect(threads.size).toBe(1);
    expect([...threads][0]).not.toBe(Thread.main);
  });

  it("gives concurrent requests a pool thread each", async () => {
    const threads: Thread[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    await serving(
      async () => {
        threads.push(Thread.current());
        if (threads.length === 2) release();
        await gate;
        return [200, { "content-length": "2" }, ["ok"]];
      },
      async (url) => {
        await Promise.all([fetch(url).then((r) => r.text()), fetch(url).then((r) => r.text())]);
      },
    );
    expect(threads).toHaveLength(2);
    expect(threads[0]).not.toBe(threads[1]);
  });

  it("answers 500 when the app raises on an ordinary request", async () => {
    const log = captureStderr();
    try {
      await serving(
        async () => {
          throw new Error("boom");
        },
        async (url) => {
          const response = await fetch(`${url}/up`);

          expect(response.status).toBe(500);
          expect(response.headers.get("content-length")).toBe("0");
          expect(await response.text()).toBe("");
        },
      );
    } finally {
      log.restore();
    }

    expect(log.lines.join("")).toContain("boom");
  });

  it("fails the request, without hanging, when the body raises after the head is sent", async () => {
    const log = captureStderr();
    let failed = false;
    try {
      await serving(
        async () => [
          200,
          { "content-type": "text/plain" },
          {
            async *[Symbol.asyncIterator]() {
              yield "first";
              throw new Error("mid-body");
            },
          },
        ],
        async (url) => {
          try {
            const response = await fetch(`${url}/stream`);
            await response.text();
          } catch {
            failed = true;
          }
        },
      );
    } finally {
      log.restore();
    }

    expect(failed).toBe(true);
    expect(log.lines.join("")).toContain("mid-body");
  });

  it("keeps a complete response when closing the body raises", async () => {
    const log = captureStderr();
    const payload = "x".repeat(4 * 1024 * 1024);
    let body = "";
    let status = 0;
    try {
      await serving(
        async () => [
          200,
          { "content-type": "text/plain" },
          {
            async *[Symbol.asyncIterator]() {
              yield payload;
            },
            close() {
              throw new Error("close raised");
            },
          } as unknown as RackBody,
        ],
        async (url) => {
          const response = await fetch(`${url}/closes`);
          status = response.status;
          body = await response.text();
        },
      );
    } finally {
      log.restore();
    }

    expect(status).toBe(200);
    expect(body.length).toBe(payload.length);
    expect(log.lines.join("")).toContain("close raised");
  });

  it("sends an array body with the content-length of its bytes", async () => {
    const app: RackApp = async () => [
      200,
      { "content-type": "text/plain" },
      ["caf\u00e9 ", "\u2713"],
    ];

    await serving(app, async (url) => {
      const response = await fetch(url);

      expect(response.headers.get("content-length")).toBe("9");
      expect(response.headers.get("transfer-encoding")).toBeNull();
      expect(await response.text()).toBe("caf\u00e9 \u2713");
    });
  });

  describe("a binary String body", () => {
    const octets = Uint8Array.from([0x1f, 0x8b, 0x08, 0x00, 0xff, 0xc3, 0xa9, 0x80]);
    const chunk = strNew(octets);

    it("is sent as its own bytes from an Array, with their content-length", async () => {
      await serving(
        async () => [200, {}, [chunk, "ok"]],
        async (url) => {
          const response = await fetch(url);

          expect(response.headers.get("content-length")).toBe("10");
          expect(Buffer.from(await response.arrayBuffer())).toEqual(
            Buffer.concat([octets, Buffer.from("ok")]),
          );
        },
      );
    });

    const hijack = (method: "write" | "writeNonblock") => ({
      "rack.hijack": (stream: TCPSocket) => {
        stream[method](chunk);
        stream.closeWrite();
      },
    });
    const streamed = (async function* () {
      yield chunk;
    })();

    it.each([
      ["from a streamed body", {}, streamed],
      ["by a hijacked stream's write", hijack("write"), []],
      ["by a hijacked stream's writeNonblock", hijack("writeNonblock"), []],
    ])("is sent as its own bytes %s", async (_, headers, body) => {
      await serving(
        async () => [200, headers, body],
        async (url) =>
          expect(Buffer.from(await (await fetch(url)).arrayBuffer())).toEqual(Buffer.from(octets)),
      );
    });

    it("is sent as its own bytes in answer to an upgrade", async () => {
      await serving(
        async () => [404, {}, [chunk]],
        async (url) => {
          const { hostname, port } = new URL(url);
          const received = await new Promise<Buffer>((resolve, reject) => {
            const parts: Buffer[] = [];
            const socket = connect(Number(port), hostname, () =>
              socket.write(
                "GET /cable HTTP/1.1\r\nhost: x\r\nconnection: Upgrade\r\nupgrade: websocket\r\n\r\n",
              ),
            );
            socket.on("data", (part: Buffer) => parts.push(part));
            socket.on("end", () => resolve(Buffer.concat(parts)));
            socket.on("error", reject);
          });

          expect(received.subarray(-octets.length)).toEqual(Buffer.from(octets));
        },
      );
    });
  });

  it("keeps the content-length an app sets", async () => {
    const app: RackApp = async () => [200, { "content-length": "2" }, ["ok"]];

    await serving(app, async (url) => {
      const response = await fetch(url);

      expect(response.headers.get("content-length")).toBe("2");
      expect(await response.text()).toBe("ok");
    });
  });

  it("sends no computed content-length for a reset-content status", async () => {
    const app: RackApp = async () => [205, {}, []];

    await serving(app, async (url) => {
      const response = await fetch(url);

      expect(response.status).toBe(205);
      expect(response.headers.get("content-length")).toBeNull();
    });
  });

  it("sends no computed content-length for a no-content status", async () => {
    const app: RackApp = async () => [204, {}, []];

    await serving(app, async (url) => {
      const response = await fetch(url);

      expect(response.status).toBe(204);
      expect(response.headers.get("content-length")).toBeNull();
    });
  });

  it("streams a multi-chunk body", async () => {
    const app: RackApp = async () => [
      201,
      { "content-type": "text/plain" },
      (async function* () {
        yield "one";
        yield "two";
      })(),
    ];

    await serving(app, async (url) => {
      const response = await fetch(url);

      expect(response.status).toBe(201);
      expect(response.headers.get("content-type")).toBe("text/plain");
      expect(await response.text()).toBe("onetwo");
      expect(response.headers.get("transfer-encoding")).toBe("chunked");
    });
  });

  describe("static files", () => {
    const utf8 = Buffer.from(
      "// em dash \u2014 caf\u00e9 \u65e5\u672c\u8a9e\nexport const x = 1;\n".repeat(700),
    );
    const png = Buffer.from(Array.from({ length: 20000 }, (_, i) => (i * 131 + 7) % 256));

    async function servingFiles(body: (url: string) => Promise<void>): Promise<void> {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "rack-handler-node-"));
      fs.writeFileSync(path.join(root, "app.js"), utf8);
      fs.writeFileSync(path.join(root, "image.png"), png);
      const files = new Files(root);
      try {
        await serving(files, body);
      } finally {
        fs.rmSync(root, { recursive: true });
      }
    }

    it("serves a file of multi-byte UTF-8 byte-identically", async () => {
      await servingFiles(async (url) => {
        const response = await fetch(`${url}/app.js`);
        const received = Buffer.from(await response.arrayBuffer());

        expect(response.status).toBe(200);
        expect(response.headers.get("content-length")).toBe(String(received.length));
        expect(received.equals(utf8)).toBe(true);
      });
    });

    it("serves a file of arbitrary bytes byte-identically", async () => {
      await servingFiles(async (url) => {
        const response = await fetch(`${url}/image.png`);
        const received = Buffer.from(await response.arrayBuffer());

        expect(response.headers.get("content-length")).toBe(String(received.length));
        expect(received.equals(png)).toBe(true);
      });
    });

    it("serves exactly the bytes a range request asks for", async () => {
      await servingFiles(async (url) => {
        for (const [name, bytes] of [
          ["app.js", utf8],
          ["image.png", png],
        ] as const) {
          const response = await fetch(`${url}/${name}`, { headers: { range: "bytes=9-9000" } });
          const received = Buffer.from(await response.arrayBuffer());

          expect(response.status).toBe(206);
          expect(response.headers.get("content-range")).toBe(`bytes 9-9000/${bytes.length}`);
          expect(response.headers.get("content-length")).toBe(String(received.length));
          expect(received.equals(bytes.subarray(9, 9001))).toBe(true);
        }
      });
    });

    it("serves a multipart range response at its declared length", async () => {
      await servingFiles(async (url) => {
        const response = await fetch(`${url}/app.js`, {
          headers: { range: "bytes=9-20, 8200-8300" },
        });
        const received = Buffer.from(await response.arrayBuffer());

        expect(response.status).toBe(206);
        expect(response.headers.get("content-length")).toBe(String(received.length));
        expect(received.includes(utf8.subarray(9, 21))).toBe(true);
        expect(received.includes(utf8.subarray(8200, 8301))).toBe(true);
      });
    });
  });

  it("writes a rendered view of non-ASCII text as UTF-8", async () => {
    const view = "<p>em dash \u2014 caf\u00e9 \u65e5\u672c\u8a9e</p>";
    const app: RackApp = async () => [200, { "content-type": "text/html; charset=utf-8" }, [view]];

    await serving(app, async (url) => {
      const received = Buffer.from(await (await fetch(url)).arrayBuffer());

      expect(received.equals(Buffer.from(view, "utf8"))).toBe(true);
    });
  });

  describe("ordinary requests", () => {
    it("offers rack.hijack? and a callable rack.hijack", async () => {
      const env = await envFor("/users");

      expect(env[RACK_IS_HIJACK]).toBe(true);
      expect(typeof env[RACK_HIJACK]).toBe("function");
    });

    it("full-hijacks through Rack::Lint and gets a TCPSocket", async () => {
      let lintError: unknown = null;
      let io: unknown = null;
      const linted = new Lint(async (env) => {
        io = (env[RACK_HIJACK] as () => TCPSocket)();
        (io as TCPSocket).write("HTTP/1.1 204 No Content\r\nconnection: close\r\n\r\n");
        (io as TCPSocket).closeWrite();
        return [200, { "content-type": "text/plain" }, [""]];
      });
      await serving(
        async (e) => {
          try {
            return await linted.call(e);
          } catch (error) {
            lintError = error;
            return [500, {}, [""]];
          }
        },
        async (url) => void (await rawGet(url, "/linted")),
      );

      expect(lintError).toBeNull();
      expect(io).toBeInstanceOf(TCPSocket);
    });

    it("passes Rack::Lint with the handler's own rack.errors", async () => {
      let lintError: unknown = null;
      let text = "";
      const linted = new Lint(async () => [200, { "content-type": "text/plain" }, ["ok"]]);
      await serving(
        async (e) => {
          try {
            return await linted.call(e);
          } catch (error) {
            lintError = error;
            return [500, {}, [""]];
          }
        },
        async (url) => {
          text = (await rawGet(url, "/linted")).text;
        },
      );

      expect(lintError).toBeNull();
      expect(text).toContain("200");
    });

    it("lets the app full-hijack a GET and write a raw HTTP/1 response itself", async () => {
      let text = "";
      await serving(
        async (env) => {
          const io = (env[RACK_HIJACK] as () => TCPSocket)();
          io.write(
            "HTTP/1.1 418 I'm a teapot\r\ncontent-length: 5\r\nconnection: close\r\n\r\nshort",
          );
          io.closeWrite();
          return [200, {}, ["never written"]];
        },
        async (url) => {
          ({ text } = await rawGet(url, "/teapot"));
        },
      );

      expect(text).toBe(
        "HTTP/1.1 418 I'm a teapot\r\ncontent-length: 5\r\nconnection: close\r\n\r\nshort",
      );
    });

    it("writes the head, hands the stream to a rack.hijack response header, and lets it see the client go", async () => {
      let hijacked!: Thread;
      let sawClose!: () => void;
      const clientGone = new Promise<void>((resolve) => (sawClose = resolve));
      let text = "";
      await serving(
        async () => [
          200,
          {
            "content-type": "text/event-stream",
            "rack.hijack": (stream: TCPSocket) => {
              hijacked = new Thread(async () => {
                await stream.waitReadable();
                sawClose();
              });
              stream.write("data: one\n\n");
            },
          },
          ["never written"],
        ],
        async (url) => {
          const socket = await rawSocket(url, "/events");
          text = await new Promise<string>((resolve) => {
            let received = "";
            socket.on("data", (chunk) => {
              received += chunk.toString();
              if (received.endsWith("data: one\n\n")) {
                socket.destroy();
                resolve(received);
              }
            });
          });
          await clientGone;
        },
      );

      await hijacked.join();
      expect(text.startsWith("HTTP/1.1 200 OK\r\n")).toBe(true);
      expect(text).toContain("content-type: text/event-stream\r\n");
      expect(text).not.toContain("rack.hijack");
      expect(text).not.toContain("never written");
    });

    it("writes the bytes of a binary header value in a hijacked response head", async () => {
      const location = new TextEncoder().encode("/café");
      let text = "";
      await serving(
        async () => [302, { location, "rack.hijack": (stream: TCPSocket) => stream.close() }, []],
        async (url) => {
          const socket = await rawSocket(url, "/");
          text = await new Promise<string>((resolve) => {
            let received = "";
            socket.on("data", (chunk) => (received += chunk.toString("latin1")));
            socket.on("close", () => resolve(received));
          });
        },
      );

      expect(text).toContain(`location: ${String.fromCharCode(...location)}\r\n`);
    });

    for (const [label, header] of [
      ["value", { "x-v": "v\u010d\u010aset-cookie: a=b" }],
      ["name", { "x\u010d\u010aset-cookie: a=b": "v" }],
    ] as const) {
      it(`refuses a header ${label} that would split a hijacked response head`, async () => {
        let text = "";
        await serving(
          async () => [
            200,
            { ...header, "rack.hijack": (stream: TCPSocket) => stream.close() },
            [],
          ],
          async (url) => {
            const socket = await rawSocket(url, "/");
            text = await new Promise<string>((resolve) => {
              let received = "";
              socket.on("data", (chunk) => (received += chunk.toString("latin1")));
              socket.on("close", () => resolve(received));
            });
          },
        );

        expect(text).not.toContain("set-cookie: a=b");
      });
    }

    it("reports an error raised after a hijack and leaves the socket to the app", async () => {
      const rejections: unknown[] = [];
      const onRejection = (reason: unknown): void => void rejections.push(reason);
      process.on("unhandledRejection", onRejection);
      let text = "";
      try {
        await serving(
          async (env) => {
            const io = (env[RACK_HIJACK] as () => TCPSocket)();
            setTimeout(() => {
              io.write("still mine");
              io.closeWrite();
            }, 30);
            throw new Error("after hijack");
          },
          async (url) => {
            ({ text } = await rawGet(url, "/taken"));
          },
        );
        await new Promise((resolve) => setTimeout(resolve, 20));
      } finally {
        process.off("unhandledRejection", onRejection);
      }

      expect(text).toBe("still mine");
      expect(rejections).toEqual([]);
    });

    it("lets an in-flight response finish on shutdown, and waits for the app to close a socket it hijacked", async () => {
      let hijackedIo: TCPSocket | null = null;
      let answer!: () => void;
      const answered = new Promise<void>((resolve) => (answer = resolve));
      const server = await Node.start(
        async (env) => {
          if (env.PATH_INFO === "/taken") {
            hijackedIo = (env[RACK_HIJACK] as () => TCPSocket)();
            return [-1, {}, [""]];
          }
          await answered;
          return [200, { "content-length": "4" }, ["done"]];
        },
        { Port: 0, Host: "127.0.0.1" },
      );
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;
      const url = `http://127.0.0.1:${port}`;
      const taken = await rawSocket(url, "/taken");
      const inFlight = rawGet(url, "/pending");
      await new Promise((resolve) => setTimeout(resolve, 50));

      let stopped = false;
      const shutdown = Node.shutdown().then(() => {
        stopped = true;
      });
      answer();
      const { text } = await inFlight;
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(text.endsWith("\r\n\r\ndone")).toBe(true);
      expect(taken.destroyed).toBe(false);
      expect(stopped).toBe(false);

      hijackedIo!.close();
      await shutdown;
      expect(stopped).toBe(true);
    });

    it("answers a request that does not hijack exactly as before", async () => {
      let text = "";
      await serving(
        async () => [200, { "content-type": "text/plain", "content-length": "2" }, ["ok"]],
        async (url) => {
          ({ text } = await rawGet(url, "/plain"));
        },
      );

      expect(text.replace(/\r\ndate: [^\r]*/i, "")).toBe(
        "HTTP/1.1 200 OK\r\ncontent-type: text/plain\r\ncontent-length: 2\r\n" +
          "Connection: close\r\n\r\nok",
      );
    });

    it("closes the body and frees the worker when the client left before the response", async () => {
      const left: (() => void)[] = [];
      let closed = 0;
      await serving(
        async (env) => {
          if (env.PATH_INFO !== "/gone") return [200, { "content-type": "text/plain" }, ["ok"]];
          await new Promise<void>((resolve) => left.push(resolve));
          const body = {
            async *[Symbol.asyncIterator]() {
              yield "late";
            },
            close() {
              closed += 1;
            },
          };
          return [200, { "content-length": "4" }, body];
        },
        async (url) => {
          for (let i = 0; i < 6; i++) {
            const socket = await rawSocket(url, "/gone");
            await vi.waitFor(() => expect(left.length).toBe(i + 1));
            socket.destroy();
            await new Promise((resolve) => setTimeout(resolve, 20));
            left[i]();
          }
          await vi.waitFor(() => expect(closed).toBe(6));
          const { text } = await rawGet(url, "/after");
          expect(text).toMatch(/\r\n\r\nok$/);
        },
      );
    });
  });

  describe("upgrade requests", () => {
    it("offers the app a callable rack.hijack that Rack::Lint accepts", async () => {
      let env: RackEnv = {};
      let lintError: unknown = null;
      const linted = new Lint(async (e) => {
        env = { ...e };
        return [200, { "content-type": "text/plain", "content-length": "0" }, [""]];
      });
      await serving(
        async (e) => {
          try {
            return await linted.call(e);
          } catch (error) {
            lintError = error;
            return [500, {}, [""]];
          }
        },
        async (url) => void (await upgradeRequest(url, "/cable")),
      );

      expect(lintError).toBeNull();
      expect(env[RACK_IS_HIJACK]).toBe(true);
      expect(typeof env[RACK_HIJACK]).toBe("function");
      expect((env[RACK_INPUT] as StringIO).read()).toBe("");
      expect(env.PATH_INFO).toBe("/cable");
      expect(env.HTTP_UPGRADE).toBe("websocket");
      expect(lintError).toBeNull();
    });

    it("full-hijacks an upgrade through Rack::Lint and gets a TCPSocket", async () => {
      let lintError: unknown = null;
      let io: unknown = null;
      const linted = new Lint(async (env) => {
        io = (env[RACK_HIJACK] as () => TCPSocket)();
        (io as TCPSocket).write("HTTP/1.1 204 No Content\r\nconnection: close\r\n\r\n");
        (io as TCPSocket).closeWrite();
        return [200, { "content-type": "text/plain" }, [""]];
      });
      await serving(
        async (e) => {
          try {
            return await linted.call(e);
          } catch (error) {
            lintError = error;
            return [500, {}, [""]];
          }
        },
        async (url) => void (await upgradeRequest(url, "/cable")),
      );

      expect(lintError).toBeNull();
      expect(io).toBeInstanceOf(TCPSocket);
    });

    it("hands over the socket and writes nothing itself", async () => {
      let hijacked!: Thread;
      const reply = await new Promise<string>((resolve, reject) => {
        serving(
          async (env) => {
            const io = (env[RACK_HIJACK] as () => TCPSocket)();
            hijacked = new Thread(async () => {
              await io.waitReadable();
              io.write(`echo:${Buffer.from(io.read()).toString()}`);
              io.closeWrite();
            });
            return [-1, {}, [""]];
          },
          async (url) => {
            const { text } = await upgradeRequest(url, "/cable", "after-handshake");
            resolve(text);
          },
        ).catch(reject);
      });

      await hijacked.join();
      expect(reply).toBe("echo:after-handshake");
    });

    it("delivers bytes pipelined with the handshake to the hijacked socket", async () => {
      let hijacked!: Thread;
      const reply = await new Promise<string>((resolve, reject) => {
        serving(
          async (env) => {
            const io = (env[RACK_HIJACK] as () => TCPSocket)();
            hijacked = new Thread(async () => {
              await io.waitReadable();
              io.write(`head:${Buffer.from(io.read()).toString()}`);
              io.closeWrite();
            });
            return [-1, {}, [""]];
          },
          async (url) => {
            const { text } = await upgradeRequest(url, "/cable", "", "first-frame");
            resolve(text);
          },
        ).catch(reject);
      });

      await hijacked.join();
      expect(reply).toBe("head:first-frame");
    });

    it("reads an upgrade request's body into rack.input and leaves the frame on the socket", async () => {
      let hijacked!: Thread;
      let input = "";
      const reply = await new Promise<string>((resolve, reject) => {
        serving(
          async (env) => {
            input = Buffer.from((env[RACK_INPUT] as StringIO<Uint8Array>).read()).toString();
            const io = (env[RACK_HIJACK] as () => TCPSocket)();
            hijacked = new Thread(async () => {
              await io.waitReadable();
              io.write(`frame:${Buffer.from(io.read()).toString()}`);
              io.closeWrite();
            });
            return [-1, {}, [""]];
          },
          async (url) => {
            const socket = await openUpgrade(
              Number(new URL(url).port),
              "/cable",
              "hello",
              "content-length: 5\r\n",
            );
            await new Promise((r) => setTimeout(r, 50));
            socket.write("first-frame");
            let text = "";
            socket.on("data", (chunk) => (text += chunk.toString()));
            socket.on("close", () => resolve(text));
          },
        ).catch(reject);
      });

      await hijacked.join();
      expect(input).toBe("hello");
      expect(reply).toBe("frame:first-frame");
    });

    it("reads an upgrade body sent after the handshake and hands the rest to the hijacker", async () => {
      let hijacked!: Thread;
      let input = "";
      const reply = await new Promise<string>((resolve, reject) => {
        serving(
          async (env) => {
            input = Buffer.from((env[RACK_INPUT] as StringIO<Uint8Array>).read()).toString();
            const io = (env[RACK_HIJACK] as () => TCPSocket)();
            hijacked = new Thread(async () => {
              await io.waitReadable();
              io.write(`frame:${Buffer.from(io.read()).toString()}`);
              io.closeWrite();
            });
            return [-1, {}, [""]];
          },
          async (url) => {
            const socket = await openUpgrade(
              Number(new URL(url).port),
              "/cable",
              "",
              "content-length: 5\r\n",
            );
            await new Promise((r) => setTimeout(r, 50));
            socket.write("hel");
            await new Promise((r) => setTimeout(r, 50));
            let text = "";
            socket.on("data", (chunk) => (text += chunk.toString()));
            const closed = new Promise((r) => socket.on("close", r));
            socket.write("lofirst-frame");
            await closed;
            resolve(text);
          },
        ).catch(reject);
      });

      await hijacked.join();
      expect(input).toBe("hello");
      expect(reply).toBe("frame:first-frame");
    });

    it("does not call the app when the peer closes mid-body", async () => {
      let called = false;
      await serving(
        async () => {
          called = true;
          return [200, {}, [""]];
        },
        async (url) => {
          const socket = await openUpgrade(
            Number(new URL(url).port),
            "/cable",
            "he",
            "content-length: 5\r\n",
          );
          await new Promise((r) => setTimeout(r, 50));
          socket.end();
          await new Promise((r) => setTimeout(r, 50));
        },
      );

      expect(called).toBe(false);
    });

    it("answers an upgrade the app does not hijack and closes the socket", async () => {
      let text = "";
      let closed = false;
      await serving(
        async () => [404, { "content-type": "text/plain" }, ["Page not found"]],
        async (url) => {
          ({ text, closed } = await upgradeRequest(url, "/cable"));
        },
      );

      expect(text.startsWith("HTTP/1.1 404 Not Found\r\n")).toBe(true);
      expect(text).toContain("content-type: text/plain\r\n");
      expect(text).toContain("connection: close\r\n");
      expect(text.endsWith("\r\n\r\nPage not found")).toBe(true);
      expect(closed).toBe(true);
    });

    it("writes the status and headers, then hands the stream to a rack.hijack response header", async () => {
      let bodyRead = false;
      const ignored: RackBody = {
        async *[Symbol.asyncIterator]() {
          bodyRead = true;
          yield "never written";
        },
      };
      let text = "";
      await serving(
        async () => [
          200,
          {
            "content-type": "text/event-stream",
            "rack.hijack": (stream: TCPSocket) => {
              stream.write("data: one\n\n");
              stream.closeWrite();
            },
          },
          ignored,
        ],
        async (url) => {
          ({ text } = await upgradeRequest(url, "/stream"));
        },
      );

      expect(text.startsWith("HTTP/1.1 200 OK\r\n")).toBe(true);
      expect(text).toContain("content-type: text/event-stream\r\n");
      expect(text).not.toContain("rack.hijack");
      expect(text.endsWith("\r\n\r\ndata: one\n\n")).toBe(true);
      expect(bodyRead).toBe(false);
    });

    it("keeps the app's own connection header on an upgrade it answers", async () => {
      let text = "";
      await serving(
        async () => [101, { connection: "Upgrade", upgrade: "websocket" }, [""]],
        async (url) => {
          ({ text } = await upgradeRequest(url, "/cable"));
        },
      );

      expect(text.startsWith("HTTP/1.1 101 Switching Protocols\r\n")).toBe(true);
      expect(text).toContain("connection: Upgrade\r\n");
      expect(text).not.toContain("connection: close");
    });

    it("answers 500 and closes the socket when the app raises before hijacking", async () => {
      let text = "";
      let closed = false;
      await serving(
        async () => {
          throw new Error("boom");
        },
        async (url) => {
          ({ text, closed } = await upgradeRequest(url, "/cable"));
        },
      );

      expect(text.startsWith("HTTP/1.1 500 Internal Server Error\r\n")).toBe(true);
      expect(closed).toBe(true);
    });

    it("keeps a complete response when closing the body raises", async () => {
      const log = captureStderr();
      const payload = "x".repeat(4 * 1024 * 1024);
      let text = "";
      try {
        await serving(
          async () => [
            200,
            {},
            {
              async *[Symbol.asyncIterator]() {
                yield payload;
              },
              close() {
                throw new Error("close raised");
              },
            } as unknown as RackBody,
          ],
          async (url) => {
            ({ text } = await upgradeRequest(url, "/cable"));
          },
        );
      } finally {
        log.restore();
      }

      expect(text).toContain(payload);
      expect(log.lines.join("")).toContain("close raised");
    });

    it("destroys the socket, without a second head, when the body raises mid-response", async () => {
      let text = "";
      let closed = false;
      await serving(
        async () => [
          200,
          {},
          {
            async *[Symbol.asyncIterator]() {
              yield "first";
              throw new Error("boom");
            },
          },
        ],
        async (url) => {
          ({ text, closed } = await upgradeRequest(url, "/cable"));
        },
      );

      expect(text.match(/HTTP\/1\.1/g)).toHaveLength(1);
      expect(text).not.toContain("500");
      expect(closed).toBe(true);
    });

    it("reports an error raised after a hijack and leaves the socket to the app", async () => {
      const rejections: unknown[] = [];
      const onRejection = (reason: unknown): void => void rejections.push(reason);
      process.on("unhandledRejection", onRejection);
      let text = "";
      try {
        await serving(
          async (env) => {
            const io = (env[RACK_HIJACK] as () => TCPSocket)();
            setTimeout(() => {
              io.write("still mine");
              io.closeWrite();
            }, 30);
            throw new Error("after hijack");
          },
          async (url) => {
            ({ text } = await upgradeRequest(url, "/cable"));
          },
        );
        await new Promise((resolve) => setTimeout(resolve, 20));
      } finally {
        process.off("unhandledRejection", onRejection);
      }

      expect(text).toBe("still mine");
      expect(rejections).toEqual([]);
    });

    it("stops writing the response once the app hijacks from inside the body", async () => {
      let text = "";
      await serving(
        async (env) => [
          200,
          {},
          {
            async *[Symbol.asyncIterator]() {
              yield "first";
              const io = (env[RACK_HIJACK] as () => TCPSocket)();
              io.closeWrite();
              yield "second";
            },
          },
        ],
        async (url) => {
          ({ text } = await upgradeRequest(url, "/cable"));
        },
      );

      expect(text.endsWith("first")).toBe(true);
      expect(text).not.toContain("second");
    });

    it("closes a socket it still owns on shutdown, and waits for the app to close one it hijacked", async () => {
      let hijackedIo: TCPSocket | null = null;
      const server = await Node.start(
        async (env) => {
          if (env.PATH_INFO === "/taken") {
            hijackedIo = (env[RACK_HIJACK] as () => TCPSocket)();
            return [-1, {}, [""]];
          }
          await new Promise(() => {});
          return [200, {}, [""]];
        },
        { Port: 0, Host: "127.0.0.1" },
      );
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;
      const taken = await openUpgrade(port, "/taken");
      const pending = await openUpgrade(port, "/pending");
      const pendingClosed = new Promise<void>((resolve) => pending.on("close", () => resolve()));
      await new Promise((resolve) => setTimeout(resolve, 50));

      let stopped = false;
      const shutdown = Node.shutdown().then(() => {
        stopped = true;
      });
      await pendingClosed;
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(pending.destroyed).toBe(true);
      expect(taken.destroyed).toBe(false);
      expect(stopped).toBe(false);

      hijackedIo!.close();
      await shutdown;
      expect(stopped).toBe(true);
    });
  });
});

function openUpgrade(
  port: number,
  path: string,
  pipelined = "",
  extraHeaders = "",
): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1", () => {
      socket.write(
        `GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n` +
          `Connection: Upgrade\r\nUpgrade: websocket\r\n${extraHeaders}\r\n${pipelined}`,
      );
      resolve(socket);
    });
    socket.on("error", reject);
  });
}

async function upgradeRequest(
  url: string,
  path: string,
  afterHandshake = "",
  pipelined = "",
): Promise<{ text: string; closed: boolean }> {
  const socket = await openUpgrade(Number(new URL(url).port), path, pipelined);
  if (afterHandshake !== "") {
    await new Promise((resolve) => setTimeout(resolve, 50));
    socket.write(afterHandshake);
  }
  return new Promise((resolve) => {
    let text = "";
    socket.on("data", (chunk) => {
      text += chunk.toString();
    });
    socket.on("close", () => resolve({ text, closed: true }));
  });
}

async function rawSocket(url: string, path: string): Promise<Socket> {
  const socket = connect(Number(new URL(url).port), "127.0.0.1");
  await new Promise((resolve) => socket.once("connect", resolve));
  socket.write(`GET ${path} HTTP/1.1\r\nhost: 127.0.0.1\r\nconnection: close\r\n\r\n`);
  return socket;
}

async function rawGet(url: string, path: string): Promise<{ text: string }> {
  const socket = await rawSocket(url, path);
  return new Promise((resolve) => {
    let text = "";
    socket.on("data", (chunk) => {
      text += chunk.toString();
    });
    socket.on("close", () => resolve({ text }));
  });
}

describe("Node.run listening", () => {
  it("reports the bound address once listening, and never on a failed bind", async () => {
    const write = vi.spyOn(stdout, "write").mockImplementation(() => 0 as never);
    try {
      const app: RackApp = async () => [200, {}, [""]];
      const server = await Node.start(app, { Port: 0, Host: "127.0.0.1" });
      const address = server.address();
      const port = address && typeof address === "object" ? address.port : 0;
      expect(write).toHaveBeenCalledWith(`* Listening on http://127.0.0.1:${port}\n`);
      expect(
        (server as unknown as { listenerCount(e: string): number }).listenerCount("error"),
      ).toBe(0);
      write.mockClear();
      try {
        await expect(Node.start(app, { Port: port, Host: "127.0.0.1" })).rejects.toMatchObject({
          code: "EADDRINUSE",
        });
        expect(write).not.toHaveBeenCalled();
      } finally {
        Node.server = server;
        await Node.shutdown();
      }
    } finally {
      write.mockRestore();
    }
  });

  it("resolves once the server has closed, and yields the server before it", async () => {
    let yielded!: (server: unknown) => void;
    const started = new Promise((resolve) => (yielded = resolve));
    const run = Node.run(async () => [200, {}, [""]], { Port: 0, Host: "127.0.0.1" }, yielded);
    expect(await started).toBe(Node.server);
    const running = new Promise((resolve) => setTimeout(resolve, 20, "running"));
    expect(await Promise.race([run, running])).toBe("running");
    await Node.shutdown();
    await run;
  });

  it.runIf(Ruby.Socket.ipAddressList().some((addrinfo) => addrinfo.isIpv6Loopback()))(
    "accepts on every loopback address for localhost",
    async () => {
      const options = { Port: 0, Host: "localhost" };
      const write = vi.spyOn(stdout, "write");
      onTestFinished(() => write.mockRestore());
      const server = await Node.start(async () => [200, {}, ["ok"]], options);
      onTestFinished(() => Node.shutdown());
      const { port } = server.address() as { port: number };
      const urls = ["127.0.0.1", "[::1]"].map((host) => `http://${host}:${port}`);
      for (const url of urls) expect(write).toHaveBeenCalledWith(`* Listening on ${url}\n`);
      for (const url of urls) expect(await (await fetch(url)).text()).toBe("ok");
      await Node.shutdown();
      for (const url of urls) await expect(fetch(url)).rejects.toThrow();
    },
  );

  it("looks up loopback addresses only for localhost, and never binds every interface", async () => {
    const ipAddressList = vi.spyOn(Ruby.Socket, "ipAddressList").mockReturnValue([]);
    onTestFinished(() => ipAddressList.mockRestore());
    for (const Host of ["127.0.0.1", "localhost"]) {
      const server = await Node.start(async () => [200, {}, ["ok"]], { Port: 0, Host });
      expect(["127.0.0.1", "::1"]).toContain((server.address() as { address: string }).address);
      expect(ipAddressList).toHaveBeenCalledTimes(Host === "localhost" ? 1 : 0);
      await Node.shutdown();
    }
  });
});
