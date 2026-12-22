import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { isOpAddsetSucceeds, memcachedPersistent, singleServerClient } from "../helper.js";

const ROUTING_OPTS = Object.freeze({ pToken: "pod1", lToken: "zone2" });
const BAD = { pToken: "bad\r\n" };

describe("routing tokens (p_token / l_token) passthrough", () => {
  describe("get / gat / get_cas / get_with_metadata", () => {
    it("returns a scalar value (not a tuple) when routing tokens are passed", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("rtk", "val");

        const result = await dc.get("rtk", ROUTING_OPTS);

        expect(result).not.toBeInstanceOf(Array);
        expect(result).toBe("val");

        expect(await dc.get("rtk", { pToken: "pod1" })).toBe("val");
        expect(await dc.get("rtk", { lToken: "zone2" })).toBe("val");
      });
    });
  });

  describe("wire-format hardening", () => {
    it("rejects a p_token containing CRLF with ArgumentError", async () => {
      await memcachedPersistent({}, async (dc) => {
        await expect(
          dc.set("safe_key", "val", null, { pToken: "route=us\r\ninjected" }),
        ).rejects.toThrow(ArgumentError);
      });
    });

    it("rejects an l_token containing a null byte with ArgumentError", async () => {
      await memcachedPersistent({}, async (dc) => {
        await expect(dc.get("safe_key", { lToken: "hint\0null" })).rejects.toThrow(ArgumentError);
      });
    });

    it("rejects tokens containing whitespace with ArgumentError, leaving the item untouched", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.set("safe_key", "val", 0);

        await expect(dc.get("safe_key", { pToken: "route T1" })).rejects.toThrow(ArgumentError);
        await expect(dc.delete("safe_key", { lToken: "route\tI" })).rejects.toThrow(ArgumentError);
        await new Promise((resolve) => setTimeout(resolve, 1200));

        expect(await dc.get("safe_key")).toBe("val");
      });
    });

    it("rejects non-String tokens with ArgumentError", async () => {
      await memcachedPersistent({}, async (dc) => {
        await expect(dc.set("safe_key", "val", null, { pToken: 12_345 })).rejects.toThrow(
          ArgumentError,
        );
      });
    });

    it("treats empty-string tokens as no-ops", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("rtk", "val");

        expect(await dc.get("rtk", { pToken: "", lToken: "" })).toBe("val");
        expect(isOpAddsetSucceeds(await dc.set("rtk2", "v", null, { pToken: "" }))).toBeTruthy();
      });
    });

    it("does not treat an empty non-String token as a no-op, and does not close the connection", async () => {
      const dc = singleServerClient();
      await dc.flush();
      await dc.set("rtk", "val");
      const connMgr = dc["ring"]().servers[0]["_connectionManager"];

      await expect(dc.get("rtk", { pToken: [] })).rejects.toThrow(ArgumentError);
      expect(connMgr.isConnected()).toBeTruthy();

      await expect(dc.get("rtk", { lToken: {} })).rejects.toThrow(ArgumentError);
      expect(connMgr.isConnected()).toBeTruthy();
    });

    it("rejects bad tokens before touching the connection, on every affected method", async () => {
      const dc = singleServerClient();
      await dc.flush();
      await dc.set("rtk", "val");
      const connMgr = dc["ring"]().servers[0]["_connectionManager"];

      const checks = {
        get: () => dc.get("rtk", BAD),
        gat: () => dc.gat("rtk", 60, BAD),
        getCas: () => dc.getCas("rtk", BAD),
        set: () => dc.set("rtk", "v", null, BAD),
        setCas: () => dc.setCas("rtk", "v", 1, null, BAD),
        add: () => dc.add("other", "v", null, BAD),
        replace: () => dc.replace("rtk", "v", null, BAD),
        replaceCas: () => dc.replaceCas("rtk", "v", 1, null, BAD),
        append: () => dc.append("rtk", "v", BAD),
        prepend: () => dc.prepend("rtk", "v", BAD),
        incr: () => dc.incr("rtk", 1, null, null, BAD),
        decr: () => dc.decr("rtk", 1, null, null, BAD),
        cas: () => dc.cas("rtk", null, BAD, (v) => v),
        getMulti: () => dc.getMulti("rtk", { reqOptions: BAD }),
        delete: () => dc.delete("rtk", BAD),
      };

      for (const [name, blk] of Object.entries(checks)) {
        await expect(blk(), `expected ${name} to raise`).rejects.toThrow(ArgumentError);
        expect(connMgr.isConnected(), `${name} closed the connection`).toBeTruthy();
      }

      expect(await dc.get("rtk")).toBe("val");
    });
  });
});
