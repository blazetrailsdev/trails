import "@blazetrails/date";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "../lib/client.js";
import { StringMarshaller } from "../lib/protocol/string-marshaller.js";
import { ValueMarshaller } from "../lib/protocol/value-marshaller.js";
import { KeyManager } from "../lib/key-manager.js";
import { Instrumentation } from "../lib/instrumentation.js";
import { OP, buildReply, fakeMemcached, rawHit } from "./utils/memcached-mock.js";

describe("Dalli::Client", () => {
  it("truncates a long key by character, never splitting a surrogate pair", () => {
    const key = new KeyManager({}).validateKey("ab" + "😀".repeat(200));
    expect(key).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
    expect(key).not.toMatch(/(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });

  it("raises ArgumentError for an expires_in that has no to_i", () => {
    expect(() => new Client("127.0.0.1:11211", { expiresIn: true })).toThrow(ArgumentError);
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
      async inSpan(_name: string, _options: object, block: (span: unknown) => unknown) {
        const result = await block({
          addAttributes: (attrs: object) => Object.assign(span.attributes, attrs),
        });
        span.finished = true;
        return result;
      },
    } as never);
  });

  afterEach(() => {
    Instrumentation._tracer = undefined;
  });

  async function hits(...keys: string[]) {
    return await fakeMemcached((socket, request) => {
      if (request.opcode === OP.NOOP) socket.write(buildReply(request));
      if (request.opcode === OP.GETKQ && keys.includes(request.key)) {
        socket.write(rawHit(request, request.key));
      }
    });
  }

  it("yields inside the span and records the hits and misses", async () => {
    const { address } = await hits("a", "b");
    const dc = new Client(address);
    const yielded: unknown[] = [];

    await dc.getMulti("a", "b", "c", (k: string) => yielded.push(k, span.finished));

    expect(yielded).toEqual(["a", false, "b", false]);
    expect(span.finished).toBe(true);
    expect(span.attributes).toEqual({ "db.memcached.hit_count": 2, "db.memcached.miss_count": 1 });
    await dc.close();
  });

  it("yields a hit before the rest of the replies have arrived", async () => {
    let finish = () => {};
    const { address } = await fakeMemcached((socket, request) => {
      if (request.key === "a") socket.write(rawHit(request, "a"));
      if (request.opcode === OP.NOOP) finish = () => socket.write(buildReply(request));
    });
    const dc = new Client(address);

    const yielded: string[] = [];
    await dc.getMulti("a", "b", async (k: string) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      yielded.push(k);
      finish();
    });

    expect(yielded).toEqual(["a"]);
    await dc.close();
  });

  it("raises what the block raises, and keeps the connection in step", async () => {
    const { address, stats } = await hits("a", "b");
    const dc = new Client(address);
    const yielded: string[] = [];

    await expect(
      dc.getMulti("a", "b", (k: string) => {
        yielded.push(k);
        throw new Error("from the block");
      }),
    ).rejects.toThrow("from the block");

    expect(yielded).toEqual(["a"]);
    expect((await dc.getMulti("a", "b"))!.size).toBe(2);
    expect(stats.connections).toBe(1);
    await dc.close();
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
