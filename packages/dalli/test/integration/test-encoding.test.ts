import { describe, expect, it } from "vitest";
import {
  MULTI_GETS,
  assertCallerKeys,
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
      if (multiGet === null) {
        // BLOCKED: dalli-encoding-multi-get-cas-and-metadata-arms
        it.skip(`${name} returns binary and Unicode keys with the caller's encoding`, () => {});
        continue;
      }

      it(`${name} returns binary and Unicode keys with the caller's encoding`, async () => {
        await withOneAndTwoServers({}, async (dc) => {
          const expected = { "\xff": 1, "caf\xe8": 2, café: 3, ["é".repeat(130)]: 4, ascii: 5 };
          for (const [k, v] of Object.entries(expected)) await dc.set(k, v);

          assertCallerKeys(expected, await multiGet(dc, Object.keys(expected)));
        });
      });
    }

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
  });
});
