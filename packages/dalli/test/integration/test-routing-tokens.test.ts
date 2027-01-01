import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { bytes, isOpAddsetSucceeds, memcachedPersistent, singleServerClient } from "../helper.js";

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

    it("returns nil on a miss with routing tokens", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();

        expect(await dc.get("absent", ROUTING_OPTS)).toBeNull();
      });
    });

    it("gat returns a scalar with routing tokens", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("rtk", "val");

        expect(await dc.gat("rtk", 60, ROUTING_OPTS)).toBe("val");
      });
    });

    it("get_cas returns the usual [value, cas] tuple with routing tokens", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("rtk", "val");

        const [value, cas] = await dc.getCas("rtk", ROUTING_OPTS);

        expect(value).toBe("val");
        expect(cas > 0).toBeTruthy();
      });
    });

    it("get_with_metadata accepts routing tokens alongside its own options", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("rtk", "val");

        const result = await dc.getWithMetadata("rtk", { returnHitStatus: true, ...ROUTING_OPTS });

        expect(result.value).toBe("val");
        expect(result.miss).toBeFalsy();
      });
    });
  });

  describe("set / add / replace / set_cas / replace_cas", () => {
    it("accepts routing tokens without changing return shape", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();

        const result = await dc.set("rtk", "val1", null, ROUTING_OPTS);

        expect(isOpAddsetSucceeds(result)).toBeTruthy();
        expect(result).not.toBeInstanceOf(Array);
        expect(await dc.get("rtk")).toBe("val1");

        expect(
          isOpAddsetSucceeds(await dc.replace("rtk", "val2", null, ROUTING_OPTS)),
        ).toBeTruthy();
        expect(await dc.get("rtk")).toBe("val2");

        expect(await dc.add("rtk", "val3", null, ROUTING_OPTS)).toBeFalsy();

        await dc.delete("rtk");

        expect(isOpAddsetSucceeds(await dc.add("rtk", "val4", null, ROUTING_OPTS))).toBeTruthy();
        expect(await dc.get("rtk")).toBe("val4");
      });
    });

    it("set_cas and replace_cas accept routing tokens", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        const cas = await dc.set("rtk", "val");

        const newCas = await dc.setCas("rtk", "val2", cas, null, ROUTING_OPTS);

        expect(newCas).toBeTruthy();
        expect(await dc.get("rtk")).toBe("val2");

        expect(await dc.replaceCas("rtk", "val3", newCas, null, ROUTING_OPTS)).toBeTruthy();
        expect(await dc.get("rtk")).toBe("val3");
      });
    });
  });

  describe("append / prepend", () => {
    it("accepts routing tokens without changing return shape (raw mode)", async () => {
      const raw = singleServerClient({ raw: true });
      await raw.flush();
      await raw.set("rtk", "middle");

      expect(await raw.append("rtk", "-end", ROUTING_OPTS)).toBeTruthy();
      expect(await raw.prepend("rtk", "start-", ROUTING_OPTS)).toBeTruthy();
      expect(bytes(await raw.get("rtk"))).toBe("start-middle-end");
    });
  });

  describe("incr / decr", () => {
    it("accepts routing tokens and adjusts the counter, return shape unchanged", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();

        const v = await dc.incr("counter", 1, 60, 5, ROUTING_OPTS);

        expect(v).toBeTypeOf("number");
        expect(v).toBe(5);
        expect(await dc.incr("counter", 1, 60, 5, ROUTING_OPTS)).toBe(6);
        expect(await dc.decr("counter", 2, 60, 5, ROUTING_OPTS)).toBe(4);
      });
    });
  });

  describe("cas / cas! / fetch_with_lock", () => {
    it("cas accepts routing tokens", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("rtk", "val");

        const newCas = await dc.cas("rtk", null, ROUTING_OPTS, (v) => `${v}!`);

        expect(newCas).toBeTruthy();
        expect(await dc.get("rtk")).toBe("val!");
      });
    });

    it("fetch_with_lock threads routing tokens into every request it issues", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();

        const options = { ttl: 100, lockTtl: 30, reqOptions: ROUTING_OPTS };
        const result = await dc.fetchWithLock("rtk", options, () => "regenerated");

        expect(result).toBe("regenerated");
        expect(await dc.get("rtk")).toBe("regenerated");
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
        // @ts-expect-error raises ArgumentError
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

      // @ts-expect-error raises ArgumentError
      await expect(dc.get("rtk", { pToken: [] })).rejects.toThrow(ArgumentError);
      expect(connMgr.isConnected()).toBeTruthy();

      // @ts-expect-error raises ArgumentError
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
        getWithMetadata: () => dc.getWithMetadata("rtk", BAD),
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
        fetchWithLock: () => dc.fetchWithLock("rtk", { reqOptions: BAD }, () => "x"),
      };

      for (const [name, blk] of Object.entries(checks)) {
        await expect(blk(), `expected ${name} to raise`).rejects.toThrow(ArgumentError);
        expect(connMgr.isConnected(), `${name} closed the connection`).toBeTruthy();
      }

      expect(await dc.get("rtk")).toBe("val");
    });
  });

  describe("wire verification", () => {
    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — the tokens are the meta `P` and `L` flags.
    it.skip("puts P and L tokens on the wire for get, set, and incr", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `lock_ttl` is the meta `N` flag, and the token the `P` flag.
    it.skip("lets lock_ttl win over a colliding :vivify_ttl in req_options", () => {});
  });
});
