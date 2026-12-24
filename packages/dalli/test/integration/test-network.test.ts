import type {} from "@blazetrails/vitest-matchers";
import { once } from "node:events";
import { type AddressInfo, Socket, connect, createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { Client, type ClientOptions } from "../../lib/client.js";
import {
  NetworkError,
  RetryableNetworkError,
  RingError,
  ServerError,
  UnmarshalError,
} from "../../lib/dalli.js";
import { ConnectionManager } from "../../lib/protocol/connection-manager.js";
import {
  MEMCACHE_SERVERS,
  assertError,
  bytes,
  isOpAddsetSucceeds,
  isOpReplaceSucceeds,
  memcachedPersistent,
  singleServerClient,
  twoServerClient,
  withNilLogger,
} from "../helper.js";
import { memcached } from "../utils/memcached-manager.js";
import {
  OP,
  buildReply,
  fakeMemcached,
  gets,
  memcachedMock,
  parseRequest,
  rawHit,
  versionReply,
  type MockRequest,
} from "../utils/memcached-mock.js";

function newClient(address: string, options: ClientOptions = {}): Client {
  const dc = new Client(address, options);
  onTestFinished(() => dc.close());
  return dc;
}

function socketOf(dc: Client): Socket {
  const { sock } = dc["ring"]().servers[0]["_connectionManager"];
  return (sock as unknown as { _socket: Socket })._socket;
}

class ReplyLosingProxy {
  port = 0;
  private _commands: number[] = [];
  private _lost = false;
  private _sockets: Socket[] = [];
  private _server = createServer((client) => this.accept(client));

  constructor(
    private _lose: (opcode: number) => boolean,
    private _delay: number,
    private _dropFirstConnection: boolean,
  ) {}

  async start(): Promise<this> {
    await once(this._server.listen(0, "127.0.0.1"), "listening");
    this.port = (this._server.address() as AddressInfo).port;
    return this;
  }

  count(command: number): number {
    return this._commands.filter((opcode) => opcode === command).length;
  }

  async close(): Promise<void> {
    for (const sock of this._sockets) sock.destroy();
    await new Promise((resolve) => this._server.close(resolve));
  }

  private accept(client: Socket): void {
    client.on("error", () => {});
    if (this._dropFirstConnection) {
      this._dropFirstConnection = false;
      client.destroy();
      return;
    }
    this.forward(client);
  }

  private forward(client: Socket): void {
    const [host, port] = MEMCACHE_SERVERS.split(",")[0].split(":");
    const upstream = connect(Number(port), host);
    const close = () => [client, upstream].forEach((sock) => sock.destroy());
    this._sockets.push(client, upstream);
    upstream.on("error", () => {});
    upstream.on("close", close);
    client.on("close", close);
    let muted = false;
    upstream.on("data", (data: Buffer) => {
      if (muted) setTimeout(close, this._delay);
      else client.write(data);
    });
    let buffer: Buffer = Buffer.alloc(0);
    client.on("data", (data: Buffer) => {
      buffer = Buffer.concat([buffer, data]);
      for (let parsed; !muted && (parsed = parseRequest(buffer)) !== null;) {
        const [{ opcode }, rest] = parsed;
        muted = this.record(opcode);
        upstream.write(buffer.subarray(0, buffer.length - rest.length));
        buffer = rest;
      }
    });
  }

  private record(command: number): boolean {
    this._commands.push(command);
    if (this._lost || !this._lose(command)) return false;

    return (this._lost = true);
  }
}

const opts = { socketTimeout: 0.1, socketMaxFailures: 0, socketFailureDelay: 0, downRetryDelay: 0 };

describe("Network", () => {
  describe("using the meta protocol", () => {
    describe("assuming a bad network", () => {
      it("handle no server available", async () => {
        const dc = newClient("localhost:19333");
        await assertError(RingError, /No server available/, () => dc.get("foo"));
      });

      it("gives up on a server that accepts connections but never answers", async () => {
        const { address } = await fakeMemcached(() => {});
        const dc = newClient(address, { socketTimeout: 0.3, enforceReadTimeout: true });
        const started = performance.now();

        await expect(dc.get("anykey")).rejects.toThrow(NetworkError);
        expect(performance.now() - started).toBeLessThan(5000);
      });

      it("gives up on multi-writes to a server that drops the connection before replying", async () => {
        const servers = [
          await fakeMemcached((socket) => socket.end()),
          await fakeMemcached((socket) => socket.end()),
        ];
        const addresses = servers.map((s) => s.address).join(",");
        const keys = Array.from({ length: 100 }, (_, i) => `k${i}`);

        const calls = [
          (dc: Client) => dc.setMulti(Object.fromEntries(keys.map((k) => [k, "v"]))),
          (dc: Client) => dc.deleteMulti(keys),
        ];

        for (const failover of [true, false]) {
          for (const call of calls) {
            const dc = newClient(addresses, { socketTimeout: 2, failover });
            const started = performance.now();

            await expect(call(dc)).rejects.toThrow(NetworkError);
            expect(performance.now() - started).toBeLessThan(5000);
          }
        }
      });

      it("gives up on multi-gets from a server that never answers", async () => {
        const one = (await fakeMemcached(() => {})).address;
        const two = `${one},${(await fakeMemcached(() => {})).address}`;
        const keys = [..."abcdefghij"];
        const calls: [string, (dc: Client) => Promise<unknown>][] = [
          [one, (dc) => dc.getMulti("a", "b")],
          [one, (dc) => dc.getMultiCas("a", "b")],
          [two, (dc) => dc.getMulti(...keys)],
          [two, (dc) => dc.getMulti(...keys, () => null)],
          [one, (dc) => dc.getMultiWithMetadata(["a", "b"])],
        ];

        for (const [addresses, call] of calls) {
          const dc = newClient(addresses, { socketTimeout: 0.3, enforceReadTimeout: true });
          const started = performance.now();

          await expect(call(dc)).rejects.toThrow(NetworkError);
          expect(performance.now() - started).toBeLessThan(5000);
        }
      });

      it("gives up in get_with_metadata and fetch_with_lock with down_retry_delay: 0", async () => {
        const { address } = await fakeMemcached(() => {});
        const dc = newClient(address, {
          socketTimeout: 0.2,
          downRetryDelay: 0,
          enforceReadTimeout: true,
        });

        for (const call of [
          () => dc.getWithMetadata("k"),
          () => dc.fetchWithLock("k", () => "v"),
        ]) {
          const started = performance.now();

          await expect(call()).rejects.toThrow(NetworkError);
          expect(performance.now() - started).toBeLessThan(5000);
        }
      });

      it("times out on a server that stops partway through a value", async () => {
        const { address } = await fakeMemcached((socket, request) => {
          socket.write(rawHit(request, "hello").subarray(0, -3));
        });
        const dc = newClient(address, { socketTimeout: 0.3, enforceReadTimeout: true });
        const started = performance.now();

        await expect(dc.get("anykey")).rejects.toThrow(NetworkError);
        expect(performance.now() - started).toBeLessThan(5000);
      });

      it("keeps a server that answers get_multi slowly", async () => {
        let pending: MockRequest[] = [];
        const { address } = await fakeMemcached((socket, request) => {
          if (request.opcode === OP.GETKQ) pending.push(request);
          if (request.opcode === OP.SET) socket.write(buildReply(request));
          if (request.opcode !== OP.NOOP) return;

          pending.forEach((get, i) => {
            setTimeout(() => socket.write(rawHit(get, "v")), 150 * (i + 1));
          });
          setTimeout(() => socket.write(buildReply(request)), 150 * pending.length + 1);
          pending = [];
        });
        const dc = newClient(address, { socketTimeout: 0.3 });

        for (let i = 0; i < 3; i++) {
          const yielded: string[] = [];
          const started = performance.now();
          await dc.getMulti("a", "b", "c", (k: string) => yielded.push(k));

          expect(yielded).toEqual(["a", "b", "c"]);
          expect(performance.now() - started).toBeGreaterThan(300);
        }

        expect(await dc.set("after", "ok")).toBeTruthy();
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a binary reply has no CRLF after its value.
      it.skip("raises when a reply value is not followed by CRLF", () => {});

      describe("with a fake server", () => {
        it("handle connection reset", async () => {
          await memcachedMock(
            (sock) => sock.destroy(),
            (port) =>
              assertError(RingError, /No server available/, () =>
                newClient(`localhost:${port}`).get("abc"),
              ),
          );
        });

        // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::UNIX` is in `socket.rb`, and memjs connects over TCP only.
        it.skip("handle connection reset with unix socket", () => {});

        it("handle malformed response", async () => {
          await memcachedMock(
            (sock) => new Promise<void>((resolve) => sock.write("123", () => resolve())),
            (port) =>
              assertError(RingError, /No server available/, () =>
                newClient(`localhost:${port}`).get("abc"),
              ),
          );
        });

        it("handle socket timeouts", async () => {
          const dc = newClient("localhost:19123", { socketTimeout: 0 });
          await expect(dc.get("abc")).rejects.toThrow(RingError);
        });

        it("handle connect timeouts", async () => {
          await memcachedMock(
            () => sleep(1600),
            (port) =>
              assertError(RingError, /No server available/, () =>
                newClient(`localhost:${port}`).get("abc"),
              ),
          );
        });

        it("handle read timeouts", async () => {
          await memcachedMock(
            async (sock) => {
              await sleep(600);
              sock.write("giraffe");
            },
            (port) =>
              assertError(RingError, /No server available/, () =>
                newClient(`localhost:${port}`).get("abc"),
              ),
          );
        });
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a binary reply has a length and no reply line for `MAX_LINE_BYTES` to bound.
      it.skip("closes the connection when a reply line has no CRLF within the line limit", () => {});

      it("handles operation timeouts", async () => {
        await memcachedMock(
          async (sock) => {
            sock.write(versionReply(await gets(sock)));

            await sleep(300);
          },
          async (port) => {
            const dc = newClient(`localhost:${port}`, opts);
            await expect(dc.get("abc")).rejects.toThrow(NetworkError);
          },
        );
      });

      it("does not retry NetworkError from down! with socket_max_failures: 0", async () => {
        await memcachedMock(
          async (sock) => {
            sock.write(versionReply(await gets(sock)));

            await gets(sock);
            await sleep(300);
          },
          async (port) => {
            const dc = newClient(`localhost:${port}`, opts);
            let err: unknown = null;
            await expect(
              dc.get("abc").catch((e: unknown) => Promise.reject((err = e))),
            ).rejects.toThrow(NetworkError);
            expect((err as Error).message).toMatch(/is down/);
          },
        );
      });

      it("opens a standard TCP connection when ssl_context is not configured", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.set("abc", 123);
          const sock = socketOf(dc);

          expect(sock).toBeInstanceOf(Socket);

          expect(await dc.get("abc")).toBe(123);
        });
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
      it.skip("opens a SSL TCP connection when there is an SSL context set", () => {});

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
      it.skip("reads large pipelined replies over SSL", () => {});

      it("allow TCP connections to be configured for keepalive", async () => {
        const setKeepAlive = vi.spyOn(Socket.prototype, "setKeepAlive");
        onTestFinished(() => setKeepAlive.mockRestore());
        const dc = singleServerClient({ keepalive: true });
        await dc.set("a", 1);

        const call = setKeepAlive.mock.contexts.indexOf(socketOf(dc));
        expect(setKeepAlive.mock.calls[call][0]).not.toBe(false);
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
      it.skip("fails when SSL client connects to non-SSL server", () => {});

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
      it.skip("fails when SSL verification fails due to untrusted certificate", () => {});

      describe("when the TLS handshake fails", () => {
        // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
        it.skip("raises a Dalli::NetworkError rather than an OpenSSL error", () => {});

        // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
        it.skip("marks the server down after socket_max_failures", () => {});

        // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
        it.skip("fails over to another server", () => {});
      });
    });

    it("handles timeout error during pipelined get", async () => {
      await withNilLogger(async () => {
        await memcached(30_191, async (dc) => {
          const sock = (await dc["ring"]().serverForKey("abc"))["_connectionManager"].sock!;
          vi.spyOn(sock, "write").mockImplementation(() => {
            sock.error(new Timeout.Error());
          });

          expect(await dc.getMulti(["abc"])).toBeEmpty();
        });
      });
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
    it.skip("handles SSL error during read operations", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::SSLSocket` is in `socket.rb`, and memjs has no TLS.
    it.skip("handles SSL error during pipelined get", () => {});

    it("handles closed socket with IOError", async () => {
      await withNilLogger(async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.set("test_key", "test_value");

          dc["ring"]().servers[0]["_connectionManager"].sock?.close();

          expect(await dc.get("test_key")).toBe("test_value");
        });
      });
    });

    async function interrupt(
      body: () => Promise<void>,
      block: (thread: Thread<Promise<void>>) => unknown,
    ): Promise<void> {
      const thread = new Thread(async () => {
        try {
          for (;;) await body();
        } catch (e) {
          if (!(e instanceof RuntimeError)) throw e;
        }
      });
      await thread.join(0.01 + Math.random() * 0.19);

      block(thread);
      const joinedThread = await thread.join(1);

      expect(joinedThread).not.toBeNull();
      expect(joinedThread!.isAlive()).toBeFalsy();
    }

    const interrupts: [string, (thread: Thread<Promise<void>>) => unknown][] = [
      ["raise", (thread) => thread.raise("Test Timeout Error")],
      ["kill", (thread) => thread.kill()],
    ];
    for (const [name, block] of interrupts) {
      it(`handles asynchronous Thread#${name}`, async () => {
        await withNilLogger(async () => {
          await memcached(30_192, async (dc) => {
            for (let i = 0; i < 10; i++) {
              await dc.set(`key:${i}`, String(i));

              await interrupt(async () => {
                expect(await dc.set(`key:${i}`, String(i))).toBeTypeOf("number");
              }, block);

              expect(await dc.get(`key:${i}`)).toBe(String(i));
            }
          });
        });
      });

      it(`handles asynchronous Thread#${name} during pipelined get`, async () => {
        await withNilLogger(async () => {
          await memcached(30_193, async (dc) => {
            for (let i = 0; i < 10; i++) {
              const expectedResponse = new Map(
                Array.from({ length: 100 }, (_, x) => [`key:${i}:${x}`, String(x)]),
              );
              const keys = [...expectedResponse.keys()];
              for (const [key, val] of expectedResponse) await dc.set(key, val);

              await interrupt(async () => {
                expect(await dc.getMulti(keys)).toEqual(expectedResponse);
              }, block);

              expect(await dc.getMulti(keys)).toEqual(expectedResponse);
            }
          });
        });
      });
    }

    it("passes a simple smoke test on a TCP socket", async () => {
      let dc = twoServerClient();
      const flushed = await dc.flush();
      expect(flushed).not.toBeNull();
      expect(flushed).toEqual([true, true]);
      expect(isOpAddsetSucceeds(await dc.set("foo", "bar"))).toBeTruthy();
      expect(await dc.get("foo")).toBe("bar");
      expect(await dc.get("123")).toBeNull();
      expect(isOpAddsetSucceeds(await dc.set("123", "xyz"))).toBeTruthy();
      expect(await dc.get("123")).toBe("xyz");
      expect(isOpAddsetSucceeds(await dc.set("123", "abc"))).toBeTruthy();
      await dc.prepend("123", "0");
      await dc.append("123", "0");
      await expect(dc.get("123")).rejects.toThrow(UnmarshalError);
      await dc.close();
      dc = singleServerClient({ digestClass: Digest.SHA1 });
      expect(isOpAddsetSucceeds(await dc.set("456", "xyz", 0, { raw: true }))).toBeTruthy();
      expect(await dc.prepend("456", "0")).toBeTruthy();
      expect(await dc.append("456", "9")).toBeTruthy();
      expect(bytes(await dc.get("456", { raw: true }))).toBe("0xyz9");
      expect(isOpAddsetSucceeds(await dc.set("456", false))).toBeTruthy();
      expect(await dc.get("456")).toBeFalsy();
      expect(await dc.stats()).toBeExactInstanceOf(Object);
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `Dalli::Socket::UNIX` is in `socket.rb`, and memjs connects over TCP only.
    it.skip("passes a simple smoke test on unix socket", () => {});
  });

  describe("ServerError", () => {
    it("is raised when Memcached response with a SERVER_ERROR", async () => {
      await memcachedMock(
        async (sock) => {
          const reply = buildReply(await gets(sock), 0x84, "SERVER_ERROR foo bar");
          await new Promise<void>((resolve) => sock.write(reply, () => resolve()));
        },
        async (port) => {
          const dc = newClient(`localhost:${port}`);
          let err: unknown = null;
          await expect(
            dc.get("abc").catch((e: unknown) => Promise.reject((err = e))),
          ).rejects.toThrow(ServerError);
          expect((err as Error).message).toBe("SERVER_ERROR foo bar");
        },
      );
    });
  });

  describe("fixed-length reads", () => {
    it("does not return a truncated value when the peer closes mid-response body", async () => {
      const value = "a".repeat(512);
      let getCount = 0;
      const { address } = await fakeMemcached((socket, request) => {
        getCount += 1;
        const reply = rawHit(request, value);
        if (getCount === 1) socket.end(reply.subarray(0, -16));
        else socket.write(reply);
      });
      const dc = newClient(address, { raw: true, socketTimeout: 2, socketMaxFailures: 2 });
      const connMgr = dc["ring"]().servers[0]["_connectionManager"];

      expect(bytes(await dc.get("trunc_key"))).toBe(value);
      expect(getCount).toBe(2);
      expect(connMgr.isRequestInProgress()).toBeFalsy();
    });
  });

  describe("when a reply is lost after the request was sent", () => {
    const lostReplyModes = {
      "delayed past socket_timeout": 600,
      "cut off by a closed connection": 0,
    };

    async function withLostReply(
      {
        lose,
        delay,
        clientOptions = {},
        dropFirstConnection = false,
      }: {
        lose: (opcode: number) => boolean;
        delay: number;
        clientOptions?: ClientOptions;
        dropFirstConnection?: boolean;
      },
      block: (dc: Client, proxy: ReplyLosingProxy) => Promise<void>,
    ): Promise<void> {
      const proxy = await new ReplyLosingProxy(lose, delay, dropFirstConnection).start();
      const dc = new Client(`127.0.0.1:${proxy.port}`, {
        socketTimeout: 0.2,
        socketFailureDelay: 0,
        ...clientOptions,
      });
      try {
        await withNilLogger(() => block(dc, proxy));
      } finally {
        await dc.close();
        await proxy.close();
      }
    }

    const commandNamed = (command: number) => (opcode: number) => opcode === command;
    const raw = { raw: true };
    const getRaw = async (direct: Client, key: string) => bytes(await direct.get(key, raw));

    async function assertNotRetried(block: () => Promise<unknown>): Promise<void> {
      const err: unknown = await block().catch((e: unknown) => e);

      expect(err).toBeInstanceOf(NetworkError);
      expect(err).not.toBeInstanceOf(RetryableNetworkError);
      expect((err as Error).message).toMatch(/may have been applied/);
    }

    for (const [mode, delay] of Object.entries(lostReplyModes)) {
      describe(mode, () => {
        const losing = (command: number, block: (dc: Client) => Promise<void>, count = 1) =>
          withLostReply({ lose: commandNamed(command), delay }, async (dc, proxy) => {
            await block(dc);
            expect(proxy.count(command)).toBe(count);
          });

        it("raises from incr instead of applying it twice", async () => {
          const direct = singleServerClient();
          const key = `incr-${SecureRandom.hex(4)}`;
          await direct.set(key, "10", 0, raw);

          await losing(OP.INCREMENT, (dc) => assertNotRetried(() => dc.incr(key, 1)));

          expect(await getRaw(direct, key)).toBe("11");
        });

        it("retries get and returns the value", async () => {
          const key = `get-${SecureRandom.hex(4)}`;
          await singleServerClient().set(key, "value");

          await losing(OP.GET, async (dc) => expect(await dc.get(key)).toBe("value"), 2);
        });

        it("retries a set without a CAS", async () => {
          const key = `set-${SecureRandom.hex(4)}`;

          const set = async (dc: Client) =>
            expect(isOpAddsetSucceeds(await dc.set(key, "value"))).toBeTruthy();
          await losing(OP.SET, set, 2);

          expect(await singleServerClient().get(key)).toBe("value");
        });

        it("retries a replace without a CAS", async () => {
          const direct = singleServerClient();
          const key = `replace-${SecureRandom.hex(4)}`;
          await direct.set(key, "old");

          const replace = async (dc: Client) =>
            expect(isOpReplaceSucceeds(await dc.replace(key, "new"))).toBeTruthy();
          await losing(OP.REPLACE, replace, 2);

          expect(await direct.get(key)).toBe("new");
        });

        it("raises from add instead of returning false for an add that succeeded", async () => {
          const key = `add-${SecureRandom.hex(4)}`;

          await losing(OP.ADD, (dc) => assertNotRetried(() => dc.add(key, "value")));

          expect(await singleServerClient().get(key)).toBe("value");
        });

        const casOf = async (dc: Client, key: string) => (await dc.getCas(key, raw))[1];
        type Call = (dc: Client, key: string) => Promise<unknown>;
        const setCas: Call = async (dc, key) => dc.setCas(key, "new", await casOf(dc, key), 0, raw);
        const replaceCas: Call = async (dc, key) =>
          dc.replaceCas(key, "new", await casOf(dc, key), 0, raw);
        const deleteCas: Call = async (dc, key) => dc.deleteCas(key, await casOf(dc, key));
        const cases: Record<string, [number, string, Call, string | null]> = {
          decr: [OP.DECREMENT, "19", (dc, key) => dc.decr(key, 1), "18"],
          append: [OP.APPEND, "a", (dc, key) => dc.append(key, "b"), "ab"],
          prepend: [OP.PREPEND, "a", (dc, key) => dc.prepend(key, "b"), "ba"],
          set_cas: [OP.SET, "old", setCas, "new"],
          replace_cas: [OP.REPLACE, "old", replaceCas, "new"],
          delete_cas: [OP.DELETE, "old", deleteCas, null],
          cas: [OP.SET, "old", (dc, key) => dc.cas(key, 0, raw, () => "new"), "new"],
        };
        for (const [name, [command, initial, call, expected]] of Object.entries(cases)) {
          it(`raises from ${name} instead of retrying it`, async () => {
            const direct = singleServerClient();
            const key = `${name}-${SecureRandom.hex(4)}`;
            await direct.set(key, initial, 0, raw);

            await losing(command, (dc) => assertNotRetried(() => call(dc, key)));

            const assertEqual = (value: unknown) => expect(value).toBe(expected);
            const assertNil = (value: unknown) => expect(value).toBeNull();
            (expected ? assertEqual : assertNil)(await getRaw(direct, key));
          });
        }

        it("does not replay an incr with an initial value for a base64-encoded key", async () => {
          const key = `counter ${SecureRandom.hex(4)}`;

          await withLostReply({ lose: commandNamed(OP.INCREMENT), delay }, async (dc, proxy) => {
            await assertNotRetried(() => dc.incr(key, 1, 0, 5));
            expect(proxy.count(OP.INCREMENT)).toBe(1);
            expect(proxy.count(OP.VERSION)).toBe(1);
          });

          expect(await getRaw(singleServerClient(), key)).toBe("5");
        });

        it("raises from fetch_with_lock instead of losing the recache race it won", async () => {
          const key = `lock-${SecureRandom.hex(4)}`;
          const flunk = () => expect.unreachable("the block ran");

          await losing(OP.ADD, (dc) => assertNotRetried(() => dc.fetchWithLock(key, flunk)));
        });
      });
    }

    it("retries an incr when the connection closes while connecting", async () => {
      const direct = singleServerClient();
      const key = `incr-${SecureRandom.hex(4)}`;
      await direct.set(key, "10", 0, raw);

      await withLostReply(
        { lose: () => false, delay: 0, dropFirstConnection: true },
        async (dc, proxy) => {
          expect(await dc.incr(key, 1)).toBe(11);
          expect(proxy.count(OP.INCREMENT)).toBe(1);
        },
      );

      expect(await getRaw(direct, key)).toBe("11");
    });

    it("retries an incr when connecting is refused once", async () => {
      const direct = singleServerClient();
      const key = `incr-${SecureRandom.hex(4)}`;
      await direct.set(key, "10", 0, raw);
      const dc = singleServerClient({ socketFailureDelay: 0 });
      const open = vi
        .spyOn(ConnectionManager.prototype, "memcachedSocket")
        .mockRejectedValueOnce(new Errno.ECONNREFUSED());
      onTestFinished(() => open.mockRestore());

      await withNilLogger(async () => {
        expect(await dc.incr(key, 1)).toBe(11);
      });

      expect(open.mock.calls.length).toBe(2);
      expect(await getRaw(direct, key)).toBe("11");
    });

    it("retries an incr when draining an earlier quiet block fails", async () => {
      const direct = singleServerClient();
      const key = `incr-${SecureRandom.hex(4)}`;
      const quietKey = `quiet-${SecureRandom.hex(4)}`;
      await direct.set(key, "10", 0, raw);

      await withLostReply(
        { lose: commandNamed(OP.NOOP), delay: 0, clientOptions: { deferDrain: true } },
        async (dc, proxy) => {
          await dc.quiet(() => dc.set(quietKey, "value"));

          expect(await dc.incr(key, 1)).toBe(11);
          expect(proxy.count(OP.INCREMENT)).toBe(1);
          expect(proxy.count(OP.SETQ)).toBe(1);
        },
      );

      expect(await getRaw(direct, key)).toBe("11");
      expect(await direct.get(quietKey)).toBe("value");
    });
  });
});
