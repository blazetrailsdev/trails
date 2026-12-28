import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { ActiveSupport } from "../../lib/namespaces.js";
import { SerializerWithFallback as CacheSerializerWithFallback } from "../../lib/cache/serializer-with-fallback.js";
import { SerializerWithFallback } from "../../lib/messages/serializer-with-fallback.js";

describe("MessagesSerializerWithFallbackTrailsTest", () => {
  let messagePack: typeof ActiveSupport.MessagePack;

  beforeEach(async () => {
    await ActiveSupport.loadPath["active_support/message_pack"]();
    messagePack = ActiveSupport.MessagePack;
  });

  afterEach(() => {
    ActiveSupport.MessagePack = messagePack;
  });

  it("the load path seats ActiveSupport::MessagePack", () => {
    expect(messagePack).toBeDefined();
    expect(SerializerWithFallback.get("message_pack").format()).toBe("message_pack");
  });

  it("[] raises LoadError for a message_pack format while ActiveSupport::MessagePack is not loaded", () => {
    ActiveSupport.MessagePack = undefined;

    for (const format of ["message_pack", "message_pack_allow_marshal"]) {
      expect(() => SerializerWithFallback.get(format)).toThrow(LoadError);
    }
    expect(() => CacheSerializerWithFallback.get("message_pack")).toThrow(
      "cannot load such file -- active_support/message_pack",
    );
    expect(SerializerWithFallback.get("json").format()).toBe("json");
  });

  it("a MessagePack dump is not detected while ActiveSupport::MessagePack is not loaded", () => {
    const dumped = SerializerWithFallback.get("message_pack").dump({ a: 1 });
    const cacheDumped = CacheSerializerWithFallback.get("message_pack").dump("value");
    ActiveSupport.MessagePack = undefined;

    expect(SerializerWithFallback.SERIALIZERS.get("message_pack")!.dumped(dumped)).toBe(false);
    expect(CacheSerializerWithFallback.SERIALIZERS.get("message_pack")!.dumped(cacheDumped)).toBe(
      false,
    );
  });

  const formats = ["message_pack", "marshal", "json"] as const;
  const claims = (dumped: string | Uint8Array): string[] =>
    formats.filter((format) => SerializerWithFallback.SERIALIZERS.get(format)!.dumped(dumped));

  it("bytes at or above 0x80 survive dump and _load in each arm", () => {
    const everyByte = Uint8Array.from({ length: 256 }, (_, i) => i);
    const text = String.fromCodePoint(
      ...Array.from({ length: 128 }, (_, i) => 0x80 + i),
      0x20ac,
      0x1f600,
    );
    for (const format of ["message_pack", "marshal"] as const) {
      const serializer = SerializerWithFallback.get(format);
      const dumped = serializer.dump(everyByte) as Uint8Array;
      expect(dumped).toBeInstanceOf(Uint8Array);
      expect(serializer._load(dumped)).toEqual(everyByte);
      expect(serializer.load(dumped)).toEqual(everyByte);
    }
    for (const format of formats) {
      const serializer = SerializerWithFallback.get(format);
      const dumped = serializer.dump({ text });
      expect(serializer._load(dumped)).toEqual({ text });
      expect(serializer.load(dumped)).toEqual({ text });
    }
  });

  it("no payload is claimed by more than one dumped predicate", () => {
    const shared: string[] = [];
    for (let head = 0; head < 0x10000; head++) {
      const claimed = claims(Uint8Array.of(head >> 8, head & 0xff, 0x30));
      if (claimed.length > 1) shared.push(`${head.toString(16)}: ${claimed.join(", ")}`);
    }
    expect(shared).toEqual([]);
    for (const value of [null, true, 1, -1, 1.5, "a", "\x04\x08", [1], { a: 1 }]) {
      for (const format of formats) {
        expect(claims(SerializerWithFallback.get(format).dump(value))).toEqual([format]);
      }
    }
  });

  it("detectFormat asks for message_pack, then marshal, then json", () => {
    const asked: string[] = [];
    const originals = formats.map((format) => {
      const serializer = SerializerWithFallback.SERIALIZERS.get(format)!;
      const { dumped } = serializer;
      serializer.dumped = (payload) => {
        asked.push(format);
        return dumped.call(serializer, payload);
      };
      return () => (serializer.dumped = dumped);
    });
    try {
      expect(SerializerWithFallback.detectFormat("neither")).toBeUndefined();
    } finally {
      for (const restore of originals) restore();
    }
    expect(asked).toEqual(["message_pack", "marshal", "json"]);
  });
});
