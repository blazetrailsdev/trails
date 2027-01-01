import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import type { Client } from "../../lib/client.js";
import { memcachedPersistent, singleServerClient } from "../helper.js";

describe("tombstone deletes", () => {
  describe("using the meta protocol", () => {
    async function metadata(dalliClient: Client, key: string) {
      const { value, miss, stale } = await dalliClient.getWithMetadata(key);
      return { value, miss, stale };
    }

    async function survivorClient() {
      const dc = singleServerClient();
      await dc.flush();
      await dc.set("survivor", "value");
      return { dc, connMgr: dc["ring"]().servers[0]["_connectionManager"] };
    }

    it("removes the item entirely without invalidate", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("plain", "value");

        expect(await dc.delete("plain")).toBeTruthy();
        expect(await metadata(dc, "plain")).toEqual({ value: null, miss: true, stale: false });
      });
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
    it.skip("leaves a readable stale item when invalidating", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
    it.skip("drops the payload but keeps the marker with invalidate and drop_value", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `drop_value` is the meta `x` flag.
    it.skip("does not mark the item stale for drop_value alone", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
    it.skip("expires the tombstone after tombstone_ttl", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
    it.skip("reports the tombstone TTL through return_ttl_remaining", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
    it.skip("honors CAS alongside invalidate", () => {});

    describe("delete_multi", () => {
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
      it.skip("tombstones every key in the batch via the pipelined path", () => {});

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
      it.skip("tombstones every key in the batch via the single-server path", () => {});

      it("still removes keys outright without invalidate", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("a", "va");
          await dc.set("b", "vb");

          expect(await dc.deleteMulti(["a", "b"])).toBe(2);
          expect(await metadata(dc, "a")).toEqual({ value: null, miss: true, stale: false });
        });
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
      it.skip("drops the payload in bulk with drop_value", () => {});

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
      it.skip("counts tombstoned keys the same as deleted ones", () => {});

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
      it.skip("excludes keys that did not exist from the count", () => {});

      it("raises for tombstone_ttl without invalidate", async () => {
        await memcachedPersistent({}, async (dc) => {
          // @ts-expect-error raises ArgumentError
          const deleted = dc.deleteMulti(["a", "b"], { tombstoneTtl: 30 });

          await expect(deleted).rejects.toThrow(ArgumentError);
          expect(await deleted.catch((e) => e.message)).toBe(
            "tombstone_ttl requires invalidate: true",
          );
        });
      });

      it("rejects bad options before touching the connection", async () => {
        const { dc, connMgr } = await survivorClient();

        // @ts-expect-error raises ArgumentError
        await expect(dc.deleteMulti(["survivor"], { tombstoneTtl: 30 })).rejects.toThrow(
          ArgumentError,
        );

        expect(connMgr.isConnected()).toBeTruthy();
        expect(await dc.get("survivor")).toBe("value");
      });

      it("returns 0 for an empty key list", async () => {
        await memcachedPersistent({}, async (dc) => {
          expect(await dc.deleteMulti([], { invalidate: true })).toBe(0);
        });
      });
    });

    describe("tombstone_ttl without invalidate", () => {
      it("raises ArgumentError", async () => {
        await memcachedPersistent({}, async (dc) => {
          // @ts-expect-error raises ArgumentError
          const deleted = dc.delete("anything", { tombstoneTtl: 30 });

          await expect(deleted).rejects.toThrow(ArgumentError);
          expect(await deleted.catch((e) => e.message)).toBe(
            "tombstone_ttl requires invalidate: true",
          );
        });
      });

      it("does not close the connection", async () => {
        const { dc, connMgr } = await survivorClient();

        expect(connMgr.isConnected()).toBeTruthy();

        // @ts-expect-error raises ArgumentError
        await expect(dc.delete("survivor", { tombstoneTtl: 30 })).rejects.toThrow(ArgumentError);

        expect(connMgr.isConnected()).toBeTruthy();
        expect(await dc.get("survivor")).toBe("value");
      });
    });

    describe("non-integer tombstone_ttl", () => {
      it("raises ArgumentError without closing the connection", async () => {
        const { dc, connMgr } = await survivorClient();

        const deleted = dc.delete("survivor", { invalidate: true, tombstoneTtl: "not-a-number" });

        await expect(deleted).rejects.toThrow(ArgumentError);
        expect(await deleted.catch((e) => e.message)).toBe(
          'tombstone_ttl must be an Integer, got "not-a-number"',
        );
        expect(connMgr.isConnected()).toBeTruthy();
        expect(await dc.get("survivor")).toBe("value");
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — it reads a tombstone's TTL back, and a tombstone is the meta `I` flag.
      it.skip("parses a String in base 10, and raises ArgumentError for NaN, like the other TTLs", () => {});

      it("raises ArgumentError for a tombstone_ttl memcached cannot hold without closing the connection", async () => {
        const { dc, connMgr } = await survivorClient();

        await expect(
          dc.delete("survivor", { invalidate: true, tombstoneTtl: 2 ** 40 }),
        ).rejects.toThrow(ArgumentError);
        await expect(
          dc.deleteMulti(["survivor"], { invalidate: true, tombstoneTtl: 2 ** 31 }),
        ).rejects.toThrow(ArgumentError);

        expect(connMgr.isConnected()).toBeTruthy();
        expect(await dc.get("survivor")).toBe("value");
      });
    });
  });
});
