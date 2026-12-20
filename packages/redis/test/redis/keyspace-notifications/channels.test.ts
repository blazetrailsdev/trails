import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import * as CHANNELS from "@blazetrails/redis/keyspace-notifications/channels.js";

describe("TestKeyspaceNotificationsChannels", () => {
  it("keyspace channel for db and key", () => {
    expect(CHANNELS.keyspace("user:42", { db: 3 })).toBe("__keyspace@3__:user:42");
    expect(CHANNELS.keyspace("mykey")).toBe("__keyspace@0__:mykey");
  });

  it("keyevent channel", () => {
    expect(CHANNELS.keyevent("expired")).toBe("__keyevent@0__:expired");
    expect(CHANNELS.keyevent("del", { db: 15 })).toBe("__keyevent@15__:del");
  });

  it("subkeyspace channel", () => {
    expect(CHANNELS.subkeyspace("myhash")).toBe("__subkeyspace@0__:myhash");
  });

  it("subkeyevent channel", () => {
    expect(CHANNELS.subkeyevent("hdel", { db: 2 })).toBe("__subkeyevent@2__:hdel");
  });

  it("subkeyspaceitem channel joins key and subkey with newline", () => {
    expect(CHANNELS.subkeyspaceitem("myhash", "field1")).toBe(
      "__subkeyspaceitem@0__:myhash\nfield1",
    );
  });

  it("subkeyspaceitem rejects newline in key", () => {
    expect(() => CHANNELS.subkeyspaceitem("bad\nkey", "field")).toThrow(ArgumentError);
  });

  it("subkeyspaceitem allows newline in subkey", () => {
    expect(CHANNELS.subkeyspaceitem("k", "f\nield")).toBe("__subkeyspaceitem@0__:k\nf\nield");
  });

  it("subkeyspaceevent channel joins event and key with pipe", () => {
    expect(CHANNELS.subkeyspaceevent("hset", "user:42")).toBe(
      "__subkeyspaceevent@0__:hset|user:42",
    );
  });

  it("builders accept db wildcard", () => {
    expect(CHANNELS.keyevent("*", { db: "*" })).toBe("__keyevent@*__:*");
    expect(CHANNELS.keyspace("user:*", { db: "*" })).toBe("__keyspace@*__:user:*");
  });

  it("builders reject invalid db", () => {
    expect(() => CHANNELS.keyspace("k", { db: -1 })).toThrow(ArgumentError);
    expect(() => CHANNELS.keyspace("k", { db: "1" })).toThrow(ArgumentError);
    expect(() => CHANNELS.keyevent("e", { db: 1.5 })).toThrow(ArgumentError);
  });

  // PERMANENT-SKIP: docs/porting/strings.md, "Ruby Strings are JS string primitives (no mutable String carrier)" — a channel is a JS string with no BINARY encoding tag to assert.
  it.skip("builders return binary strings", () => {});

  it("builders do not mutate arguments", () => {
    const key = "mykey";
    CHANNELS.keyspace(key);

    expect(key).toBe("mykey");
  });

  it("glob escape", () => {
    expect(CHANNELS.globEscape("invoice:*")).toBe("invoice:\\*");
    expect(CHANNELS.globEscape("a?b[c]d\\e")).toBe("a\\?b\\[c\\]d\\\\e");
    expect(CHANNELS.globEscape("plain")).toBe("plain");
    expect(typeof CHANNELS.globEscape("x")).toBe("string");
    expect(CHANNELS.globEscape(strNew([0x6b, 0xff, 0x2a, 0xff]))).toBe(
      strNew([0x6b, 0xff, 0x5c, 0x2a, 0xff]),
    );
    expect(CHANNELS.globEscape("café?")).toBe("café\\?");
  });
});
