import { describe, expect, it } from "vitest";
import type { Client } from "../../lib/client.js";
import { DalliError, NetworkError, RetryableNetworkError } from "../../lib/dalli.js";
import { setAll, singleServerClient, stubRequest, twoServerClient } from "../helper.js";

describe("Pipelined Delete", () => {
  describe("using the meta protocol", () => {
    describe("single-server delete_multi fast path", () => {
      it("deletes multiple keys", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await setAll(dc, { d1: "v1", d2: "v2", d3: "v3" });
        expect(await dc.get("d1")).toBe("v1");
        await dc.deleteMulti(["d1", "d2", "d3"]);
        expect(await dc.get("d1")).toBeNull();
        expect(await dc.get("d2")).toBeNull();
        expect(await dc.get("d3")).toBeNull();
      });

      it("handles empty array", async () => {
        const dc = singleServerClient();
        await dc.deleteMulti([]);
      });

      it("handles non-existent keys", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.deleteMulti(["nonexistent1", "nonexistent2"]);
      });

      it("only deletes specified keys", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await setAll(dc, { keep: "keep_val", remove: "remove_val" });
        await dc.deleteMulti(["remove"]);
        expect(await dc.get("keep")).toBe("keep_val");
        expect(await dc.get("remove")).toBeNull();
      });

      it("handles Unicode and space keys", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await setAll(dc, { "contains space": "space_val", "ƒ©åÍÎ": "unicode_val" });
        await dc.deleteMulti(["contains space", "ƒ©åÍÎ"]);
        expect(await dc.get("contains space")).toBeNull();
        expect(await dc.get("ƒ©åÍÎ")).toBeNull();
      });

      it("handles large batch", async () => {
        const dc = singleServerClient();
        await dc.flush();
        const keys = Array.from({ length: 100 }, (_, i) => `del_bulk_${i}`);
        for (const key of keys) await dc.set(key, key.replace("del_bulk", "val"));
        await dc.deleteMulti(keys);
        expect(await dc.get("del_bulk_0")).toBeNull();
        expect(await dc.get("del_bulk_99")).toBeNull();
      });

      it("returns the number of keys that were deleted", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await setAll(dc, { del_key1: "value1", del_key2: "value2" });
        expect(await dc.deleteMulti(["del_key1", "del_key2"])).toBe(2);
      });

      it("does not count keys that were not found", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("del_key1", "value1");
        expect(await dc.deleteMulti(["del_key1", "missing_key"])).toBe(1);
      });

      it("retries on a transient (retryable) network error and returns the real count", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await setAll(dc, { del_key1: "value1", del_key2: "value2" });
        let attempts = 0;
        await stubRequest(
          dc["ring"]().servers[0],
          async (originalRequest, opkey, ...args) => {
            if (opkey === "deleteMultiReq") {
              attempts += 1;
              if (attempts === 1) throw new RetryableNetworkError("transient blip");
            }
            return await originalRequest(opkey, ...args);
          },
          async () => expect(await dc.deleteMulti(["del_key1", "del_key2"])).toBe(2),
        );
        expect(attempts).toBe(2);
      });

      it("raises Dalli::NetworkError on a terminal (non-retryable) network error", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("del_key1", "value1");
        await stubRequest(
          dc["ring"]().servers[0],
          async (_, opkey, ...args) => {
            if (opkey === "deleteMultiReq") throw new NetworkError("localhost is down");
            throw new Error(`unexpected request: ${opkey}, ${JSON.stringify(args)}`);
          },
          () => expect(dc.deleteMulti(["del_key1"])).rejects.toThrow(NetworkError),
        );
      });
    });

    describe("multi-server delete_multi pipelined path", () => {
      async function setMultiDel(dc: Client): Promise<string[]> {
        const keys = Array.from({ length: 6 }, (_, i) => `multi_del_${i}`);
        for (const k of keys) await dc.set(k, "value");
        return keys;
      }

      it("aggregates the number of keys deleted per server", async () => {
        const dc = twoServerClient();
        const ring = dc["ring"]();
        expect(ring.servers.length).toBe(2);
        await dc.flush();
        const keys = await setMultiDel(dc);
        const servers = await Promise.all(keys.map((k) => ring.serverForKey(k)));
        expect(new Set(servers).size).toBe(2);
        expect(await dc.deleteMulti(keys)).toBe(6);
      });

      it("does not count keys that were not found", async () => {
        const dc = twoServerClient();
        const ring = dc["ring"]();
        expect(ring.servers.length).toBe(2);
        await dc.flush();
        const keys = await setMultiDel(dc);
        const servers = await Promise.all(keys.map((k) => ring.serverForKey(k)));
        expect(new Set(servers).size).toBe(2);
        expect(await dc.deleteMulti([...keys, "missing_key"])).toBe(6);
      });

      it("does not count keys that fail to enqueue", async () => {
        const dc = twoServerClient();
        const ring = dc["ring"]();
        await dc.flush();
        await setAll(dc, { successful_key: "value1", failing_key: "value2" });
        const failingKeyServer = await ring.serverForKey("failing_key");
        await stubRequest(
          failingKeyServer,
          async (originalRequest, opkey, ...args) => {
            if (opkey === "pipelinedDelete" && args[0] === "failing_key") {
              throw new DalliError("error writing request");
            }
            return await originalRequest(opkey, ...args);
          },
          async () => expect(await dc.deleteMulti(["successful_key", "failing_key"])).toBe(1),
        );
        expect(await dc.get("failing_key")).toBe("value2");
      });
    });
  });
});
