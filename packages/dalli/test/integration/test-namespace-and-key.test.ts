import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Client, type ClientOptions } from "../../lib/client.js";
import { MEMCACHE_SERVERS, isOpAddsetSucceeds, memcachedPersistent } from "../helper.js";

type MultiGet = (dc: Client, keys: string[]) => Promise<Map<string, unknown>>;

async function collectYields(
  block: (results: [string, unknown][]) => Promise<unknown>,
): Promise<Map<string, unknown>> {
  const results: [string, unknown][] = [];
  await block(results);
  return new Map(results);
}

const MULTI_GETS: Record<string, MultiGet | null> = {
  get_multi: async (dc, keys) => (await dc.getMulti(keys))!,
  "get_multi with a block": (dc, keys) =>
    collectYields((results) => dc.getMulti(keys, (k, v) => results.push([k, v]))),
  get_multi_cas: null,
  "get_multi_cas with a block": null,
  get_multi_with_metadata: null,
  "get_multi_with_metadata with a block": null,
};

async function withClosedClient(
  servers: string,
  options: ClientOptions,
  block: (dc: Client) => Promise<void>,
): Promise<void> {
  const dc = new Client(servers, options);
  try {
    await block(dc);
  } finally {
    await dc.close();
  }
}

function assertCallerKeys(expected: Record<string, unknown>, result: Map<string, unknown>): void {
  expect(Object.fromEntries(result)).toEqual(expected);
  for (const key of Object.keys(expected)) {
    expect(result.has(key)).toBe(true);
  }
}

describe("Namespace and key behavior", () => {
  describe("using the meta protocol", () => {
    it("handles namespaced keys", async () => {
      await withClosedClient(MEMCACHE_SERVERS, { namespace: "a" }, async (dc) => {
        await dc.set("namespaced", 1);
        await withClosedClient(MEMCACHE_SERVERS, { namespace: "b" }, async (dc2) => {
          await dc2.set("namespaced", 2);

          expect(await dc.get("namespaced")).toBe(1);
          expect(await dc2.get("namespaced")).toBe(2);
        });
      });
    });

    it("handles a nil namespace", async () => {
      await withClosedClient(MEMCACHE_SERVERS, { namespace: null }, async (dc) => {
        await dc.set("key", 1);

        expect(await dc.get("key")).toBe(1);
      });
    });

    it("truncates cache keys that are too long", async () => {
      await withClosedClient(MEMCACHE_SERVERS, { namespace: "some:namspace" }, async (dc) => {
        const key =
          "this-cache-key-is-far-too-long-so-it-must-be-hashed-and-truncated-and-stuff".repeat(10);
        const value = "some value";

        expect(isOpAddsetSucceeds(await dc.set(key, value))).toBeTruthy();
        expect(await dc.get(key)).toBe(value);
      });
    });

    it("handles namespaced keys in get_multi", async () => {
      await withClosedClient(MEMCACHE_SERVERS, { namespace: "a" }, async (dc) => {
        await dc.set("a", 1);
        await dc.set("b", 2);

        expect(Object.fromEntries((await dc.getMulti("a", "b"))!)).toEqual({ a: 1, b: 2 });
      });
    });

    it("handles special Regexp characters in namespace with get_multi", async () => {
      await withClosedClient(MEMCACHE_SERVERS, { namespace: "(?!)" }, async (dc) => {
        await dc.set("a", 1);
        await dc.set("b", 2);

        expect(Object.fromEntries((await dc.getMulti("a", "b"))!)).toEqual({ a: 1, b: 2 });
      });
    });

    it("allows whitespace characters in keys", async () => {
      await memcachedPersistent({}, async (dc) => {
        await dc.set("\t", 1);

        expect(await dc.get("\t")).toBe(1);
        await dc.set("\n", 1);

        expect(await dc.get("\n")).toBe(1);
        await dc.set("   ", 1);

        expect(await dc.get("   ")).toBe(1);
      });
    });

    it("does not allow blanks for keys", async () => {
      await memcachedPersistent({}, async (dc) => {
        await expect(dc.set("", 1)).rejects.toThrow(ArgumentError);
        await expect(dc.set(null as never, 1)).rejects.toThrow(ArgumentError);
      });
    });

    it("allow the namespace to be a symbol", async () => {
      await withClosedClient(MEMCACHE_SERVERS, { namespace: "wunderschoen" }, async (dc) => {
        await dc.set("x".repeat(251), 1);

        expect(await dc.get("x".repeat(251))).toBe(1);
      });
    });

    describe("multi-get result keys with a namespace", () => {
      for (const [name, multiGet] of Object.entries(MULTI_GETS)) {
        if (multiGet === null) {
          // BLOCKED: dalli-api-pipelined-getter
          it.skip(`${name} returns binary keys that aren't valid UTF-8 under the caller's keys`, () => {});
          // BLOCKED: dalli-api-pipelined-getter
          it.skip(`${name} returns keys too long to send as is under the caller's keys`, () => {});
          // BLOCKED: dalli-api-pipelined-getter
          it.skip(`${name} returns one entry for a key given more than once`, () => {});
          continue;
        }

        it(`${name} returns binary keys that aren't valid UTF-8 under the caller's keys`, async () => {
          await withClosedClient(MEMCACHE_SERVERS, { namespace: "ns" }, async (dc) => {
            const expected = { a: 1, "\xff": 2, "caf\xe9": 3 };
            for (const [k, v] of Object.entries(expected)) await dc.set(k, v);

            assertCallerKeys(expected, await multiGet(dc, Object.keys(expected)));
          });
        });

        it(`${name} returns keys too long to send as is under the caller's keys`, async () => {
          await withClosedClient(MEMCACHE_SERVERS, { namespace: "ns" }, async (dc) => {
            const expected = { ["x".repeat(300)]: 1, ["é".repeat(130)]: 2, short: 3 };
            for (const [k, v] of Object.entries(expected)) await dc.set(k, v);

            assertCallerKeys(expected, await multiGet(dc, Object.keys(expected)));
          });
        });

        it(`${name} returns one entry for a key given more than once`, async () => {
          await withClosedClient(MEMCACHE_SERVERS, { namespace: "ns" }, async (dc) => {
            await dc.set("a", 1);
            await dc.set("\xff", 2);

            assertCallerKeys({ a: 1, "\xff": 2 }, await multiGet(dc, ["a", "\xff", "a", "\xff"]));
          });
        });
      }
    });
  });
});
