import { Socket } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { Client, type ClientOptions } from "../../lib/client.js";
import { NetworkError, RingError } from "../../lib/dalli.js";
import { assertError, memcachedPersistent, singleServerClient } from "../helper.js";
import {
  OP,
  buildReply,
  fakeMemcached,
  gets,
  memcachedMock,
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
      });
    });
  });
});
