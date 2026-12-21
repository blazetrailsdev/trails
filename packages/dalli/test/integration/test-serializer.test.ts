import { describe, expect, it } from "vitest";
import { JSON } from "@blazetrails/ruby-compat/json";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { Client } from "../../lib/client.js";
import { MarshalError } from "../../lib/dalli.js";
import type { Ring } from "../../lib/ring.js";
import { MEMCACHE_SERVERS, bytes, memcachedPersistent } from "../helper.js";

function firstServer(dc: Client) {
  return (dc as unknown as { ring(): Ring }).ring().servers[0];
}

describe("Serializer configuration", () => {
  describe("using the meta protocol", () => {
    it("defaults to Marshal", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.set("1", 2);

        expect(firstServer(dc).serializer()?.dump(2)).toEqual(Marshal.dump(2, -1, true));
      });
    });

    it("skips the serializer for simple strings when string_fastpath is enabled", async () => {
      let dumpCalls = 0;
      const spy = {
        dump(v: unknown) {
          dumpCalls += 1;
          return Marshal.dump(v, -1, true);
        },
        load: (v: Uint8Array) => Marshal.load(v),
      };

      await memcachedPersistent(
        { stringFastpath: true, serializer: spy, silenceMarshalWarning: true },
        async (memcache) => {
          const string = "héllø";
          await memcache.set("utf-8", string);

          expect(await memcache.get("utf-8")).toBe(string);
          expect(typeof (await memcache.get("utf-8"))).toBe("string");

          const binary = new Uint8Array([0, 0xff]);
          await memcache.set("binary", binary);

          expect(await memcache.get("binary")).toEqual(binary);
          expect((await memcache.get("binary")) instanceof Uint8Array).toBe(true);

          expect(dumpCalls).toBe(0);

          await memcachedPersistent(
            { stringFastpath: false, serializer: spy, silenceMarshalWarning: true },
            async (plain) => {
              expect(await plain.get("utf-8")).toBe(string);
              expect(typeof (await plain.get("utf-8"))).toBe("string");
              expect(await plain.get("binary")).toEqual(binary);
              expect((await plain.get("binary")) instanceof Uint8Array).toBe(true);
            },
          );
        },
      );
    });

    it("respects per-request string_fastpath overriding the client-level option", async () => {
      let dumpCalls = 0;
      const spy = {
        dump(v: unknown) {
          dumpCalls += 1;
          return Marshal.dump(v, -1, true);
        },
        load: (v: Uint8Array) => Marshal.load(v),
      };

      await memcachedPersistent(
        { stringFastpath: true, serializer: spy, silenceMarshalWarning: true },
        async (memcache) => {
          await memcache.set("key", "value", null, { stringFastpath: false });

          expect(dumpCalls).toBe(1);
          expect(await memcache.get("key")).toBe("value");
        },
      );

      dumpCalls = 0;
      await memcachedPersistent(
        { stringFastpath: false, serializer: spy, silenceMarshalWarning: true },
        async (plain) => {
          await plain.set("key2", "value2", null, { stringFastpath: true });

          expect(dumpCalls).toBe(0);
          expect(await plain.get("key2")).toBe("value2");
        },
      );
    });

    it("round-trips fastpath strings when compression is enabled (per-request option)", async () => {
      await memcachedPersistent({ compress: true, compressionMinSize: 1024 }, async (memcache) => {
        const shortUtf8 = "héllø";
        await memcache.set("short_utf8", shortUtf8, 60, { stringFastpath: true });

        expect(await memcache.get("short_utf8")).toBe(shortUtf8);
        expect(typeof (await memcache.get("short_utf8"))).toBe("string");

        const longUtf8 = "héllo-вселенная-🌍 ".repeat(600);
        await memcache.set("long_utf8", longUtf8, 60, { stringFastpath: true });

        expect(await memcache.get("long_utf8")).toBe(longUtf8);
        expect(typeof (await memcache.get("long_utf8"))).toBe("string");

        const chunk = [0xff, ...new TextEncoder().encode("payload")];
        const longBinary = new Uint8Array(Array.from({ length: 2000 }, () => chunk).flat());
        await memcache.set("long_binary", longBinary, 60, { stringFastpath: true });

        expect(await memcache.get("long_binary")).toEqual(longBinary);
        expect((await memcache.get("long_binary")) instanceof Uint8Array).toBe(true);

        await memcachedPersistent({ compress: true, compressionMinSize: 1024 }, async (plain) => {
          expect(await plain.get("short_utf8")).toBe(shortUtf8);
          expect(typeof (await plain.get("short_utf8"))).toBe("string");
          expect(await plain.get("long_utf8")).toBe(longUtf8);
          expect(typeof (await plain.get("long_utf8"))).toBe("string");
          expect(await plain.get("long_binary")).toEqual(longBinary);
          expect((await plain.get("long_binary")) instanceof Uint8Array).toBe(true);
        });
      });
    });

    it("supports a custom serializer", async () => {
      await memcachedPersistent({ serializer: JSON }, async (memcache) => {
        await memcache.set("1", 2);

        expect(firstServer(memcache).serializer()).toBe(JSON);

        await memcachedPersistent({ serializer: JSON }, async (newdc) => {
          expect(await newdc.set("json_test", { foo: "bar" })).toBeTruthy();
          expect(await newdc.get("json_test")).toEqual({ foo: "bar" });
        });
      });
    });

    it("supports no serialization", async () => {
      const memcache = new Client(MEMCACHE_SERVERS, { raw: true });
      try {
        await expect(memcache.set("1", 2)).rejects.toThrow(MarshalError);
        const error = (await memcache.set("1", 2).catch((e: unknown) => e)) as Error;

        expect(error.message).toMatch("Integer");

        await memcache.set("1", "2");

        await memcachedPersistent({ raw: true }, async (newdc) => {
          expect(await newdc.set("json_test", "json_test_value")).toBeTruthy();

          const value = await newdc.get("json_test");

          expect(bytes(value)).toBe("json_test_value");
          expect(value instanceof Uint8Array).toBe(true);
        });
      } finally {
        await memcache.close();
      }
    });
  });
});
