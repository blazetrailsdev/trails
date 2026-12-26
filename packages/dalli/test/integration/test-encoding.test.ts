import { describe, expect, it } from "vitest";
import {
  MULTI_GETS,
  assertCallerKeys,
  bytes,
  memcachedPersistent,
  withOneAndTwoServers,
} from "../helper.js";

describe("Encoding", () => {
  describe("using the meta protocol", () => {
    it("supports Unicode values", async () => {
      await memcachedPersistent({}, async (dc) => {
        const key = "foo";
        const utf8 = "ƒ©åÍÎ";

        expect(await dc.set(key, utf8)).toBeTruthy();
        expect(await dc.get(key)).toBe(utf8);
      });
    });

    it("supports Unicode keys", async () => {
      await memcachedPersistent({}, async (dc) => {
        const utf8 = "ƒ©åÍÎ";
        const utfKey = utf8;

        await dc.set(utfKey, utf8);

        expect(await dc.get(utfKey)).toBe(utf8);
      });
    });

    it("supports keys with an embedded NUL byte, distinct from a similar key without one", async () => {
      await memcachedPersistent({}, async (dc) => {
        const nulKey = "foo\x00bar";
        const plainKey = "foobar";

        await dc.set(nulKey, "nul_value");
        await dc.set(plainKey, "plain_value");

        expect(await dc.get(nulKey)).toBe("nul_value");
        expect(await dc.get(plainKey)).toBe("plain_value");
      });
    });

    it("supports keys with a non-NUL control byte (e.g. ESC), distinct from a similar key without one", async () => {
      await memcachedPersistent({}, async (dc) => {
        const escKey = "foo\x1Bbar";
        const plainKey = "foobar";

        await dc.set(escKey, "esc_value");
        await dc.set(plainKey, "plain_value");

        expect(await dc.get(escKey)).toBe("esc_value");
        expect(await dc.get(plainKey)).toBe("plain_value");
      });
    });

    for (const [name, multiGet] of Object.entries(MULTI_GETS)) {
      it(`${name} returns binary and Unicode keys with the caller's encoding`, async () => {
        await withOneAndTwoServers({}, async (dc) => {
          const expected = { "\xff": 1, "caf\xe8": 2, café: 3, ["é".repeat(130)]: 4, ascii: 5 };
          for (const [k, v] of Object.entries(expected)) await dc.set(k, v);

          assertCallerKeys(expected, await multiGet(dc, Object.keys(expected)));
        });
      });
    }

    it("stores raw UTF-16 values as their bytes", async () => {
      await memcachedPersistent({}, async (dc) => {
        const utf16 = new Uint8Array(Buffer.from("hé", "utf16le"));

        expect(await dc.set("utf16", utf16, 0, { raw: true })).toBeTruthy();
        expect(await dc.get("utf16", { raw: true })).toEqual(utf16);

        await dc.quiet(() => dc.set("quiet_utf16", utf16, 0, { raw: true }));

        expect(await dc.get("quiet_utf16", { raw: true })).toEqual(utf16);
      });
    });

    it("keeps earlier quiet writes when a later value is UTF-16", async () => {
      await memcachedPersistent({}, async (dc) => {
        const utf16 = new Uint8Array(Buffer.from("x", "utf16le"));
        await dc.quiet(async () => {
          await dc.set("before", "1", 0, { raw: true });
          await dc.set("utf16", utf16, 0, { raw: true });
          await dc.set("after", "3", 0, { raw: true });
        });

        expect(bytes(await dc.get("before", { raw: true }))).toBe("1");
        expect(await dc.get("utf16", { raw: true })).toEqual(utf16);
        expect(bytes(await dc.get("after", { raw: true }))).toBe("3");
      });
    });

    it("appends and prepends UTF-16 values as their bytes", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.set("k", "x", 0, { raw: true });

        expect(await dc.append("k", new Uint8Array(Buffer.from("a", "utf16le")))).toBeTruthy();
        expect(await dc.prepend("k", new Uint8Array([0x70, 0, 0, 0]))).toBeTruthy();
        expect(await dc.get("k", { raw: true })).toEqual(
          new Uint8Array(Buffer.from("p\0\0\0xa\0", "latin1")),
        );
      });
    });

    it("writes binary values with a non-ASCII routing token", async () => {
      await withOneAndTwoServers({}, async (dc) => {
        const raw = { raw: true, pToken: "é" };
        const binary = new Uint8Array([0xff]);

        expect(await dc.set("raw", binary, 0, raw)).toBeTruthy();
        expect(await dc.set("marshal", { a: binary }, 0, { pToken: "é" })).toBeTruthy();
        expect(await dc.append("raw", new Uint8Array([0xfe]), { pToken: "é" })).toBeTruthy();
        await dc.setMulti({ m1: binary, m2: "café" }, 0, raw);

        expect(await dc.get("raw", { raw: true })).toEqual(new Uint8Array([0xff, 0xfe]));
        expect(await dc.get("marshal")).toEqual({ a: binary });
        expect(await dc.get("m1", { raw: true })).toEqual(binary);
        expect(await dc.get("m2", { raw: true })).toEqual(new TextEncoder().encode("café"));
      });
    });

    it("set_multi stores UTF-8, binary and UTF-16 values together", async () => {
      await withOneAndTwoServers({}, async (dc) => {
        const values = {
          utf8: "café",
          binary: new Uint8Array([0xff, 0xfe]),
          utf16: new Uint8Array(Buffer.from("hé", "utf16le")),
        };
        await dc.setMulti(values, 0, { raw: true });
        for (const [k, v] of Object.entries(values)) {
          const stored = typeof v === "string" ? new TextEncoder().encode(v) : v;
          expect(await dc.get(k, { raw: true }), k).toEqual(stored);
        }
      });
    });
  });
});
