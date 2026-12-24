import { describe, expect, it, vi } from "vitest";
import { DalliError, NetworkError, RetryableNetworkError } from "../../lib/dalli.js";
import { singleServerClient, twoServerClient } from "../helper.js";

describe("Pipelined Delete", () => {
  describe("using the meta protocol", () => {
    describe("single-server delete_multi fast path", () => {
      it("deletes multiple keys", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("d1", "v1");
        await dc.set("d2", "v2");
        await dc.set("d3", "v3");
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
        await dc.set("keep", "keep_val");
        await dc.set("remove", "remove_val");
        await dc.deleteMulti(["remove"]);
        expect(await dc.get("keep")).toBe("keep_val");
        expect(await dc.get("remove")).toBeNull();
      });

      it("handles Unicode and space keys", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("contains space", "space_val");
        await dc.set("ƒ©åÍÎ", "unicode_val");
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
        await dc.set("del_key1", "value1");
        await dc.set("del_key2", "value2");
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
        await dc.set("del_key1", "value1");
        await dc.set("del_key2", "value2");
        const server = dc["ring"]().servers[0];
        const originalRequest = server.request.bind(server);
        let attempts = 0;
        vi.spyOn(server, "request").mockImplementation(async (opkey, ...args) => {
          if (opkey === "deleteMultiReq") {
            attempts += 1;
            if (attempts === 1) throw new RetryableNetworkError("transient blip");
          }
          return await originalRequest(opkey, ...args);
        });
        expect(await dc.deleteMulti(["del_key1", "del_key2"])).toBe(2);
        expect(attempts).toBe(2);
      });

      it("raises Dalli::NetworkError on a terminal (non-retryable) network error", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("del_key1", "value1");
        const server = dc["ring"]().servers[0];
        vi.spyOn(server, "request").mockImplementation(async (opkey, ...args) => {
          if (opkey === "deleteMultiReq") throw new NetworkError("localhost is down");
          throw new Error(`unexpected request: ${opkey}, ${JSON.stringify(args)}`);
        });
        await expect(dc.deleteMulti(["del_key1"])).rejects.toThrow(NetworkError);
      });
    });

    describe("multi-server delete_multi pipelined path", () => {
      const keys = Array.from({ length: 6 }, (_, i) => `multi_del_${i}`);

      it("aggregates the number of keys deleted per server", async () => {
        const dc = twoServerClient();
        const ring = dc["ring"]();
        expect(ring.servers.length).toBe(2);
        await dc.flush();
        for (const k of keys) await dc.set(k, "value");
        const servers = await Promise.all(keys.map((k) => ring.serverForKey(k)));
        expect(new Set(servers).size).toBe(2);
        expect(await dc.deleteMulti(keys)).toBe(6);
      });

      it("does not count keys that were not found", async () => {
        const dc = twoServerClient();
        const ring = dc["ring"]();
        expect(ring.servers.length).toBe(2);
        await dc.flush();
        for (const k of keys) await dc.set(k, "value");
        const servers = await Promise.all(keys.map((k) => ring.serverForKey(k)));
        expect(new Set(servers).size).toBe(2);
        expect(await dc.deleteMulti([...keys, "missing_key"])).toBe(6);
      });

      it("does not count keys that fail to enqueue", async () => {
        const dc = twoServerClient();
        const ring = dc["ring"]();
        await dc.flush();
        await dc.set("successful_key", "value1");
        await dc.set("failing_key", "value2");
        const failingKeyServer = await ring.serverForKey("failing_key");
        const originalRequest = failingKeyServer.request.bind(failingKeyServer);
        vi.spyOn(failingKeyServer, "request").mockImplementation(async (opkey, ...args) => {
          if (opkey === "pipelinedDelete" && args[0] === "failing_key") {
            throw new DalliError("error writing request");
          }
          return await originalRequest(opkey, ...args);
        });
        expect(await dc.deleteMulti(["successful_key", "failing_key"])).toBe(1);
        expect(await dc.get("failing_key")).toBe("value2");
      });
    });
  });
});
