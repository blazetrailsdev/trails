import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { rbEqual } from "@blazetrails/ruby-compat";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import type { Client } from "../../lib/client.js";
import {
  DalliError,
  MarshalError,
  NetworkError,
  RetryableNetworkError,
  UnmarshalError,
} from "../../lib/dalli.js";
import {
  MULTI_GETS,
  assertCallerKeys,
  memcachedPersistent,
  singleServerClient,
  socks,
  twoServerClient,
} from "../helper.js";
import { storeUndeserializable } from "../utils/memcached-mock.js";

const getMultiCas = MULTI_GETS["get_multi_cas"];
const getMultiWithBlock = MULTI_GETS["get_multi with a block"];

const absentKeys = Array.from({ length: 20_000 }, (_, i) => `absent${i}-${"x".repeat(200)}`);

describe("Pipelined Get", () => {
  describe("using the meta protocol", () => {
    it("supports pipelined get", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.close();
        await dc.flush();
        let resp = await dc.getMulti(["a", "b", "c", "d", "e", "f"]);
        expect(resp).toBeEmpty();
        await dc.set("a", "foo");
        await dc.set("b", 123);
        await dc.set("c", ["a", "b", "c"]);
        resp = await dc.getMulti(["a", "b", "c", "d", "e", "f"]);
        const expectedResp: Record<string, unknown> = { a: "foo", b: 123, c: ["a", "b", "c"] };
        expect(resp).toEqual(new Map(Object.entries(expectedResp)));
        await dc.getMulti(["a", "b", "c", "d", "e", "f"], (k, v) => {
          expect(Object.hasOwn(expectedResp, k) && rbEqual(expectedResp[k], v)).toBeTruthy();
          delete expectedResp[k];
        });
        expect(expectedResp).toBeEmpty();
        const arr = Array.from({ length: 1000 }, (_, idx) => idx);
        await dc.multi(async () => {
          for (const idx of arr) await dc.set(idx, idx);
        });
        const result = (await dc.getMulti(arr))!;
        expect(result.size).toBe(1000);
        expect(result.get("50")).toBe(50);
      });
    });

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

        expect(resp).toEqual(new Map(Object.entries(expectedResp)));

        await dc.getMulti(keysToQuery, (k, v) => {
          expect(Object.hasOwn(expectedResp, k) && rbEqual(expectedResp[k], v)).toBeTruthy();
          delete expectedResp[k];
        });

        expect(expectedResp).toBeEmpty();
      });
    });

    describe("pipeline_next_responses", () => {
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `pipeline_next_responses` reads a meta pipeline's state.
      it.skip("raises NetworkError when called before pipeline_response_setup", () => {});

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `pipeline_next_responses` reads a meta pipeline's state.
      it.skip("raises NetworkError when called after pipeline_abort", () => {});
    });

    describe("single-server get_multi fast path", () => {
      it("returns correct results via the fast path", async () => {
        const dc = singleServerClient();
        await dc.flush();

        await dc.set("a", "foo");
        await dc.set("b", 123);
        await dc.set("c", ["a", "b", "c"]);

        const resp = await dc.getMulti(["a", "b", "c", "d", "e", "f"]);

        expect(resp).toEqual(new Map(Object.entries({ a: "foo", b: 123, c: ["a", "b", "c"] })));
      });

      it("returns correct results with raw mode", async () => {
        const dc = singleServerClient({ raw: true });
        await dc.flush();

        await expect(dc.set("n", 123)).rejects.toThrow(MarshalError);

        await dc.set("x", "hello");
        await dc.set("y", "world");

        const resp = await dc.getMulti(["x", "y", "z"]);
        const encoder = new TextEncoder();

        expect(resp).toEqual(
          new Map(Object.entries({ x: encoder.encode("hello"), y: encoder.encode("world") })),
        );
      });

      it("returns correct results with namespace", async () => {
        const dc = singleServerClient({ namespace: "ns" });
        await dc.flush();

        await dc.set("a", "val_a");
        await dc.set("b", "val_b");

        const resp = await dc.getMulti(["a", "b", "c"]);

        expect(resp).toEqual(new Map(Object.entries({ a: "val_a", b: "val_b" })));
        const plain = singleServerClient();
        expect(await plain.get("ns:a")).toBe("val_a");
      });

      it("handles all misses", async () => {
        const dc = singleServerClient();
        await dc.flush();

        const resp = await dc.getMulti(["miss1", "miss2", "miss3"]);

        expect(resp).toBeEmpty();
      });

      it("handles Unicode and space keys via fast path", async () => {
        const dc = singleServerClient();
        await dc.flush();

        await dc.set("contains space", "space_val");
        await dc.set("ƒ©åÍÎ", "unicode_val");

        const resp = await dc.getMulti(["contains space", "ƒ©åÍÎ", "missing"]);

        expect(resp).toEqual(
          new Map(Object.entries({ "contains space": "space_val", "ƒ©åÍÎ": "unicode_val" })),
        );
      });

      it("still uses block-based get_multi via PipelinedGetter", async () => {
        const dc = singleServerClient();
        await dc.flush();

        await dc.set("a", "foo");
        await dc.set("b", "bar");

        const collected: Record<string, unknown> = {};
        await dc.getMulti(["a", "b", "c"], (k, v) => {
          collected[k] = v;
        });

        expect(collected).toEqual({ a: "foo", b: "bar" });
      });

      it("retries on a transient (retryable) network error and returns the real result", async () => {
        const dc = singleServerClient();
        await dc.flush();

        await dc.set("a", "foo");

        const server = dc["ring"]().servers[0];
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
          expect(await dc.getMulti(["a"])).toEqual(new Map(Object.entries({ a: "foo" })));
        } finally {
          delete (server as { request?: unknown }).request;
        }

        expect(attempts).toBe(2);
      });

      it("raises Dalli::NetworkError on a terminal (non-retryable) network error", async () => {
        const dc = singleServerClient();
        await dc.flush();

        await dc.set("a", "foo");

        const server = dc["ring"]().servers[0];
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

    describe("multi-server get_multi", () => {
      const keys = [...Array.from({ length: 40 }, (_, i) => `key${i}`), "key with spaces", "clé"];

      it("lets an exception raised by the block reach the caller, without retrying", async () => {
        const dc = twoServerClient();
        await dc.flush();
        const keys = Array.from({ length: 20 }, (_, i) => `k${i}`);
        for (const k of keys) await dc.set(k, `v-${k}`);
        const yields = new Map<string, number>();
        await expect(
          dc.getMulti(keys, (k) => {
            yields.set(k, (yields.get(k) ?? 0) + 1);
            if (yields.size === 3) throw new Timeout.Error("from the application");
          }),
        ).rejects.toThrow(Timeout.Error);
        expect([...new Set(yields.values())]).toEqual([1]);
        expect(await dc.get("k7")).toBe("v-k7");
      });

      it("returns every value and keeps the connection aligned when a key is long once base64-encoded", async () => {
        const dc = twoServerClient();
        await dc.flush();
        const many = Array.from({ length: 2000 }, (_, i) => `user:${i}:token`);
        for (let i = 0; i < many.length; i += 500) {
          const slice = many.slice(i, i + 500);
          await dc.setMulti(Object.fromEntries(slice.map((k) => [k, `token-for-${k}`])));
        }
        await dc.set("victim:email", "victim@example.com");
        const longKey = `search:${"é".repeat(130)}`;
        await dc.set(longKey, "search-result");
        const result = (await dc.getMultiCas(longKey, ...many))!;
        expect(result.size).toBe(many.length + 1);
        expect(result.get(longKey)?.[0]).toBe("search-result");
        expect(await dc.get("victim:email")).toBe("victim@example.com");
        expect(await dc.get("user:5:token")).toBe("token-for-user:5:token");
      });

      for (const [name, multiGet] of Object.entries(MULTI_GETS)) {
        it(`${name} returns one entry per key, under the caller's key, for long and repeated keys`, async () => {
          const dc = twoServerClient();
          await dc.flush();
          const longKey = "x".repeat(300);
          const expected: Record<string, string> = { [longKey]: "long", "\xff": "binary" };
          for (const k of keys) expected[k] = `v-${k}`;
          for (const [k, v] of Object.entries(expected)) await dc.set(k, v);
          const repeated = [longKey, ...Object.keys(expected), "\xff"];
          assertCallerKeys(expected, await multiGet(dc, repeated));
        });
      }

      it("returns replies read while sending a large batch under the caller's keys", async () => {
        const dc = twoServerClient({ namespace: "ns" });
        await dc.flush();
        const expected: Record<string, string> = Object.fromEntries(keys.map((k) => [k, `v-${k}`]));
        Object.assign(expected, { ["x".repeat(300)]: "long", "caf\xe9": "binary" });
        for (const [k, v] of Object.entries(expected)) await dc.set(k, v);
        const batch = [...Object.keys(expected), ...absentKeys];
        assertCallerKeys(expected, (await dc.getMulti(batch))!);
        assertCallerKeys(expected, await getMultiCas(dc, batch));
      });

      it("returns an empty value without cutting off the rest of its server", async () => {
        const dc = twoServerClient({ raw: true });
        await dc.flush();
        const big = "x".repeat(20_000);
        const many = Array.from({ length: 100 }, (_, i) => `key${i}`);
        for (const k of many) await dc.set(k, big);
        await dc.set("key5", "");
        const encoder = new TextEncoder();
        const expected = new Map(many.map((k) => [k, encoder.encode(k === "key5" ? "" : big)]));
        expect(await dc.getMulti(many)).toEqual(expected);
        expect(await getMultiWithBlock(dc, many)).toEqual(expected);
        for (const k of many) expect(await dc.get(k)).toEqual(expected.get(k));
      });

      it("returns every value, in both hash and block form, across servers", async () => {
        const dc = twoServerClient();
        await dc.flush();
        for (const k of keys) await dc.set(k, `v:${k}`);
        const groups = await dc["ring"]().keysGroupedByServer([...keys]);
        expect(groups.size, "keys should span both servers").toBe(2);
        const expected = new Map(keys.map((k) => [k, `v:${k}`]));
        expect(await dc.getMulti([...keys, "absent"])).toEqual(expected);
        expect(await getMultiWithBlock(dc, keys)).toEqual(expected);
      });

      it("strips the namespace from returned keys", async () => {
        const dc = twoServerClient({ namespace: "ns" });
        await dc.flush();
        for (const k of keys) await dc.set(k, k);
        expect(await dc.getMulti(keys)).toEqual(new Map(keys.map((k) => [k, k])));
      });

      it("still returns real CAS values from get_multi_cas", async () => {
        const dc = twoServerClient();
        await dc.flush();
        for (const k of keys) await dc.set(k, k);
        const result = (await dc.getMultiCas(keys))!;
        expect([...result.keys()].sort()).toEqual([...keys].sort());
        for (const k of keys) {
          const [value, cas] = result.get(k)!;
          expect(value).toBe(k);
          expect(cas).toBe((await dc.getCas(k))[1]);
          expect(cas).toBeGreaterThan(0);
        }
      });
    });

    describe("after a get_multi that stopped early", () => {
      const stop = () => {
        throw new RuntimeError("stop");
      };
      const bigValue = (key: string) => key.repeat(Math.floor(200_000 / key.length));

      async function withStoppedGetMultiClient(
        block: (dc: Client, oldKeys: string[], newKeys: string[]) => Promise<void>,
        options = {},
      ): Promise<void> {
        const dc = singleServerClient({ compress: false, ...options });
        await dc.flush();
        const oldKeys = Array.from({ length: 10 }, (_, i) => `old${i}`);
        for (const k of oldKeys) await dc.set(k, bigValue(k));
        const newKeys = Array.from({ length: 20 }, (_, i) => `new${i}`);
        for (const k of newKeys) await dc.set(k, `val-${k}`);
        await block(dc, oldKeys, newKeys);
      }

      async function assertInStep(client: Client, newKeys: string[]): Promise<void> {
        const expected = new Map(newKeys.map((k) => [k, `val-${k}`]));
        const batch = [...newKeys, ...absentKeys];
        expect(await getMultiCas(client, batch)).toEqual(expected);
        expect(await getMultiWithBlock(client, batch)).toEqual(expected);
        expect(await client.get("missing")).toBeNull();
        expect(await client.get("new3")).toBe("val-new3");
        expect(await client.get("old1")).toBe(bigValue("old1"));
      }

      function assertPipelineClosed(client: Client): void {
        const [server] = client["ring"]().servers;
        expect(server["_connectionManager"].isRequestInProgress()).toBeFalsy();
      }

      it("stays in step when the block raises", async () => {
        await withStoppedGetMultiClient(async (dc, oldKeys, newKeys) => {
          await expect(dc.getMulti(oldKeys, stop)).rejects.toThrow(RuntimeError);
          assertPipelineClosed(dc);
          await assertInStep(dc, newKeys);
        });
      });

      it("stays in step when the block raises from get_multi_cas", async () => {
        await withStoppedGetMultiClient(async (dc, oldKeys, newKeys) => {
          await expect(dc.getMultiCas(oldKeys, stop)).rejects.toThrow(RuntimeError);
          await assertInStep(dc, newKeys);
        });
      });

      it("stays in step when the block breaks", async () => {
        await withStoppedGetMultiClient(async (dc, oldKeys, newKeys) => {
          let first: string | null = null;
          await kernelCatch(":break", () =>
            dc.getMulti(oldKeys, (k) => {
              first = k;
              kernelThrow(":break");
            }),
          );
          expect(first).toBe("old0");
          assertPipelineClosed(dc);
          await assertInStep(dc, newKeys);
        });
      });

      it("stays in step when a Timeout.timeout fires during the get_multi", async () => {
        await withStoppedGetMultiClient(async (dc, oldKeys, newKeys) => {
          await expect(
            Timeout.timeout(0.1, null, null, () => dc.getMulti(oldKeys, () => rbFSleep(5))),
          ).rejects.toThrow(Timeout.Error);
          assertPipelineClosed(dc);
          await assertInStep(dc, newKeys);
        });
      });

      it("stays in step when a value cannot be deserialized", async () => {
        await withStoppedGetMultiClient(async (dc, oldKeys, newKeys) => {
          const { port } = dc["ring"]().servers[0];
          expect(await storeUndeserializable(port!, "bad")).toBe("STORED\r\n");
          const keys = [...oldKeys.slice(0, 3), "bad", ...oldKeys.slice(3)];
          await expect(dc.getMulti(keys, () => null)).rejects.toThrow(UnmarshalError);
          assertPipelineClosed(dc);
          await assertInStep(dc, newKeys);
        });
      });

      it("raises and stays in step when the block makes a request to the same server", async () => {
        await withStoppedGetMultiClient(
          async (dc, oldKeys, newKeys) => {
            await expect(dc.getMulti(oldKeys, (k) => dc.set(`copy-${k}`, "x"))).rejects.toThrow(
              DalliError,
            );
            expect(await dc.get("copy-old0")).toBe("x");
            assertPipelineClosed(dc);
            await assertInStep(dc, newKeys);
          },
          { threadsafe: false },
        );
      });

      it("keeps the connection open when the get_multi completes", async () => {
        await withStoppedGetMultiClient(async (dc, oldKeys, newKeys) => {
          await dc.get("new1");
          const [sock] = socks(dc);
          let yielded = 0;
          await dc.getMulti([...oldKeys, ...newKeys], () => (yielded += 1));
          expect(yielded).toBe(oldKeys.length + newKeys.length);
          expect(socks(dc)[0]).toBe(sock);
        });
      });
    });

    describe("when a value cannot be deserialized", () => {
      const goodKeys = Array.from({ length: 20 }, (_, i) => `good${i}`);
      const expected = new Map(goodKeys.map((k) => [k, `val-${k}`]));
      const keys = [...goodKeys.slice(0, 7), "bad", ...goodKeys.slice(7)];

      async function badValueClient(serverCount: number): Promise<Client> {
        const options = { compress: false };
        const dc = serverCount === 1 ? singleServerClient(options) : twoServerClient(options);
        await dc.flush();
        for (const k of goodKeys) await dc.set(k, `val-${k}`);
        for (const { port } of dc["ring"]().servers) await storeUndeserializable(port!, "bad");
        return dc;
      }

      async function assertInStep(client: Client, socksBefore: unknown[]): Promise<void> {
        const open = socks(client).every((sock, i) => sock === socksBefore[i]);
        expect(open, "the connections should stay open").toBe(true);
        expect(await client.getMulti(goodKeys)).toEqual(expected);
        expect(await getMultiWithBlock(client, goodKeys)).toEqual(expected);
        expect(await getMultiCas(client, goodKeys)).toEqual(expected);
        expect(await client.get("good3")).toBe("val-good3");
      }

      for (const serverCount of [1, 2]) {
        describe(`with ${serverCount} server(s)`, () => {
          it("raises from get_multi", async () => {
            const dc = await badValueClient(serverCount);
            const before = socks(dc);
            await expect(dc.getMulti(keys)).rejects.toThrow(UnmarshalError);
            await assertInStep(dc, before);
          });

          it("raises from get_multi with a block, after yielding the other values", async () => {
            const dc = await badValueClient(serverCount);
            const before = socks(dc);
            const yielded = new Map<string, unknown>();
            await expect(dc.getMulti(keys, (k, v) => yielded.set(k, v))).rejects.toThrow(
              UnmarshalError,
            );
            expect(yielded).toEqual(expected);
            await assertInStep(dc, before);
          });

          it("raises from get_multi_cas", async () => {
            const dc = await badValueClient(serverCount);
            const before = socks(dc);
            await expect(dc.getMultiCas(keys)).rejects.toThrow(UnmarshalError);
            await expect(dc.getMultiCas(keys, () => null)).rejects.toThrow(UnmarshalError);
            await assertInStep(dc, before);
          });

          it("raises when the value is read while the requests are being sent", async () => {
            const dc = await badValueClient(serverCount);
            const before = socks(dc);
            await expect(dc.getMulti(["bad", ...goodKeys, ...absentKeys])).rejects.toThrow(
              UnmarshalError,
            );
            await assertInStep(dc, before);
          });
        });
      }
    });

    describe("pipelined_get_interleaved", () => {
      it("works with chunked requests", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          for (let i = 0; i < 10; i++) await dc.set(`key${i}`, `value${i}`);
          const keys = Array.from({ length: 10 }, (_, i) => `key${i}`);
          const result = (await dc.getMulti([...absentKeys, ...keys]))!;
          expect(result.size).toBe(10);
          for (let i = 0; i < 10; i++) expect(result.get(`key${i}`)).toBe(`value${i}`);
        });
      });
    });
  });
});
