import { describe, expect, it } from "vitest";
import { b } from "@blazetrails/ruby-compat/string/b";
import { strNew } from "@blazetrails/ruby-compat/string/bytes";
import * as CHANNELS from "@blazetrails/redis/keyspace-notifications/channels.js";
import * as PARSER from "@blazetrails/redis/keyspace-notifications/parser.js";
import { ParseError as PARSE_ERROR } from "@blazetrails/redis/keyspace-notifications.js";

describe("TestKeyspaceNotificationsParser", () => {
  it("parses keyspace", () => {
    const notification = PARSER.parse("__keyspace@0__:mykey", "set")!;

    expect(notification.family).toBe("keyspace");
    expect(notification.db).toBe(0);
    expect(notification.event).toBe("set");
    expect(notification.key).toBe("mykey");
    expect(notification.subkeys).toHaveLength(0);
  });

  it("parses keyevent", () => {
    const notification = PARSER.parse("__keyevent@15__:expired", "session:42")!;

    expect(notification.family).toBe("keyevent");
    expect(notification.db).toBe(15);
    expect(notification.event).toBe("expired");
    expect(notification.key).toBe("session:42");
    expect(notification.subkeys).toHaveLength(0);
  });

  it("parses key containing colons", () => {
    const notification = PARSER.parse("__keyspace@0__:a:b:c__:d", "del")!;

    expect(notification.key).toBe("a:b:c__:d");
  });

  it("parses subkeyspace multiple subkeys", () => {
    const notification = PARSER.parse("__subkeyspace@0__:myhash", "hset|4:name,5:email")!;

    expect(notification.family).toBe("subkeyspace");
    expect(notification.event).toBe("hset");
    expect(notification.key).toBe("myhash");
    expect(notification.subkeys).toEqual(["name", "email"]);
  });

  it("parses subkeyevent", () => {
    const notification = PARSER.parse("__subkeyevent@0__:hdel", "6:myhash|4:name,5:email")!;

    expect(notification.family).toBe("subkeyevent");
    expect(notification.event).toBe("hdel");
    expect(notification.key).toBe("myhash");
    expect(notification.subkeys).toEqual(["name", "email"]);
  });

  it("parses subkeyevent key containing pipe", () => {
    const notification = PARSER.parse("__subkeyevent@0__:hdel", "7:my|hash|4:name")!;

    expect(notification.key).toBe("my|hash");
    expect(notification.subkeys).toEqual(["name"]);
  });

  it("parses subkeyspaceitem", () => {
    const notification = PARSER.parse("__subkeyspaceitem@0__:myhash\nname", "hset")!;

    expect(notification.family).toBe("subkeyspaceitem");
    expect(notification.event).toBe("hset");
    expect(notification.key).toBe("myhash");
    expect(notification.subkeys).toEqual(["name"]);
    expect(notification.subkey()).toBe("name");
  });

  it("parses subkeyspaceitem subkey containing newline", () => {
    const notification = PARSER.parse("__subkeyspaceitem@0__:myhash\nfie\nld", "hset")!;

    expect(notification.key).toBe("myhash");
    expect(notification.subkey()).toBe("fie\nld");
  });

  it("parses subkeyspaceevent", () => {
    const notification = PARSER.parse("__subkeyspaceevent@0__:hset|user:42", "4:name,5:email")!;

    expect(notification.family).toBe("subkeyspaceevent");
    expect(notification.event).toBe("hset");
    expect(notification.key).toBe("user:42");
    expect(notification.subkeys).toEqual(["name", "email"]);
  });

  it("parses subkeyspaceevent key containing pipe", () => {
    const notification = PARSER.parse("__subkeyspaceevent@0__:hset|user|42", "4:name")!;

    expect(notification.event).toBe("hset");
    expect(notification.key).toBe("user|42");
  });

  it("parses subkeys containing delimiters", () => {
    const subkey = "a|b,c:d\ne";
    const notification = PARSER.parse(
      "__subkeyspace@0__:h",
      `hset|${b(subkey).length}:${subkey},1:x`,
    )!;

    expect(notification.subkeys).toEqual([subkey, "x"]);
  });

  it("parses binary keys and subkeys", () => {
    const key = Uint8Array.from([0x6b, 0xff, 0x00, 0x7c, 0x2c, 0x3a, 0x0a]);
    const subkey = Uint8Array.from([0xc3, 0x28]);
    const payload = Uint8Array.from([
      ...b(`${key.length}:`),
      ...key,
      ...b(`|${subkey.length}:`),
      ...subkey,
    ]);
    const notification = PARSER.parse("__subkeyevent@0__:hdel", payload)!;

    expect(notification.key).toBe(strNew(key));
    expect(notification.subkeys).toEqual([strNew(subkey)]);
  });

  it("preserves duplicate subkeys in order", () => {
    const notification = PARSER.parse("__subkeyspace@0__:h", "hset|1:b,1:a,1:b")!;

    expect(notification.subkeys).toEqual(["b", "a", "b"]);
  });

  it("single subkey still length prefixed", () => {
    const notification = PARSER.parse("__subkeyspace@0__:h", "hset|4:name")!;

    expect(notification.subkeys).toEqual(["name"]);
  });

  it("parses empty subkey", () => {
    const notification = PARSER.parse("__subkeyspace@0__:h", "hset|0:")!;

    expect(notification.subkeys).toEqual([""]);
  });

  it("accepts db wildcard channel", () => {
    const notification = PARSER.parse("__keyevent@*__:expired", "k")!;

    expect(notification.db).toBe("*");
    expect(notification.event).toBe("expired");
  });

  it("carries pattern and raw strings", () => {
    const notification = PARSER.parse("__keyspace@0__:mykey", "set", {
      pattern: "__keyspace@0__:*",
    })!;

    expect(notification.pattern).toBe("__keyspace@0__:*");
    expect(notification.channel).toBe("__keyspace@0__:mykey");
    expect(notification.payload).toBe("set");
  });

  it("returns nil for non notification channel", () => {
    expect(PARSER.parse("some-channel", "hello")).toBeNull();
    expect(PARSER.parse("__keyspace@x__:k", "set")).toBeNull();
    expect(PARSER.parse("keyspace@0__:k", "set")).toBeNull();
  });

  it("raises on truncated subkey value", () => {
    expect(() => PARSER.parse("__subkeyspace@0__:h", "hset|9:short")).toThrow(PARSE_ERROR);
  });

  it("raises on oversized length prefix", () => {
    expect(() =>
      PARSER.parse("__subkeyspace@0__:h", "hset|999999999999999999999999999999999:x"),
    ).toThrow(PARSE_ERROR);
  });

  it("raises on non digit length", () => {
    expect(() => PARSER.parse("__subkeyspace@0__:h", "hset|x:abc")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__subkeyspace@0__:h", "hset|:abc")).toThrow(PARSE_ERROR);
  });

  it("raises on missing pipe", () => {
    expect(() => PARSER.parse("__subkeyspace@0__:h", "hset")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__subkeyevent@0__:hdel", "6:myhash4:name")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__subkeyspaceevent@0__:hset", "4:name")).toThrow(PARSE_ERROR);
  });

  it("raises on missing comma between subkeys", () => {
    expect(() => PARSER.parse("__subkeyspace@0__:h", "hset|1:a1:b")).toThrow(PARSE_ERROR);
  });

  it("raises on absent subkey list", () => {
    expect(() => PARSER.parse("__subkeyspace@0__:h", "hset|")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__subkeyevent@0__:hdel", "6:myhash|")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__subkeyspaceevent@0__:hset|key", "")).toThrow(PARSE_ERROR);
  });

  it("raises on missing newline in subkeyspaceitem", () => {
    expect(() => PARSER.parse("__subkeyspaceitem@0__:myhash", "hset")).toThrow(PARSE_ERROR);
  });

  it("raises on empty event names", () => {
    expect(() => PARSER.parse("__keyspace@0__:key", "")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__keyevent@0__:", "key")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__subkeyspace@0__:key", "|4:name")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__subkeyevent@0__:", "3:key|4:name")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__subkeyspaceitem@0__:key\nsub", "")).toThrow(PARSE_ERROR);
    expect(() => PARSER.parse("__subkeyspaceevent@0__:|key", "4:name")).toThrow(PARSE_ERROR);
    expect(PARSER.parse("__keyevent@0__:set", "")!.key).toBe("");
  });

  it("parse error carries channel and payload", () => {
    let error: PARSE_ERROR | undefined;
    expect(() => {
      try {
        PARSER.parse("__subkeyspace@0__:h", "hset|9:short");
      } catch (e) {
        error = e as PARSE_ERROR;
        throw e;
      }
    }).toThrow(PARSE_ERROR);

    expect(error!.channel).toBe("__subkeyspace@0__:h");
    expect(error!.payload).toBe("hset|9:short");
  });

  it("round trips builder output", () => {
    const key = "user:42";
    expect(PARSER.parse(CHANNELS.keyspace(key, { db: 3 }), "set")!.key).toBe(key);
    expect(PARSER.parse(CHANNELS.keyevent("expired"), key)!.event).toBe("expired");
    expect(PARSER.parse(CHANNELS.subkeyspace(key), "hset|1:f")!.key).toBe(key);

    let notification = PARSER.parse(CHANNELS.subkeyspaceitem(key, "field"), "hset")!;
    expect(notification.key).toBe(key);
    expect(notification.subkey()).toBe("field");

    notification = PARSER.parse(CHANNELS.subkeyspaceevent("hset", key), "1:f")!;
    expect(notification.event).toBe("hset");
    expect(notification.key).toBe(key);
  });

  it("does not mutate input strings", () => {
    const channel = "__keyspace@0__:mykey";
    const payload = "set";
    PARSER.parse(channel, payload);

    expect(channel).toBe("__keyspace@0__:mykey");
    expect(payload).toBe("set");
  });
});
