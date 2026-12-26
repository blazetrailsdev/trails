import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { memcachedPersistent, singleServerClient } from "../helper.js";

const BULK_ROUTING_OPTS = Object.freeze({ pToken: "pod1", lToken: "zone2" });
const BAD = { pToken: "bad\r\n" };

describe("routing tokens (p_token / l_token) passthrough -- bulk operations", () => {
  describe("get_multi", () => {
    it("accepts routing tokens on the pipelined path without changing the result", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("a", "va");
        await dc.set("b", "vb");

        const result = await dc.getMulti(["a", "b"], { reqOptions: BULK_ROUTING_OPTS });

        expect(Object.fromEntries(result!)).toEqual({ a: "va", b: "vb" });
      });
    });

    it("accepts routing tokens on the single-server fast path", async () => {
      const dc = singleServerClient();
      await dc.flush();
      await dc.set("a", "va");

      expect(await dc.getMulti(["a"], { reqOptions: BULK_ROUTING_OPTS })).toEqual(
        new Map([["a", "va"]]),
      );
    });

    it("accepts routing tokens in block form", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("a", "va");

        const collected: Record<string, unknown> = {};
        const options = { reqOptions: BULK_ROUTING_OPTS };
        const result = await dc.getMulti("a", options, (k: string, v: unknown) => {
          collected[k] = v;
        });

        expect(collected).toEqual({ a: "va" });
        expect(result).toBeNull();
      });
    });

    it("threads req_options into the :pipelined_get dispatch", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("a", "va");
        let seenArgs: unknown[] | null = null;

        for (const server of dc["ring"]().servers) {
          const original = server.request.bind(server);
          server.request = (opkey: string, ...args: unknown[]) => {
            if (opkey === "pipelinedGet") seenArgs = args;
            return original(opkey, ...args);
          };
        }

        await dc.getMulti(["a"], { reqOptions: BULK_ROUTING_OPTS });

        expect(seenArgs!.slice(0, 2)).toEqual([["a"], BULK_ROUTING_OPTS]);
      });
    });
  });

  describe("get_multi_cas", () => {
    it("accepts routing tokens without changing the result shape", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("a", "va");

        const result = await dc.getMultiCas(["a"], { reqOptions: BULK_ROUTING_OPTS });

        expect(result!.get("a")![0]).toBe("va");
        expect(result!.get("a")![1]).toBeGreaterThan(0);
      });
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `PipelinedGetter` is in `pipelined_getter.rb`.
    it.skip("threads req_options into PipelinedGetter#process", () => {});
  });

  describe("get_multi_with_metadata", () => {
    it("accepts routing tokens on the pipelined path", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("a", "va");

        const result = await dc.getMultiWithMetadata("a", { reqOptions: BULK_ROUTING_OPTS });

        expect(result!.get("a")!.value).toBe("va");
      });
    });

    it("accepts routing tokens on the single-server fast path", async () => {
      const dc = singleServerClient();
      await dc.flush();
      await dc.set("a", "va");

      const result = await dc.getMultiWithMetadata("a", { reqOptions: BULK_ROUTING_OPTS });

      expect(result!.get("a")!.value).toBe("va");
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `PipelinedGetter` is in `pipelined_getter.rb`.
    it.skip("threads req_options into PipelinedGetter#process_with_metadata", () => {});
  });

  describe("set_multi", () => {
    it("accepts routing tokens on the pipelined path", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();

        await dc.setMulti({ a: "va", b: "vb" }, null, BULK_ROUTING_OPTS);

        expect(await dc.get("a")).toBe("va");
        expect(await dc.get("b")).toBe("vb");
      });
    });

    it("accepts routing tokens on the single-server fast path", async () => {
      const dc = singleServerClient();
      await dc.flush();

      await dc.setMulti({ a: "va" }, null, BULK_ROUTING_OPTS);

      expect(await dc.get("a")).toBe("va");
    });
  });

  describe("delete / delete_cas", () => {
    it("accepts routing tokens without changing the return value", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("a", "va");

        expect(await dc.delete("a", BULK_ROUTING_OPTS)).toBeTruthy();
        expect(await dc.get("a")).toBeNull();
      });
    });

    it("delete_cas accepts routing tokens alongside a CAS check", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        const cas = await dc.set("a", "va");

        expect(await dc.deleteCas("a", cas, BULK_ROUTING_OPTS)).toBeTruthy();
      });
    });
  });

  describe("delete_multi", () => {
    it("accepts routing tokens on the pipelined path", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.flush();
        await dc.set("a", "va");
        await dc.set("b", "vb");

        expect(await dc.deleteMulti(["a", "b"], BULK_ROUTING_OPTS)).toBe(2);
        expect(await dc.get("a")).toBeNull();
        expect(await dc.get("b")).toBeNull();
      });
    });

    it("accepts routing tokens on the single-server fast path", async () => {
      const dc = singleServerClient();
      await dc.flush();
      await dc.set("a", "va");

      expect(await dc.deleteMulti(["a"], BULK_ROUTING_OPTS)).toBe(1);
    });

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
    it.skip("combines routing tokens with tombstone options", () => {});
  });

  describe("wire-format hardening", () => {
    it("rejects bad tokens before touching the connection, on every affected method", async () => {
      const dc = singleServerClient();
      await dc.flush();
      await dc.set("a", "va");
      const connMgr = dc["ring"]().servers[0]["_connectionManager"];

      const checks = {
        getMulti: () => dc.getMulti("a", { reqOptions: BAD }),
        getMultiCas: () => dc.getMultiCas("a", { reqOptions: BAD }),
        getMultiWithMetadata: () => dc.getMultiWithMetadata("a", { reqOptions: BAD }),
        setMulti: () => dc.setMulti({ a: "v" }, null, BAD),
        delete: () => dc.delete("a", BAD),
        deleteCas: () => dc.deleteCas("a", 0, BAD),
        deleteMulti: () => dc.deleteMulti(["a"], BAD),
      };

      for (const [name, blk] of Object.entries(checks)) {
        await expect(blk(), `expected ${name} to raise`).rejects.toThrow(ArgumentError);
        expect(connMgr.isConnected(), `${name} closed the connection`).toBeTruthy();
      }

      expect(await dc.get("a")).toBe("va");
    });
  });

  describe("wire verification", () => {
    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `quiet_get_request` is in `protocol/meta.rb`, and the tokens are the meta `P` and `L` flags.
    it.skip("quiet_get_request includes routing tokens", () => {});

    // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — the tokens are the meta `P` and `L` flags.
    it.skip("puts P and L tokens on every line of a multi-get, multi-set, and multi-delete", () => {});
  });
});
