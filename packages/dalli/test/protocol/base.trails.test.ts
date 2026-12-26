import { once } from "node:events";
import { type AddressInfo, Socket, createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Client } from "../../lib/client.js";
import type { Base } from "../../lib/protocol/base.js";
import { DeadlineExceededError, NetworkError, ValueOverMaxSize } from "../../lib/dalli.js";
import { socks } from "../helper.js";
import {
  OP,
  buildReply,
  fakeMemcached,
  miss,
  parseRequest,
  rawHit,
  versionReply,
  type MockRequest,
} from "../utils/memcached-mock.js";

describe("Dalli::Protocol::Base", () => {
  it("fails a request whose connection the server closes, rather than waiting on it", async () => {
    const { address } = await fakeMemcached((socket) => socket.end());
    const dc = new Client([address], { socketFailureDelay: 0 });

    await expect(dc.get("a")).rejects.toThrow(NetworkError);
    await dc.close();
  });

  it("fails a request on a connection the server closed while it was idle", async () => {
    let gets = 0;
    const { address, stats } = await fakeMemcached((socket, request) => {
      gets++;
      if (gets > 1) {
        socket.end();
        return;
      }
      socket.write(miss(request));
      setTimeout(() => socket.end(), 20);
    });
    const dc = new Client([address], { socketFailureDelay: 0 });

    expect(await dc.get("a")).toBeNull();
    await sleep(1_050);

    await expect(dc.get("a")).rejects.toThrow(NetworkError);
    expect(stats.connections).toBe(3);
    await dc.close();
  });

  it("reconnects without counting a failure when the server closed the idle connection", async () => {
    let requests = 0;
    const { address, stats } = await fakeMemcached((socket, request) => {
      requests++;
      socket.write(miss(request));
      if (requests === 1) setTimeout(() => socket.end(), 20);
    });
    const dc = new Client([address], { socketFailureDelay: 0, socketMaxFailures: 1 });

    expect(await dc.get("a")).toBeNull();
    await sleep(1_050);

    expect(await dc.get("a")).toBeNull();
    expect(await dc.get("b")).toBeNull();
    expect(stats.connections).toBe(2);
    await dc.close();
  });

  it("keeps the connection after a value fails to marshal", async () => {
    const { address, stats } = await fakeMemcached((socket, request) => {
      socket.write(miss(request));
    });
    const dc = new Client([address], { socketFailureDelay: 0 });

    expect(await dc.get("a")).toBeNull();
    await expect(dc.set("b", "x".repeat(2 * 1024 * 1024), 0, { raw: true })).rejects.toThrow(
      ValueOverMaxSize,
    );
    expect(await dc.get("a")).toBeNull();
    expect(stats.connections).toBe(1);
    await dc.close();
  });

  it("does not send an incr again when a concurrent request shares its connection", async () => {
    const { address, stats } = await fakeMemcached((socket) => socket.end());
    const dc = new Client([address], { socketFailureDelay: 0 });

    const results = await Promise.allSettled([dc.incr("counter", 1), dc.get("a")]);

    expect(results.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(stats.opcodes.filter((op) => op === OP.INCREMENT)).toHaveLength(1);
    await dc.close();
  });

  it("fails within socket_timeout of its last reply, whatever else the server sends", async () => {
    const noise = [
      Buffer.alloc(24, "x"),
      miss({ opcode: OP.GET, opaque: 0xffffffff } as MockRequest),
    ];
    for (const chunk of noise) {
      const { address } = await fakeMemcached((socket) => {
        const sending = setInterval(() => socket.write(chunk), 10);
        socket.on("close", () => clearInterval(sending));
      });
      const dc = new Client([address], { socketTimeout: 0.3, socketMaxFailures: 1 });
      onTestFinished(() => dc.close());
      const started = performance.now();

      await expect(dc.get("a")).rejects.toThrow(NetworkError);
      expect(performance.now() - started).toBeLessThan(2_000);
    }
  });

  it("sends the whole of a request the server refuses from its header", async () => {
    let received = 0;
    let socket: Socket;
    const server = createServer((sock) => {
      let version = false;
      sock.on("data", (data: Buffer) => {
        if (!version) {
          version = true;
          sock.write(versionReply(parseRequest(data)![0]));
          socket = sock;
          return;
        }
        if (received === 0) {
          sock.write(
            buildReply({ opcode: OP.SET, opaque: data.readUInt32BE(12) }, 0x03, "Too large."),
          );
        }
        received += data.length;
        sock.pause();
        setTimeout(() => sock.resume(), 1);
      });
    });
    await once(server.listen(0, "127.0.0.1"), "listening");
    onTestFinished(() => void (socket.destroy(), server.close()));
    const { port } = server.address() as AddressInfo;
    const options = { raw: true, valueMaxBytes: 32 * 1024 * 1024 };
    const dc = new Client(`127.0.0.1:${port}`, options);
    onTestFinished(() => dc.close());

    const value = "x".repeat(16 * 1024 * 1024);
    await expect(dc.set("k", value)).rejects.toThrow(ValueOverMaxSize);
    await vi.waitFor(() => expect(received).toBe(24 + 8 + 1 + value.length), 8_000);
    expect(dc["ring"]().servers[0].isConnected()).toBe(true);
  });

  it("keeps a server that takes longer than socket_timeout to send one reply", async () => {
    const { address } = await fakeMemcached((socket, request) => {
      const reply = rawHit(request, "v".repeat(100));
      for (let i = 0; i < 4; i++) {
        const part = reply.subarray(i * 32, i === 3 ? undefined : (i + 1) * 32);
        setTimeout(() => socket.write(part), 150 * i);
      }
    });
    const dc = new Client([address], { socketTimeout: 0.3, socketMaxFailures: 1 });
    onTestFinished(() => dc.close());

    expect(await dc.get("a", { raw: true })).toHaveLength(100);
  });

  it("keeps a request that takes longer than socket_timeout to send", async () => {
    const { address } = await fakeMemcached((socket, request) => {
      if (request.opcode === OP.SET) return socket.write(buildReply(request));
      if (request.opcode === OP.NOOP) socket.write(buildReply(request));
    });
    const dc = new Client([address], { socketTimeout: 0.3, socketMaxFailures: 1, raw: true });
    onTestFinished(() => dc.close());
    await dc.set("a", "1");
    const { sock } = dc["ring"]().servers[0]["_connectionManager"];
    const { _socket: socket } = sock as unknown as { _socket: Socket };
    const write = socket._write.bind(socket);
    socket._writev = undefined;
    socket._write = (chunk, encoding, callback) =>
      void setTimeout(() => write(chunk, encoding, callback), 50);

    const value = "x".repeat(100_000);
    const pairs = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`k${i}`, value]));
    const started = performance.now();
    await dc.setMulti(pairs);

    expect(performance.now() - started).toBeGreaterThan(300);
  });

  it("opens one connection for concurrent first requests", async () => {
    const { address, stats } = await fakeMemcached(() => {});
    const dc = new Client([address], {
      socketTimeout: 0.2,
      socketFailureDelay: 0,
      socketMaxFailures: 1,
    });

    await Promise.allSettled([dc.get("a"), dc.get("b"), dc.get("c")]);

    expect(stats.connections).toBe(1);
    await dc.close();
  });

  const keys = Array.from({ length: 20 }, (_, i) => `a${i}`);
  const pairs = Object.fromEntries(keys.map((k) => [k, "v"]));

  async function twoServers(withholdNoop = false): Promise<string[]> {
    const reply = () => {
      let hits: Buffer[] = [];
      return fakeMemcached((socket, request) => {
        if (request.opcode === OP.GET) socket.write(miss(request));
        else if (request.opcode === OP.GETKQ && withholdNoop) socket.write(rawHit(request, "1"));
        else if (request.opcode === OP.GETKQ) hits.push(rawHit(request, "1"));
        else if (request.opcode === OP.NOOP && !withholdNoop) {
          socket.write(Buffer.concat([...hits, buildReply(request)]));
          hits = [];
        }
      });
    };
    return [(await reply()).address, (await reply()).address];
  }

  it("raises when a request made from inside a get_multi block closes its connection", async () => {
    for (const withholdNoop of [false, true]) {
      const addresses = await twoServers(withholdNoop);
      for (const threadsafe of [false, true]) {
        for (const servers of [addresses.slice(0, 1), addresses]) {
          for (const sets of withholdNoop ? [false] : [false, true]) {
            const dc = new Client(servers, { socketFailureDelay: 0, threadsafe });
            let yields = 0;
            const nested = async () => {
              yields += 1;
              if (sets) await dc.setMulti(pairs);
              else for (const key of keys) await dc.get(key);
            };
            await expect(dc.getMulti(keys, nested)).rejects.toThrow(/while a get_multi was/);
            expect(yields).toBe(1);
            await dc.close();
          }
        }
      }
    }
  });

  it("does not deadlock two get_multi blocks that each reach the other's server", async () => {
    const dc = new Client(await twoServers(), { socketFailureDelay: 0 });
    onTestFinished(() => dc.close());
    const servers = await Promise.all(keys.map((k) => dc["ring"]().serverForKey(k)));
    const [a, b] = dc["ring"]().servers.map((s: Base) => keys[servers.indexOf(s)]);
    const order: string[] = [];
    const flow = (key: string, other: string) =>
      dc.getMulti(key, async () => {
        order.push(key);
        await sleep(5);
        await dc.get(other);
        order.push(key);
      });
    await Promise.all([flow(a, b), flow(b, a)]);
    expect(order).toEqual([a, a, b, b]);
  });

  it("makes a request from outside a get_multi block wait for its replies", async () => {
    const dc = new Client(await twoServers(), { socketFailureDelay: 0 });
    onTestFinished(() => dc.close());
    let finish = () => {};
    let yielded = () => {};
    const blocked = new Promise<void>((resolve) => (finish = resolve));
    const inBlock = new Promise<void>((resolve) => (yielded = resolve));
    const multi = dc.getMulti("a", () => (yielded(), blocked));
    await inBlock;
    const outside = dc.get("c").then((value) => ["read", value]);
    expect(await Promise.race([outside, sleep(50, "waiting")])).toBe("waiting");
    finish();
    expect(await multi).toBeNull();
    expect(await outside).toEqual(["read", null]);
  });

  it("does not count a get_multi block that outlasts the deadline as a wait for replies", async () => {
    for (const servers of [(await twoServers()).slice(0, 1), await twoServers()]) {
      const dc = new Client(servers, { socketMaxFailures: 1 });
      onTestFinished(() => dc.close());
      await dc.getMulti(keys);
      const before = socks(dc);
      const yielded: string[] = [];

      await dc.withDeadline(0.1, () =>
        dc.getMulti(keys, async (k: string) => {
          if (yielded.push(k) === 1) await sleep(200);
        }),
      );

      expect(yielded.sort()).toEqual([...keys].sort());
      for (const key of keys) expect(await dc.get(key)).toBeNull();
      for (const [i, sock] of socks(dc).entries()) expect(sock).toBe(before[i]);
    }
  });

  it("raises once the deadline passes with a get_multi's replies still to come", async () => {
    const dc = new Client(await twoServers(true), { socketTimeout: 5, socketMaxFailures: 1 });
    onTestFinished(() => dc.close());
    const started = performance.now();
    const multi = dc.withDeadline(0.2, () => dc.getMulti(keys, () => {}));

    await expect(multi).rejects.toThrow(DeadlineExceededError);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it("refuses a bad routing token it is handed directly", async () => {
    const dc = new Client((await twoServers()).slice(0, 1));
    onTestFinished(() => dc.close());
    const [server] = dc["ring"]().servers;
    for (const [opkey, ...args] of [
      ["get", "k"],
      ["gat", "k", 60],
      ["cas", "k"],
      ["metaGet", "k"],
      ["set", "k", "v", 0, 0],
      ["append", "k", "v"],
      ["delete", "k", 0],
      ["incr", "k", 1, 0, null],
      ["readMultiReq", ["k"]],
      ["deleteMultiReq", ["k"]],
      ["pipelinedDelete", "k"],
    ] as [string, ...unknown[]][]) {
      const message = "l_token must not contain whitespace or control characters";
      await expect(server.request(opkey, ...args, { lToken: "a b" }), opkey).rejects.toThrow(
        new ArgumentError(message),
      );
    }
  });

  it("sends the requests of a set_multi together, flushing at 64 KiB", async () => {
    const dc = new Client(await twoServers(), { raw: true });
    onTestFinished(() => dc.close());
    await dc.getMulti(keys);
    const flush = vi.spyOn(Socket.prototype, "uncork");
    onTestFinished(() => flush.mockRestore());
    await dc.setMulti(pairs);
    expect(flush).toHaveBeenCalledTimes(2);
    flush.mockClear();
    await dc.setMulti({ ...pairs, a0: "x".repeat(70_000) });
    expect(flush.mock.calls.length).toBeGreaterThan(2);
  });

  it("refuses an ssl_context rather than connecting in the clear", async () => {
    const dc = new Client("127.0.0.1:1", { sslContext: {} });

    await expect(dc.get("a")).rejects.toThrow(NotImplementedError);
  });
});
