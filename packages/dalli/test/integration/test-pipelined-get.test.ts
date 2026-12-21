import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { rbEqual } from "@blazetrails/ruby-compat";
import { Client } from "../../lib/client.js";
import { MarshalError, NetworkError, RetryableNetworkError } from "../../lib/dalli.js";
import type { Ring } from "../../lib/ring.js";
import { MEMCACHE_SERVERS, memcachedPersistent, singleServerClient } from "../helper.js";

function firstServer(dc: Client) {
  return (dc as unknown as { ring(): Ring }).ring().servers[0];
}

function toObject(resp: Map<string, unknown> | null) {
  return Object.fromEntries(resp ?? []);
}

describe("Pipelined Get", () => {
  describe("using the meta protocol", () => {
    it("supports pipelined get with keys containing Unicode or spaces", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.close();
        await dc.flush();

        const keysToQuery = ["a", "b", "contains space", "ƒ©åÍÎ"];

        let resp = await dc.getMulti(keysToQuery);

        expect(resp).toBeEmpty();

        await dc.set("a", "foo");
        await dc.set("contains space", 123);
        await dc.set("ƒ©åÍÎ", ["a", "b", "c"]);

        resp = await dc.getMulti(keysToQuery);
        const expectedResp: Record<string, unknown> = {
          a: "foo",
          "contains space": 123,
          "ƒ©åÍÎ": ["a", "b", "c"],
        };

        expect(toObject(resp)).toEqual(expectedResp);

        await dc.getMulti(keysToQuery, (k, v) => {
          expect(Object.hasOwn(expectedResp, k) && rbEqual(expectedResp[k], v)).toBeTruthy();
          delete expectedResp[k];
        });

        expect(expectedResp).toBeEmpty();
      });
    });

    describe("single-server get_multi fast path", () => {
      it("returns correct results via the fast path", async () => {
        await singleServerClient(async (dc) => {
          await dc.flush();

          await dc.set("a", "foo");
          await dc.set("b", 123);
          await dc.set("c", ["a", "b", "c"]);

          const resp = await dc.getMulti(["a", "b", "c", "d", "e", "f"]);

          expect(toObject(resp)).toEqual({ a: "foo", b: 123, c: ["a", "b", "c"] });
        });
      });

      it("returns correct results with raw mode", async () => {
        const dc = new Client(MEMCACHE_SERVERS.split(",")[0], { raw: true });
        try {
          await dc.flush();

          await expect(dc.set("n", 123)).rejects.toThrow(MarshalError);

          await dc.set("x", "hello");
          await dc.set("y", "world");

          const resp = toObject(await dc.getMulti(["x", "y", "z"]));
          const decoder = new TextDecoder();

          expect(
            Object.fromEntries(
              Object.entries(resp).map(([k, v]) => [k, decoder.decode(v as Uint8Array)]),
            ),
          ).toEqual({ x: "hello", y: "world" });
        } finally {
          await dc.close();
        }
      });

      it("returns correct results with namespace", async () => {
        const dc = new Client(MEMCACHE_SERVERS.split(",")[0], { namespace: "ns" });
        try {
          await dc.flush();

          await dc.set("a", "val_a");
          await dc.set("b", "val_b");

          const resp = await dc.getMulti(["a", "b", "c"]);

          expect(toObject(resp)).toEqual({ a: "val_a", b: "val_b" });
          await singleServerClient(async (plain) => {
            expect(await plain.get("ns:a")).toBe("val_a");
          });
        } finally {
          await dc.close();
        }
      });

      it("handles all misses", async () => {
        await singleServerClient(async (dc) => {
          await dc.flush();

          const resp = await dc.getMulti(["miss1", "miss2", "miss3"]);

          expect(resp).toBeEmpty();
        });
      });

      it("handles Unicode and space keys via fast path", async () => {
        await singleServerClient(async (dc) => {
          await dc.flush();

          await dc.set("contains space", "space_val");
          await dc.set("ƒ©åÍÎ", "unicode_val");

          const resp = await dc.getMulti(["contains space", "ƒ©åÍÎ", "missing"]);

          expect(toObject(resp)).toEqual({ "contains space": "space_val", "ƒ©åÍÎ": "unicode_val" });
        });
      });

      it("still uses block-based get_multi via PipelinedGetter", async () => {
        await singleServerClient(async (dc) => {
          await dc.flush();

          await dc.set("a", "foo");
          await dc.set("b", "bar");

          const collected: Record<string, unknown> = {};
          await dc.getMulti(["a", "b", "c"], (k, v) => {
            collected[k] = v;
          });

          expect(collected).toEqual({ a: "foo", b: "bar" });
        });
      });

      it("retries on a transient (retryable) network error and returns the real result", async () => {
        await singleServerClient(async (dc) => {
          await dc.flush();

          await dc.set("a", "foo");

          const server = firstServer(dc);
          const originalRequest = server.request.bind(server);
          let attempts = 0;
          server.request = async (opkey: string, ...args: unknown[]) => {
            if (opkey === "readMultiReq") {
              attempts += 1;
              if (attempts === 1) throw new RetryableNetworkError("transient blip");
            }

            return await originalRequest(opkey, ...args);
          };

          try {
            expect(toObject(await dc.getMulti(["a"]))).toEqual({ a: "foo" });
          } finally {
            delete (server as { request?: unknown }).request;
          }

          expect(attempts).toBe(2);
        });
      });

      it("raises Dalli::NetworkError on a terminal (non-retryable) network error", async () => {
        await singleServerClient(async (dc) => {
          await dc.flush();

          await dc.set("a", "foo");

          const server = firstServer(dc);
          server.request = async (opkey: string, ...args: unknown[]) => {
            if (opkey === "readMultiReq") throw new NetworkError("localhost is down");

            throw new Error(`unexpected request: ${opkey}, ${JSON.stringify(args)}`);
          };

          try {
            await expect(dc.getMulti(["a"])).rejects.toThrow(NetworkError);
          } finally {
            delete (server as { request?: unknown }).request;
          }
        });
      });
    });
  });
});
