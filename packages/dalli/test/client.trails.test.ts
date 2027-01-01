import "./helper.js";
import net, { type Socket } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { Client } from "../lib/client.js";
import {
  Dalli,
  DalliError,
  DeadlineExceededError,
  MarshalError,
  NetworkError,
  RingError,
} from "../lib/dalli.js";
import type { Base } from "../lib/protocol/base.js";
import type { ConnectionManager } from "../lib/protocol/connection-manager.js";
import { StringMarshaller } from "../lib/protocol/string-marshaller.js";
import { ValueMarshaller } from "../lib/protocol/value-marshaller.js";
import { KeyManager } from "../lib/key-manager.js";
import { Instrumentation } from "../lib/instrumentation.js";
import {
  OP,
  type MockRequest,
  buildReply,
  fakeMemcached,
  miss,
  rawHit,
} from "./utils/memcached-mock.js";

describe("Dalli::Client", () => {
  it("truncates a long key by character, never splitting a surrogate pair", () => {
    const key = new KeyManager({}).validateKey("ab" + "😀".repeat(200));
    expect(key).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(key).not.toMatch(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });

  it("raises ArgumentError for an expires_in that has no to_i", () => {
    // @ts-expect-error raises ArgumentError
    expect(() => new Client("127.0.0.1:11211", { expiresIn: true })).toThrow(ArgumentError);
    // @ts-expect-error raises ArgumentError
    expect(() => new Client("127.0.0.1:11211", { expiresIn: [] })).toThrow(ArgumentError);
    expect(() => new Client("127.0.0.1:11211", { expiresIn: 60n })).not.toThrow();
  });

  it("takes the default ttl for a false ttl, as ttl ||= does", async () => {
    const client = new Client("127.0.0.1:11211", { expiresIn: 60 });
    client["perform"] = async (...args: unknown[]) => args;
    expect(await client.set("k", "v", false)).toEqual(["set", "k", "v", 60, 0, null]);
  });

  it("rejects bad delete options before it reaches a server", async () => {
    const client = new Client("127.0.0.1:1");
    // @ts-expect-error raises ArgumentError
    await expect(client.delete("k", { tombstoneTtl: 30 })).rejects.toThrow(
      "tombstone_ttl requires invalidate: true",
    );
    await expect(client.delete("k", { invalidate: true, tombstoneTtl: "x" })).rejects.toThrow(
      'tombstone_ttl must be an Integer, got "x"',
    );
  });

  it("raises ArgumentError for a keepalive option outside what Linux accepts", () => {
    expect(() => new Client("127.0.0.1:11211", { keepaliveCount: 128 })).toThrow(
      "keepaliveCount must be an Integer between 1 and 127, got 128",
    );
    expect(() => new Client("127.0.0.1:11211", { keepaliveIdle: 0 })).toThrow(ArgumentError);
    expect(() => new Client("127.0.0.1:11211", { keepaliveIdle: false })).not.toThrow();
  });

  it("reads a String argument as Integer(value, 10) does", () => {
    const client = new Client("127.0.0.1:11211") as unknown as {
      ttlOrDefault(ttl: unknown): number;
      validateUint64Bang(name: string, value: unknown): bigint | null;
    };
    expect(client.ttlOrDefault(" 300\n")).toBe(300);
    expect(() => client.ttlOrDefault("abc")).toThrow('ttl must be an Integer, got "abc"');
    expect(client.validateUint64Bang("amt", " 300\n")).toBe(300n);
    expect(() => client.validateUint64Bang("amt", "abc")).toThrow(ArgumentError);
  });

  it("raises Integer's ArgumentError for a max_response_bytes that is not a number", () => {
    for (const marshaller of [ValueMarshaller, StringMarshaller]) {
      expect(() => new marshaller({ maxResponseBytes: "abc" })).toThrow(
        'invalid value for Integer(): "abc"',
      );
      expect(new marshaller({ maxResponseBytes: " 300\n" }).maxResponseBytes).toBe(300);
    }
  });

  it("names the Ruby class in a raw-mode error", () => {
    const strings = new StringMarshaller({});
    const values = new ValueMarshaller({});
    for (const [value, name] of [
      [1, "Integer"],
      [{}, "Hash"],
    ] as const) {
      expect(() => strings.store("k", value)).toThrow(
        `Dalli in :raw mode only supports strings, got: ${name}`,
      );
      expect(() => values.store("k", value, { raw: true })).toThrow(
        `Dalli raw mode requires string values, got: ${name}`,
      );
    }
  });
});

describe("Dalli::Client#get_multi with a block", () => {
  let span: { attributes: Record<string, unknown>; finished: boolean };

  beforeEach(() => {
    span = { attributes: {}, finished: false };
    Instrumentation.setTracer({
      startActiveSpan: (_name: string, _options: object, block: (span: unknown) => unknown) =>
        block({
          setAttributes: (attrs: object) => Object.assign(span.attributes, attrs),
          recordException: () => {},
          setStatus: () => {},
          end: () => (span.finished = true),
        }),
    } as never);
  });

  afterEach(() => {
    Instrumentation._tracer = undefined;
  });

  it("yields inside the span and records the hits and misses", async () => {
    const { address } = await fakeMemcached((socket, request) => {
      if (request.key !== "c") socket.write(rawHit(request, "1"));
    });
    const dc = new Client(address);
    const yielded: unknown[] = [];

    await dc.getMulti("a", "b", "c", (k: string) => yielded.push(k, span.finished));

    expect(yielded).toEqual(["a", false, "b", false]);
    expect(span.finished).toBe(true);
    expect(span.attributes).toEqual({ "db.memcached.hit_count": 2, "db.memcached.miss_count": 1 });
    await dc.close();
  });

  it("raises what the block raises at once, closing a connection with replies to come", async () => {
    let drop = () => {};
    const { address, stats } = await fakeMemcached((socket, request) => {
      if (request.key === "a") socket.write(rawHit(request, "a"));
      drop = () => socket.destroy();
    });
    const dc = new Client(address, { socketTimeout: 30 });
    const block = async (k: string) => {
      if (stats.connections === 2) drop();
      await sleep(200);
      throw new Error(`from the block: ${k}`);
    };

    for (const connections of [1, 2]) {
      await expect(dc.getMulti("a", "b", block)).rejects.toThrow("from the block: a");
      expect(stats.connections).toBe(connections);
    }
    await dc.close();
  });

  it("raises for keys whose server failed and is unreachable on the retry", async () => {
    const { address } = await fakeMemcached((socket) => {
      dc["ring"]().servers[0]["_connectionManager"].port = 1;
      socket.destroy();
    });
    const dc = new Client(address, { failover: false, socketFailureDelay: 0 });

    await expect(dc.getMulti("a", () => null)).rejects.toThrow(/failed during this request/);
    await dc.close();
  });
});

const answerNoop = (socket: Socket, request: MockRequest) => {
  if (request.opcode === OP.NOOP) socket.write(buildReply(request));
  else if (request.key.startsWith("missing")) socket.write(miss(request));
};

async function twoServers(onRequest: Parameters<typeof fakeMemcached>[0]) {
  const servers = [await fakeMemcached(onRequest), await fakeMemcached(onRequest)];
  return { addresses: servers.map((s) => s.address), stats: servers.map((s) => s.stats) };
}

describe("Dalli::Client#get_with_metadata", () => {
  it("answers null for each field only the meta protocol reports, when asked for it", async () => {
    const { address } = await fakeMemcached((socket, request) => socket.write(miss(request)));
    const dc = new Client(address);
    const found = { value: null, cas: 0, wonRecache: false, stale: false, lostRecache: false };

    expect(await dc.getWithMetadata("k")).toEqual({ ...found, miss: true });
    const options: Record<string, unknown> = {
      returnHitStatus: 0,
      returnLastAccess: "",
      returnTtlRemaining: true,
    };
    const fields = { hitBefore: null, lastAccess: null, ttlRemaining: null };
    expect(await dc.getWithMetadata("k", options)).toEqual({ ...found, miss: true, ...fields });
    await expect(dc.getWithMetadata("k", { recacheTtl: "x" })).rejects.toThrow(ArgumentError);
    await dc.close();
  });
});

describe("Dalli::Client TTLs", () => {
  it("sends each TTL as the expiry memcached reads it as", async () => {
    const expiries: number[] = [];
    const { address } = await fakeMemcached((socket, request) => {
      expiries.push(request.extras.readUInt32BE(4));
      socket.write(buildReply(request));
    });
    const dc = new Client(address);
    onTestFinished(() => dc.close());
    const [month, year] = [30 * 24 * 60 * 60, 365 * 24 * 60 * 60];
    for (const ttl of [month, 2 ** 31 - 1, "300", -1, -(2 ** 31)]) await dc.set("k", "v", ttl);
    expect(expiries).toEqual([month, 2 ** 31 - 1, 300, month + 1, month + 1]);
    await dc.set("k", "v", year);
    expect(Math.abs(expiries.at(-1)! - Date.now() / 1000 - year)).toBeLessThan(5);
  });
});

describe("Dalli::Client#with_deadline over memjs", () => {
  it("keeps overlapping blocks, and calls outside them, apart", async () => {
    const { address } = await fakeMemcached((s, request) => s.write(miss(request)));
    const dc = new Client(address);
    onTestFinished(() => dc.close());
    const overlapping = [
      dc.withDeadline(0.05, () => sleep(20)),
      dc.withDeadline(5, () => sleep(80).then(() => dc.get("k"))),
    ];
    await sleep(60);
    expect(await dc.get("k")).toBeNull();
    expect((await Promise.all(overlapping))[1]).toBeNull();
    expect(await dc.get("k")).toBeNull();
  });

  it("bounds a connect that never completes, and drops the socket being opened", async () => {
    const dc = new Client("192.0.2.1:11211", { socketTimeout: 2 });
    const socket = new net.Socket();
    const connect = vi.spyOn(net, "connect").mockReturnValue(socket);
    onTestFinished(() => connect.mockRestore());
    await expect(dc.withDeadline(0.1, () => dc.get("k"))).rejects.toThrow(DeadlineExceededError);
    expect(socket.destroyed).toBe(true);
    expect(dc["ring"]().servers[0]["_connectionManager"]["_failCount"]).toBe(0);
  });

  it("stops the timer of a request that finished, keeping the connection", async () => {
    const { address, stats } = await fakeMemcached((s, request) => s.write(miss(request)));
    const dc = new Client(address);
    onTestFinished(() => dc.close());

    expect(await dc.withDeadline(0.1, () => dc.get("k"))).toBeNull();
    await sleep(150);
    expect(await dc.get("k")).toBeNull();
    expect(stats.connections).toBe(1);
  });
});

describe("Dalli::Client#quiet", () => {
  it("leaves requests made outside the block, or in a thread it starts, unquiet", async () => {
    const { address, stats } = await fakeMemcached((socket, request) => {
      if (request.opcode !== OP.SETQ) socket.write(rawHit(request, ""));
    });
    const dc = new Client(address);
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    const quiet = dc.quiet(async () => {
      await Promise.all([dc.set("a", 1), dc.set("b", 2)]);
      expect(await new Thread(() => dc.set("c", 3)).value()).toBe(1);
      await released;
      await dc.set("d", 4);
    });
    expect(await dc.set("e", 5)).toBe(1);
    release();
    await quiet;

    expect(stats.opcodes.filter((op) => op === OP.SETQ)).toHaveLength(3);
    expect(stats.opcodes.filter((op) => op === OP.SET)).toHaveLength(2);
    expect(stats.opcodes.at(-1)).toBe(OP.NOOP);
    await dc.close();
  });
});

describe("Dalli::Client across two servers", () => {
  it("raises for keys get_multi lost to a server unreachable on the retry", async () => {
    const { addresses } = await twoServers((socket) => {
      for (const s of dc["ring"]().servers) s["_connectionManager"].port = 1;
      socket.destroy();
    });
    const dc = new Client(addresses, { failover: false, socketFailureDelay: 0 });
    await expect(dc.getMulti("a", "b", "c")).rejects.toThrow(/failed during this request/);
  });

  it("counts the keys delete_multi found, as one quiet batch per server", async () => {
    const { addresses, stats } = await twoServers(answerNoop);
    const keys = Array.from({ length: 20 }, (_, i) => `k${i}`);
    for (const servers of [addresses.slice(0, 1), addresses]) {
      const client = new Client(servers);
      expect(await client.deleteMulti([...keys, "missing1", "missing2"])).toBe(20);
      await client.close();
    }
    for (const { opcodes } of stats)
      expect(new Set(opcodes)).toEqual(new Set([OP.DELETEQ, OP.NOOP]));
  });

  it("logs only the key that failed to marshal in set_multi", async () => {
    const { addresses, stats } = await twoServers(answerNoop);
    const client = new Client(addresses);
    const error = vi.spyOn(Dalli.logger(), "error").mockReturnValue(true);
    onTestFinished(() => error.mockRestore());
    const good = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`good_${i}`, i]));
    await expect(client.setMulti({ ...good, bad: () => {} })).rejects.toThrow(MarshalError);
    expect(error.mock.calls[0][0]).toMatch(/^Marshalling error for key 'bad'/);
    expect(error).toHaveBeenCalledTimes(2);
    const written = stats.flatMap(({ opcodes }) => opcodes).filter((op) => op === OP.SETQ);
    expect(written).toHaveLength(20);
  });

  it("gives up on servers that take set_multi's writes but never answer the noop", async () => {
    const { addresses } = await twoServers((socket) => socket.destroy());
    const client = new Client(addresses, { socketFailureDelay: 0 });
    await expect(client.setMulti({ a: 1, b: 2, c: 3 })).rejects.toThrow(DalliError);
  });

  it("writes to every server first, then counts a failure only for the first one read", async () => {
    let written = 0;
    const { addresses } = await twoServers((socket, { opcode }) => {
      if (opcode === OP.NOOP) socket.destroy();
      else written += 1;
    });
    const keys = Array.from({ length: 20 }, (_, i) => `k${i}`);
    for (const call of [
      (dc: Client) => dc.setMulti(Object.fromEntries(keys.map((k) => [k, "v"]))),
      (dc: Client) => dc.deleteMulti(keys),
    ]) {
      const dc = new Client(addresses, { socketMaxFailures: 1, failover: false });
      onTestFinished(() => dc.close());
      written = 0;
      await expect(call(dc)).rejects.toThrow(NetworkError);
      await vi.waitFor(() => expect(written).toBe(20));
      const managers = dc["ring"]().servers.map((s: Base) => s["_connectionManager"]);
      expect(managers.filter((m: ConnectionManager) => m["_downAt"] !== null)).toHaveLength(1);
      expect(managers.map((m: ConnectionManager) => m["_failCount"])).toEqual([0, 0]);
    }
  });

  it("writes again what a server had not answered when its connection dropped", async () => {
    const dropped = new Set<string>();
    const stored = new Set<string>();
    const { addresses } = await twoServers((socket, request) => {
      if (request.opcode === OP.NOOP) socket.write(buildReply(request));
      else if (dropped.size === 0) {
        dropped.add(request.key);
        socket.destroy();
      } else stored.add(request.key);
    });
    const dc = new Client(addresses, { socketFailureDelay: 0 });
    onTestFinished(() => dc.close());
    const keys = Array.from({ length: 20 }, (_, i) => `k${i}`);
    await dc.setMulti(Object.fromEntries(keys.map((k) => [k, "v"])));
    expect(stored).toEqual(new Set(keys));
  });

  it("raises RingError for keys with no server available", async () => {
    for (const servers of ["127.0.0.1:1", "127.0.0.1:1,localhost:1"]) {
      const client = new Client(servers, { socketFailureDelay: 0 });
      await expect(client.setMulti({ a: 1, b: 2 })).rejects.toThrow(RingError);
      await expect(client.deleteMulti(["a", "b"])).rejects.toThrow(RingError);
    }
  });

  it("raises for a blank key given to get_multi_cas", async () => {
    await expect(new Client("127.0.0.1:1").getMultiCas("a", null)).rejects.toThrow(ArgumentError);
  });

  it("interrupts a multi-server request while one server hangs", async () => {
    const answering = await fakeMemcached((socket, request) => {
      if (request.opcode === OP.NOOP) socket.write(buildReply(request));
    });
    const servers = [(await fakeMemcached(() => {})).address, answering.address];
    const calls: ((dc: Client, keys: string[]) => Promise<unknown>)[] = [
      (dc, keys) => dc.setMulti(Object.fromEntries(keys.map((k) => [k, "v"]))),
      (dc, keys) => dc.getMulti(keys),
    ];
    for (const [call, reversed] of calls.flatMap((c) => [
      [c, false] as const,
      [c, true] as const,
    ])) {
      const dc = new Client(servers, { socketTimeout: 10 });
      const candidates = Array.from({ length: 50 }, (_, i) => `k${i}`);
      const groups = await dc["ring"]().keysGroupedByServer(candidates);
      const keys = [...groups.values()].map(([key]) => key);
      if (reversed) keys.reverse();
      await expect(Timeout.timeout(0.2, null, null, () => call(dc, keys))).rejects.toThrow(
        Timeout.Error,
      );
      const thread = new Thread(() => call(dc, keys).catch((e: unknown) => e));
      await thread.join(0.2);
      thread.raise("stop");
      expect(await thread.join(1)).toBe(thread);
      await dc.close();
    }
  });
});

describe("Dalli::Client#validate_integer!", () => {
  it("raises ArgumentError for what Integer() rejects", () => {
    const client = new Client("127.0.0.1:11211");
    expect(client.validateIntegerBang("recache_ttl", "010")).toBe(10);
    for (const bad of ["5\r\nflush_all\r\n", {}, Infinity]) {
      expect(() => client.validateIntegerBang("recache_ttl", bad)).toThrow(ArgumentError);
    }
  });
});
