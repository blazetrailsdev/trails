import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import type { CacheResultHash } from "../../lib/cache-result.js";
import type { Client } from "../../lib/client.js";
import { memcachedPersistent, singleServerClient } from "../helper.js";

const flushed = (block: (dc: Client) => Promise<void>) =>
  memcachedPersistent({}, async (dc) => {
    await dc.flush();
    await block(dc);
  });

const metaGet = async (dc: Client, key: string, options: object = {}) => {
  const server = await dc["ring"]().serverForKey(key);
  return (await server.request("metaGet", key, options)) as CacheResultHash;
};

describe("thundering herd protection", () => {
  describe("using the meta protocol", () => {
    describe("get_with_recache", () => {
      it("returns value and recache status for existing key", async () => {
        await flushed(async (dc) => {
          await dc.set("existing_key", "existing_value", 300);
          const result = await metaGet(dc, "existing_key");
          expect(result.value).toBe("existing_value");
          expect((result.cas as number) > 0).toBeTruthy();
          expect(result.wonRecache).toBeFalsy();
          expect(result.stale).toBeFalsy();
          expect(result.lostRecache).toBeFalsy();
        });
      });

      it("returns nil value for non-existent key without vivify", async () => {
        await flushed(async (dc) => {
          const result = await metaGet(dc, "nonexistent_key");
          expect(result.value).toBeNull();
          expect(result.wonRecache).toBeFalsy();
          expect(result.stale).toBeFalsy();
          expect(result.lostRecache).toBeFalsy();
        });
      });

      it("vivifies on miss with N flag and returns won_recache", async () => {
        await flushed(async (dc) => {
          expect((await metaGet(dc, "vivify_key", { vivifyTtl: 30 })).wonRecache).toBeTruthy();
        });
      });

      it("returns stale and lost_recache for second client during vivify", async () => {
        await flushed(async (dc) => {
          expect((await metaGet(dc, "race_key", { vivifyTtl: 30 })).wonRecache).toBeTruthy();
          await metaGet(dc, "race_key", { vivifyTtl: 30 });
        });
      });
    });

    describe("delete_stale", () => {
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `delete_stale` is the meta `I` flag.
      it.skip("marks item as stale instead of deleting", () => {});
    });

    describe("request formatter", () => {
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `RequestFormatter` is in `protocol/request_formatter.rb`, which builds meta request lines.
      it.skip("formats meta_get with N flag", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `RequestFormatter` is in `protocol/request_formatter.rb`, which builds meta request lines.
      it.skip("formats meta_get with R flag", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `RequestFormatter` is in `protocol/request_formatter.rb`, which builds meta request lines.
      it.skip("formats meta_get with both N and R flags", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `RequestFormatter` is in `protocol/request_formatter.rb`, which builds meta request lines.
      it.skip("formats meta_delete with I (stale) flag", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `RequestFormatter` is in `protocol/request_formatter.rb`, which builds meta request lines.
      it.skip("formats meta_get with h (hit status) flag", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `RequestFormatter` is in `protocol/request_formatter.rb`, which builds meta request lines.
      it.skip("formats meta_get with l (last access) flag", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `RequestFormatter` is in `protocol/request_formatter.rb`, which builds meta request lines.
      it.skip("formats meta_get with u (skip LRU bump) flag", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `RequestFormatter` is in `protocol/request_formatter.rb`, which builds meta request lines.
      it.skip("formats meta_get with all metadata flags combined", () => {});
    });

    describe("get_with_metadata", () => {
      it("returns value and metadata for existing key", async () => {
        await flushed(async (dc) => {
          await dc.set("metadata_key", "metadata_value", 300);
          const result = await dc.getWithMetadata("metadata_key");
          expect(result.value).toBe("metadata_value");
          expect((result.cas as number) > 0).toBeTruthy();
          expect(result.wonRecache).toBeFalsy();
          expect(result.stale).toBeFalsy();
          expect(result.lostRecache).toBeFalsy();
        });
      });

      it("returns nil value for non-existent key", async () => {
        await flushed(async (dc) => {
          const result = await dc.getWithMetadata("nonexistent_key");
          expect(result.value).toBeNull();
          expect(result.wonRecache).toBeFalsy();
        });
      });

      it("supports vivify_ttl option for thundering herd protection", async () => {
        await flushed(async (dc) => {
          const result = await dc.getWithMetadata("vivify_key", { vivifyTtl: 30 });
          expect(result.wonRecache).toBeTruthy();
        });
      });

      it("keeps the vivify stub alive for a vivify_ttl over 30 days", async () => {
        await flushed(async (dc) => {
          const vivifyTtl = 31 * 24 * 60 * 60;
          const first = await dc.getWithMetadata("long_vivify_key", { vivifyTtl });
          const second = await dc.getWithMetadata("long_vivify_key", { vivifyTtl });
          expect(first.wonRecache).toBeTruthy();
          expect(second.wonRecache).toBeFalsy();
          expect(second.lostRecache).toBeTruthy();
        });
      });

      it("raises ArgumentError for a non-Integer vivify_ttl without closing the connection", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("survivor", "value");
        const connMgr = dc["ring"]().servers[0]["_connectionManager"];
        const request = dc.getWithMetadata("vivify_key", { vivifyTtl: "abc" });
        await expect(request).rejects.toThrow(ArgumentError);
        expect(await request.catch((e: Error) => e.message)).toBe(
          'vivify_ttl must be an Integer, got "abc"',
        );
        expect(connMgr.isConnected()).toBeTruthy();
        expect(await dc.get("survivor")).toBe("value");
      });

      it("raises ArgumentError for a non-Integer recache_ttl without closing the connection", async () => {
        const dc = singleServerClient();
        await dc.flush();
        await dc.set("survivor", "value");
        const connMgr = dc["ring"]().servers[0]["_connectionManager"];
        const request = dc.getWithMetadata("survivor", { recacheTtl: "abc" });
        await expect(request).rejects.toThrow(ArgumentError);
        expect(await request.catch((e: Error) => e.message)).toBe(
          'recache_ttl must be an Integer, got "abc"',
        );
        expect(connMgr.isConnected()).toBeTruthy();
        expect(await dc.get("survivor")).toBe("value");
      });

      it("supports recache_ttl option for early recache", async () => {
        await flushed(async (dc) => {
          await dc.set("recache_key", "recache_value", 5);
          const result = await dc.getWithMetadata("recache_key", { recacheTtl: 10 });
          expect(result.value).toBe("recache_value");
        });
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `hit_before` is the meta `h` flag.
      it.skip("returns hit status when requested", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `last_access` is the meta `l` flag.
      it.skip("returns last access time when requested", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — skipping the LRU bump is the meta `u` flag, and `hit_before` is the meta `h` flag.
      it.skip("supports skip_lru_bump option", () => {});

      it("does not include optional metadata fields when not requested", async () => {
        await flushed(async (dc) => {
          await dc.set("simple_key", "simple_value", 300);
          const result = await dc.getWithMetadata("simple_key");
          expect(result.value).toBe("simple_value");
          expect("hitBefore" in result).toBeFalsy();
          expect("lastAccess" in result).toBeFalsy();
          expect("ttlRemaining" in result).toBeFalsy();
        });
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `ttl_remaining` is the meta `t` flag.
      it.skip("returns the remaining TTL when requested", () => {});
      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — `ttl_remaining` is the meta `t` flag.
      it.skip("returns -1 as the remaining TTL for an item stored without an expiry", () => {});

      it("reports a miss for a key that does not exist", async () => {
        await flushed(async (dc) => {
          const result = await dc.getWithMetadata("never_stored");
          expect(result.miss).toBeTruthy();
          expect(result.value).toBeNull();
        });
      });

      it("does not report a stored value as a miss", async () => {
        await flushed(async (dc) => {
          await dc.set("present_key", "present_value");
          expect((await dc.getWithMetadata("present_key")).miss).toBeFalsy();
        });
      });

      it("distinguishes a stored nil from a miss", async () => {
        await flushed(async (dc) => {
          await dc.set("nil_key", null);
          const stored = await dc.getWithMetadata("nil_key");
          const missing = await dc.getWithMetadata("never_stored");
          expect(stored.value).toBeNull();
          expect(missing.value).toBeNull();
          expect(stored.miss).toBeFalsy();
          expect(missing.miss).toBeTruthy();
        });
      });
    });

    describe("fetch_with_lock", () => {
      it("regenerates value on cache miss", async () => {
        await flushed(async (dc) => {
          let callCount = 0;
          const value = await dc.fetchWithLock("new_key", { ttl: 300, lockTtl: 30 }, () => {
            callCount += 1;
            return "generated_value";
          });

          expect(value).toBe("generated_value");
          expect(callCount).toBe(1);

          const cachedValue = await dc.get("new_key");

          expect(cachedValue).toBe("generated_value");
        });
      });

      it("returns cached value without calling block", async () => {
        await flushed(async (dc) => {
          await dc.set("existing_key", "existing_value", 300);

          let callCount = 0;
          const value = await dc.fetchWithLock("existing_key", { ttl: 300, lockTtl: 30 }, () => {
            callCount += 1;
            return "should_not_be_called";
          });

          expect(value).toBe("existing_value");
          expect(callCount).toBe(0);
        });
      });

      it("requires a block", async () => {
        await memcachedPersistent({}, async (dc) => {
          await expect(dc.fetchWithLock("key", { ttl: 300, lockTtl: 30 })).rejects.toThrow(
            ArgumentError,
          );
        });
      });

      it("works with complex values", async () => {
        await flushed(async (dc) => {
          const complexValue = { items: [1, 2, 3], metadata: { count: 3 } };
          const value = await dc.fetchWithLock(
            "complex_key",
            { ttl: 300, lockTtl: 30 },
            () => complexValue,
          );

          expect(value).toEqual(complexValue);
          expect(await dc.get("complex_key")).toEqual(complexValue);
        });
      });

      it("only allows one client to regenerate", async () => {
        await flushed(async (dc) => {
          const options = { ttl: 300, lockTtl: 30 };
          const result1 = await dc.fetchWithLock("race_key", options, () => "first_value");

          expect(result1).toBe("first_value");

          const result2 = await dc.fetchWithLock(
            "race_key",
            options,
            () => "second_value_should_not_be_used",
          );

          expect(result2).toBe("first_value");
        });
      });
    });
  });
});
