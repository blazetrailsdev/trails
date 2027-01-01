import { describe, expect, it, vi } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Client } from "../../lib/client.js";
import { singleServerClient, twoServerClient } from "../helper.js";

describe("TTL behavior", () => {
  describe("using the meta protocol", () => {
    it("raises error with invalid client level expires_in", () => {
      const badData = [{ bad: "expires in data" }, Map, [1, 2, 3]];
      for (const bad of badData) {
        // @ts-expect-error raises ArgumentError
        expect(() => new Client("foo", { expiresIn: bad })).toThrow(ArgumentError);
      }
    });

    it("supports a TTL on set", { timeout: 15_000 }, async () => {
      const dc = twoServerClient();
      const key = "foo";
      expect(await dc.set(key, "bar", 3)).toBeTruthy();
      expect(await dc.get(key)).toBe("bar");
      await vi.waitUntil(async () => (await dc.get(key)) === null, { timeout: 10_000 });
    });

    it("generates an ArgumentError for ttl that does not support to_i", async () => {
      await expect(twoServerClient().set("foo", "bar", [])).rejects.toThrow(ArgumentError);
    });

    it("raises error with a client level expires_in that is not a whole number", () => {
      expect(() => new Client("foo", { expiresIn: "abc" })).toThrow(ArgumentError);
      expect(new Client("foo", { expiresIn: "300" })["_options"].expiresIn).toBe(300);
    });

    describe("with a TTL memcached cannot use", () => {
      const badTtls = [2 ** 40, 2 ** 31, -(2 ** 31) - 1, "abc", "10x", Infinity];

      it("raises ArgumentError from every operation that takes a TTL and stores nothing", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("existing", "value");
        const connMgr = dc["ring"]().servers[0]["_connectionManager"];
        for (const bad of badTtls) {
          await expect(dc.set("new", "value", bad)).rejects.toThrow(ArgumentError);
          await expect(dc.add("new", "value", bad)).rejects.toThrow(ArgumentError);
          await expect(dc.replace("existing", "changed", bad)).rejects.toThrow(ArgumentError);
          await expect(dc.touch("existing", bad)).rejects.toThrow(ArgumentError);
          await expect(dc.gat("existing", bad)).rejects.toThrow(ArgumentError);
          await expect(dc.incr("counter", 1, bad, 0)).rejects.toThrow(ArgumentError);
          await expect(dc.setMulti({ new: "value" }, bad)).rejects.toThrow(ArgumentError);
        }
        expect(connMgr.isConnected()).toBeTruthy();
        expect(await dc.get("new")).toBeNull();
        expect(await dc.get("counter")).toBeNull();
        expect(await dc.get("existing")).toBe("value");
      });

      it("raises inside a quiet block instead of silently doing nothing", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.quiet(async () => {
          await dc.set("earlier", "kept");
          await expect(dc.set("new", "value", 2 ** 40)).rejects.toThrow(ArgumentError);
        });
        expect(await dc.get("earlier")).toBe("kept");
        expect(await dc.get("new")).toBeNull();
      });

      it("raises from fetch_with_lock before calling the block", async () => {
        const dc = twoServerClient();
        await dc.flush();
        let called = false;
        const fetched = dc.fetchWithLock("new", { ttl: 2 ** 40 }, () => (called = true));
        await expect(fetched).rejects.toThrow(ArgumentError);
        expect(called).toBeFalsy();
      });

      it("raises from fetch, cas and cas! before calling the block", async () => {
        const dc = twoServerClient();
        await dc.flush();
        await dc.set("existing", "value");
        let called = false;
        const block = () => (called = true);
        await expect(dc.fetch("new", 2 ** 40, null, block)).rejects.toThrow(ArgumentError);
        await expect(dc.fetch("existing", "abc", null, block)).rejects.toThrow(ArgumentError);
        await expect(dc.cas("existing", 2 ** 40, block)).rejects.toThrow(ArgumentError);
        await expect(dc.casBang("new", "abc", block)).rejects.toThrow(ArgumentError);
        expect(called).toBeFalsy();
        expect(await dc.get("new")).toBeNull();
        expect(await dc.get("existing")).toBe("value");
      });
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `ttl_remaining` is the meta `t` flag. The TTLs sent are covered in client.trails.test.ts.
    it.skip("accepts the largest relative and absolute TTLs, and a TTL given as a String of decimal digits", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `ttl_remaining` is the meta `t` flag. The Unix time sent is covered in client.trails.test.ts.
    it.skip("stores a TTL over 30 days as the Unix time it becomes", () => {});

    it("accepts a negative TTL, which expires the item", async () => {
      const dc = twoServerClient();
      await dc.flush();
      await dc.set("existing", "value");
      expect(await dc.set("expired", "value", -1)).toBeTruthy();
      expect(await dc.touch("existing", -1)).toBeTruthy();
      expect(await dc.set("oldest", "value", -(2 ** 31))).toBeTruthy();
      expect(await dc.get("expired")).toBeNull();
      expect(await dc.get("existing")).toBeNull();
      expect(await dc.get("oldest")).toBeNull();
    });
  });
});
