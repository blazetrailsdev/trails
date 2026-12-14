import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { Client } from "../lib/client.js";
import { StringMarshaller } from "../lib/protocol/string-marshaller.js";
import { ValueMarshaller } from "../lib/protocol/value-marshaller.js";
import { KeyManager } from "../lib/key-manager.js";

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
    expect(() => client.validateUint64Bang("amt", 1.5)).toThrow(ArgumentError);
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
      [true, "TrueClass"],
      [{}, "Hash"],
      [null, "NilClass"],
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
