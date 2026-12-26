import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import type { Client } from "../../lib/client.js";
import { UnmarshalError } from "../../lib/dalli.js";
import {
  bytes,
  memcachedPersistent,
  singleServerClient,
  socks,
  twoServerClient,
} from "../helper.js";
import { storeUndeserializable } from "../utils/memcached-mock.js";

describe("get_multi_with_metadata", () => {
  describe("using the meta protocol", () => {
    it("returns value, cas and stale for each key found", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("a", "val_a");
        await dc.set("b", "val_b");

        const result = (await dc.getMultiWithMetadata(["a", "b"]))!;
        const a = result.get("a")!;

        expect([...result.keys()].sort()).toEqual(["a", "b"]);
        expect(a.value).toBe("val_a");
        expect((a.cas as number) > 0).toBeTruthy();
        expect(a.stale).toBeFalsy();
        expect(Object.hasOwn(a, "miss")).toBeTruthy();
        expect(a.miss).toBeFalsy();
      });
    });

    it("omits keys that were not found", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("present", "v");

        const result = (await dc.getMultiWithMetadata(["present", "absent", "other_absent"]))!;

        expect([...result.keys()]).toEqual(["present"]);
        expect(result.has("absent")).toBeFalsy();
      });
    });

    it("returns an empty hash when nothing is found", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();

        expect(await dc.getMultiWithMetadata(["none", "nothing"])).toBeEmpty();
      });
    });

    it("returns an empty hash for no keys", async () => {
      await memcachedPersistent({}, async (dc) => {
        expect(await dc.getMultiWithMetadata([])).toBeEmpty();
      });
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
    it.skip("reports a tombstoned item as stale rather than missing", () => {});

    it("yields key and metadata when given a block, returning nil", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("a", "val_a");
        await dc.set("b", "val_b");

        const collected: Record<string, unknown> = {};
        const result = await dc.getMultiWithMetadata(["a", "b", "absent"], (k, meta) => {
          collected[k] = meta.value;
        });

        expect(collected).toEqual({ a: "val_a", b: "val_b" });
        expect(result).toBeNull();
      });
    });

    it("strips the namespace from returned keys", async () => {
      const dc = singleServerClient({ namespace: "ns" });
      await dc.flush();
      await dc.set("a", "val_a");

      const result = (await dc.getMultiWithMetadata(["a", "absent"]))!;

      expect([...result.keys()]).toEqual(["a"]);
      expect(result.get("a")!.value).toBe("val_a");
    });

    it("returns values unmarshalled in raw mode", async () => {
      const dc = singleServerClient({ raw: true });
      await dc.flush();
      await dc.set("rk", "raw_value");

      const result = (await dc.getMultiWithMetadata(["rk", "absent"]))!;

      expect(bytes(result.get("rk")!.value)).toBe("raw_value");
      expect((result.get("rk")!.cas as number) > 0).toBeTruthy();
    });

    it("handles keys requiring base64 encoding", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("contains space", "space_val");
        await dc.set("ƒ©åÍÎ", "unicode_val");

        const result = (await dc.getMultiWithMetadata(["contains space", "ƒ©åÍÎ", "missing"]))!;

        expect(result.get("contains space")!.value).toBe("space_val");
        expect(result.get("ƒ©åÍÎ")!.value).toBe("unicode_val");
        expect(result.has("missing")).toBeFalsy();
      });
    });

    describe("when a value cannot be deserialized", () => {
      const goodKeys = Array.from({ length: 20 }, (_, i) => `good${i}`);
      const expected = new Map(goodKeys.map((k) => [k, `val-${k}`]));
      const keys = [...goodKeys.slice(0, 7), "bad", ...goodKeys.slice(7)];

      async function badValueClient(serverCount: number): Promise<Client> {
        const dc = serverCount === 1 ? singleServerClient() : twoServerClient();
        await dc.flush();
        for (const [k, v] of expected) await dc.set(k, v);
        for (const { port } of dc["ring"]().servers) await storeUndeserializable(port!, "bad");
        return dc;
      }

      async function assertInStep(client: Client, socksBefore: unknown[]) {
        expect(socks(client).every((sock: unknown, i: number) => sock === socksBefore[i])).toBe(
          true,
        );
        const metadata = (await client.getMultiWithMetadata(goodKeys))!;
        expect(new Map([...metadata].map(([k, meta]) => [k, meta.value]))).toEqual(expected);
        expect(await client.getMulti(goodKeys)).toEqual(expected);
        expect(await client.get("good3")).toBe("val-good3");
      }

      for (const serverCount of [1, 2]) {
        it(`raises with ${serverCount} server(s)`, async () => {
          const dc = await badValueClient(serverCount);
          const before = socks(dc);

          await expect(dc.getMultiWithMetadata(keys)).rejects.toThrow(UnmarshalError);
          await assertInStep(dc, before);
        });

        it(`raises with a block with ${serverCount} server(s)`, async () => {
          const dc = await badValueClient(serverCount);
          const before = socks(dc);

          await expect(dc.getMultiWithMetadata(keys, () => null)).rejects.toThrow(UnmarshalError);
          await assertInStep(dc, before);
        });
      }
    });

    it("round-trips non-string values", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("num", 123);
        await dc.set("arr", ["a", "b", "c"]);

        const result = (await dc.getMultiWithMetadata(["num", "arr"]))!;

        expect(result.get("num")!.value).toBe(123);
        expect(result.get("arr")!.value).toEqual(["a", "b", "c"]);
      });
    });
  });
});
