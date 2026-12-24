import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { DalliError, MarshalError } from "../../lib/dalli.js";
import {
  bytes,
  isOpAddsetSucceeds,
  isOpReplaceSucceeds,
  memcachedPersistent,
  singleServerClient,
} from "../helper.js";

describe("operations", () => {
  describe("using the meta protocol", () => {
    describe("get", () => {
      it("treats false request options the same as no options", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("a", "value");

          expect(await dc.get("a", false as never)).toBe("value");
          expect(await dc.get("missing", false as never)).toBeNull();
        });
      });

      it("returns the value on a hit", { timeout: 30_000 }, async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const val1 = "1234567890".repeat(999_999);
          await dc.set("a", val1);
          const val2 = await dc.get("a");

          expect(val2).toBe(val1);

          expect(isOpAddsetSucceeds(await dc.set("a", null))).toBeTruthy();
          expect(await dc.get("a")).toBeNull();
        });
      });

      it("return the value that include TERMINATOR on a hit", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const val1 = "12345\r\n67890";
          await dc.set("a", val1);
          const val2 = await dc.get("a");

          expect(val2).toBe(val1);

          expect(isOpAddsetSucceeds(await dc.set("a", null))).toBeTruthy();
          expect(await dc.get("a")).toBeNull();
        });
      });

      it("returns nil on a miss", async () => {
        await memcachedPersistent({}, async (dc) => {
          expect(await dc.get("notexist")).toBeNull();
        });
      });

      it('allows "Not found" as value', async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.set("key1", "Not found");

          expect(await dc.get("key1")).toBe("Not found");
        });
      });
    });

    describe("raw mode validation", () => {
      it("raises MarshalError when setting nil with raw: true", async () => {
        await memcachedPersistent({}, async (dc) => {
          await expect(dc.set("rawkey", null, 0, { raw: true })).rejects.toThrow(MarshalError);
          const error = (await dc
            .set("rawkey", null, 0, { raw: true })
            .catch((e: unknown) => e)) as Error;

          expect(error.message).toMatch(/raw mode requires string values/);
          expect(error.message).toMatch(/NilClass/);
        });
      });

      it("raises MarshalError when setting non-string with raw: true", async () => {
        await memcachedPersistent({}, async (dc) => {
          await expect(dc.set("rawkey", 123, 0, { raw: true })).rejects.toThrow(MarshalError);
          const error = (await dc
            .set("rawkey", 123, 0, { raw: true })
            .catch((e: unknown) => e)) as Error;

          expect(error.message).toMatch(/raw mode requires string values/);
          expect(error.message).toMatch(/Integer/);
        });
      });

      it("allows setting strings with raw: true", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          expect(
            isOpAddsetSucceeds(await dc.set("rawkey", "string_value", 0, { raw: true })),
          ).toBeTruthy();
          expect(bytes(await dc.get("rawkey", { raw: true }))).toBe("string_value");
        });
      });
    });

    describe("gat", () => {
      it("returns the value and touches on a hit", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("key", "value");

          expect(await dc.gat("key", 10)).toBe("value");
          expect(await dc.gat("key")).toBe("value");
        });
      });

      it("returns nil on a miss", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          expect(await dc.gat("notexist", 10)).toBeNull();
        });
      });
    });

    describe("touch", () => {
      it("returns true on a hit", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("key", "value");

          try {
            expect(await dc.touch("key", 10)).toBeTruthy();
            expect(await dc.touch("key")).toBeTruthy();
            expect(await dc.get("key")).toBe("value");
            expect(await dc.touch("notexist")).toBeNull();
          } catch (e) {
            if (!(e instanceof DalliError)) throw e;
            // eslint-disable-next-line vitest/no-conditional-expect
            expect(e.message).toBe("Response error 129: Unknown command");
          }
        });
      });

      it("returns nil on a miss", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          expect(await dc.touch("notexist")).toBeNull();
        });
      });
    });

    describe("set", () => {
      it("returns a CAS when the key exists and updates the value", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("key", "value");

          expect(isOpReplaceSucceeds(await dc.set("key", "value2"))).toBeTruthy();

          expect(await dc.get("key")).toBe("value2");
        });
      });

      it("returns a CAS when no pre-existing value exists", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          expect(isOpReplaceSucceeds(await dc.set("key", "value2"))).toBeTruthy();
          expect(await dc.get("key")).toBe("value2");
        });
      });
    });

    describe("add", () => {
      it("returns false when replacing an existing value and does not update the value", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("key", "value");

          expect(await dc.add("key", "value")).toBeFalsy();

          expect(await dc.get("key")).toBe("value");
        });
      });

      it("returns a CAS when no pre-existing value exists", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          expect(isOpReplaceSucceeds(await dc.add("key", "value2"))).toBeTruthy();
        });
      });
    });

    describe("replace", () => {
      it("returns a CAS when the key exists and updates the value", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("key", "value");

          expect(isOpReplaceSucceeds(await dc.replace("key", "value2"))).toBeTruthy();

          expect(await dc.get("key")).toBe("value2");
        });
      });

      it("returns false when no pre-existing value exists", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          expect(await dc.replace("key", "value")).toBeFalsy();
        });
      });
    });

    describe("delete", () => {
      it("returns true on a hit and deletes the entry", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("some_key", "some_value");

          expect(await dc.get("some_key")).toBe("some_value");

          expect(await dc.delete("some_key")).toBeTruthy();
          expect(await dc.get("some_key")).toBeNull();

          expect(await dc.delete("nonexist")).toBeFalsy();
        });
      });

      it("returns false on a miss", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          expect(await dc.delete("nonexist")).toBeFalsy();
        });
      });
    });

    describe("fetch", () => {
      it("fetches pre-existing values", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("fetch_key", "Not found");
          const res = await dc.fetch("fetch_key", null, null, () => {
            expect.fail("fetch block called");
          });

          expect(res).toBe("Not found");
        });
      });

      it("supports with default values", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const expected = { blah: "blerg!" };
          let executed = false;
          let value = await dc.fetch("fetch_key", null, null, () => {
            executed = true;
            return expected;
          });

          expect(value).toEqual(expected);
          expect(executed).toBeTruthy();

          executed = false;
          value = await dc.fetch("fetch_key", null, null, () => {
            executed = true;
            return expected;
          });

          expect(value).toEqual(expected);
          expect(executed).toBeFalsy();
        });
      });

      it("supports with falsey values", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          await dc.set("fetch_key", false);
          const res = await dc.fetch("fetch_key", null, null, () => {
            expect.fail("fetch block called");
          });

          expect(res).toBeFalsy();
        });
      });

      it("supports with nil values when cache_nils: true", async () => {
        await memcachedPersistent({ cacheNils: true }, async (dc) => {
          await dc.flush();

          await dc.set("fetch_key", null);
          const res = await dc.fetch("fetch_key", null, null, () => {
            expect.fail("fetch block called");
          });

          expect(res).toBeNull();
        });

        await memcachedPersistent({ cacheNils: false }, async (dc) => {
          await dc.flush();
          await dc.set("fetch_key", null);
          let executed = false;
          const res = await dc.fetch("fetch_key", null, null, () => {
            executed = true;
            return "bar";
          });

          expect(res).toBe("bar");
          expect(executed).toBeTruthy();
        });
      });
    });

    describe("incr/decr", () => {
      it("supports incrementing and decrementing existing values", async () => {
        await memcachedPersistent({}, async (client) => {
          await client.flush();

          expect(
            isOpAddsetSucceeds(await client.set("fakecounter", "0", 0, { raw: true })),
          ).toBeTruthy();
          expect(await client.incr("fakecounter", 1)).toBe(1);
          expect(await client.incr("fakecounter", 1)).toBe(2);
          expect(await client.incr("fakecounter", 1)).toBe(3);
          expect(await client.decr("fakecounter", 2)).toBe(1);
          expect(bytes(await client.get("fakecounter"))).toBe("1");
        });
      });

      it("returns nil on a miss with no initial value", async () => {
        await memcachedPersistent({}, async (client) => {
          await client.flush();

          let resp = await client.incr("mycounter", 1);

          expect(resp).toBeNull();

          resp = await client.decr("mycounter", 1);

          expect(resp).toBeNull();
        });
      });

      it("enables setting an initial value with incr and subsequently incrementing/decrementing", async () => {
        await memcachedPersistent({}, async (client) => {
          await client.flush();

          let resp = await client.incr("mycounter", 1, 0, 2);

          expect(resp).toBe(2);
          resp = await client.incr("mycounter", 1);

          expect(resp).toBe(3);

          resp = await client.decr("mycounter", 2);

          expect(resp).toBe(1);
        });
      });

      it("supports setting the initial value with decr and subsequently incrementing/decrementing", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          let resp = await dc.decr("counter", 100, 5, 0);

          expect(resp).toBe(0);

          resp = await dc.decr("counter", 10);

          expect(resp).toBe(0);

          resp = await dc.incr("counter", 10);

          expect(resp).toBe(10);

          const current = 10;
          for (let x = 0; x < 100; x++) {
            resp = await dc.incr("counter", 10);

            expect(resp).toBe(current + (x + 1) * 10);
          }
        });
      });

      it("supports 64-bit values", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          let resp = await dc.decr("10billion", 0, 5, 10);

          expect(resp).toBe(10);
          resp = await dc.incr("10billion", 10_000_000_000);

          expect(resp).toBe(10_000_000_010);

          resp = await dc.decr("10billion", 1);

          expect(resp).toBe(10_000_000_009);

          resp = await dc.decr("10billion", 0);

          expect(resp).toBe(10_000_000_009);

          resp = await dc.incr("10billion", 0);

          expect(resp).toBe(10_000_000_009);

          resp = await dc.decr("10billion", 9_999_999_999);

          expect(resp).toBe(10);

          resp = await dc.incr("big", 100, 5, 0xfffffffffffffffen);

          expect(resp).toBe(0xfffffffffffffffen);
          resp = await dc.incr("big", 1);

          expect(resp).toBe(0xffffffffffffffffn);

          resp = await dc.incr("big", 1);

          expect(resp).not.toBe(0x10000000000000000n);
          await dc.reset();
        });
      });

      it("raises ArgumentError for an amount that is not an unsigned 64-bit integer", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("counter", "10", 0, { raw: true });
          const connMgr = (
            dc as unknown as {
              ring(): { servers: { _connectionManager: { isConnected(): boolean } }[] };
            }
          ).ring().servers[0]._connectionManager;

          for (const bad of [0.9, 1.5, "abc", "5x", -1, 2n ** 64n]) {
            await expect(dc.incr("counter", bad), `incr ${String(bad)}`).rejects.toThrow(
              ArgumentError,
            );
            await expect(dc.decr("counter", bad), `decr ${String(bad)}`).rejects.toThrow(
              ArgumentError,
            );
          }

          expect(connMgr.isConnected()).toBeTruthy();
          expect(bytes(await dc.get("counter", { raw: true }))).toBe("10");
        });
      });

      it("accepts an amount given as a String of decimal digits", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("counter", "10", 0, { raw: true });

          expect(await dc.incr("counter", "5")).toBe(15);
          expect(await dc.decr("counter", "3")).toBe(12);
        });
      });

      it("raises ArgumentError for an initial value that is not an unsigned 64-bit integer", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          for (const bad of [1.5, -1, 2n ** 64n]) {
            await expect(dc.incr("counter", 1, 0, bad)).rejects.toThrow(ArgumentError);
            await expect(dc.decr("counter", 1, 0, bad)).rejects.toThrow(ArgumentError);
          }

          expect(await dc.get("counter")).toBeNull();
        });
      });

      it("raises for a bad amount inside a quiet block without discarding earlier quiet writes", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("counter", "10", 0, { raw: true });

        await dc.quiet(async () => {
          await dc.set("earlier", "kept");
          await expect(dc.incr("counter", 0.9)).rejects.toThrow(ArgumentError);
        });

        expect(await dc.get("earlier")).toBe("kept");
        expect(bytes(await dc.get("counter", { raw: true }))).toBe("10");
      });
    });

    describe("append/prepend", () => {
      it("support the append and prepend operations", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          expect(isOpAddsetSucceeds(await dc.set("456", "xyz", 0, { raw: true }))).toBeTruthy();
          expect(await dc.prepend("456", "0")).toBeTruthy();
          expect(await dc.append("456", "9")).toBeTruthy();
          expect(bytes(await dc.get("456"))).toBe("0xyz9");

          expect(await dc.append("nonexist", "abc")).toBeFalsy();
          expect(await dc.prepend("nonexist", "abc")).toBeFalsy();
        });
      });
    });

    describe("set_multi", () => {
      it("sets multiple key-value pairs", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          const hash = { key1: "value1", key2: "value2", key3: "value3" };
          await dc.setMulti(hash);
          expect(await dc.get("key1")).toBe("value1");
          expect(await dc.get("key2")).toBe("value2");
          expect(await dc.get("key3")).toBe("value3");
        });
      });

      it("accepts a TTL parameter", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          const hash = { ttl_key1: "value1", ttl_key2: "value2" };
          await dc.setMulti(hash, 300);
          expect(await dc.get("ttl_key1")).toBe("value1");
          expect(await dc.get("ttl_key2")).toBe("value2");
        });
      });

      it("handles empty hash gracefully", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.setMulti({});
        });
      });

      it("works with complex values", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          const complexHash = {
            complex1: { nested: "hash", count: 42 },
            complex2: [1, 2, 3, "four"],
            complex3: "simple string",
          };
          await dc.setMulti(complexHash);
          expect(await dc.get("complex1")).toEqual({ nested: "hash", count: 42 });
          expect(await dc.get("complex2")).toEqual([1, 2, 3, "four"]);
          expect(await dc.get("complex3")).toBe("simple string");
        });
      });

      it("works with raw option", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          const hash = { raw_key1: "raw_value1", raw_key2: "raw_value2" };
          await dc.setMulti(hash, 300, { raw: true });
          expect(bytes(await dc.get("raw_key1", { raw: true }))).toBe("raw_value1");
          expect(bytes(await dc.get("raw_key2", { raw: true }))).toBe("raw_value2");
        });
      });
    });

    describe("delete_multi", () => {
      it("deletes multiple keys", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("del_key1", "value1");
          await dc.set("del_key2", "value2");
          await dc.set("del_key3", "value3");
          expect(await dc.get("del_key1")).toBe("value1");
          expect(await dc.get("del_key2")).toBe("value2");
          expect(await dc.get("del_key3")).toBe("value3");
          await dc.deleteMulti(["del_key1", "del_key2", "del_key3"]);
          expect(await dc.get("del_key1")).toBeNull();
          expect(await dc.get("del_key2")).toBeNull();
          expect(await dc.get("del_key3")).toBeNull();
        });
      });

      it("handles empty array gracefully", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.deleteMulti([]);
        });
      });

      it("handles non-existent keys gracefully", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.deleteMulti(["nonexistent1", "nonexistent2"]);
        });
      });

      it("deletes only specified keys", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("keep_key", "keep_value");
          await dc.set("delete_key", "delete_value");
          await dc.deleteMulti(["delete_key"]);
          expect(await dc.get("keep_key")).toBe("keep_value");
          expect(await dc.get("delete_key")).toBeNull();
        });
      });
    });
  });
});
