import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { Client } from "../lib/client.js";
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

  it("takes the default ttl for a false ttl, as ttl ||= does", () => {
    const client = new Client("127.0.0.1:11211", { expiresIn: 60 }) as unknown as {
      ttlOrDefault(ttl: unknown): number;
    };
    expect(client.ttlOrDefault(false)).toBe(60);
  });

  it("raises ArgumentError for a keepalive option outside what Linux accepts", () => {
    expect(() => new Client("127.0.0.1:11211", { keepaliveCount: 128 })).toThrow(
      "keepaliveCount must be an Integer between 1 and 127, got 128",
    );
    expect(() => new Client("127.0.0.1:11211", { keepaliveIdle: 0 })).toThrow(ArgumentError);
    expect(() => new Client("127.0.0.1:11211", { keepaliveIdle: false })).not.toThrow();
  });
});
