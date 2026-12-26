import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { CacheResult } from "../../lib/cache-result.js";
import { memcachedPersistent } from "../helper.js";

describe("CacheResult adapter methods", () => {
  describe("using the meta protocol", () => {
    describe("#get_with_metadata_result", () => {
      it("returns a CacheResult for a hit", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("a", "val_a");

          const result = await dc.getWithMetadataResult("a");

          expect(result).toBeInstanceOf(CacheResult);
          expect(result.value).toBe("val_a");
          expect(result.isHit()).toBeTruthy();
          expect(result.isMiss()).toBeFalsy();
        });
      });

      it("returns a CacheResult for a miss", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const result = await dc.getWithMetadataResult("absent");

          expect(result.isMiss()).toBeTruthy();
          expect(result.isHit()).toBeFalsy();
          expect(result.value).toBeNull();
        });
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — only the meta `h`, `l` and `t` flags report these values.
      it.skip("passes through return_hit_status/return_last_access/return_ttl_remaining", () => {});

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
      it.skip("reports a tombstoned item as stale rather than missing", () => {});
    });

    describe("#get_multi_with_metadata_result", () => {
      it("returns a Hash of CacheResult for the keys found", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("a", "val_a");
          await dc.set("b", "val_b");

          const results = await dc.getMultiWithMetadataResult(["a", "b", "absent"]);

          expect([...results.keys()].sort()).toEqual(["a", "b"]);
          expect(results.get("a")).toBeInstanceOf(CacheResult);
          expect(results.get("a")!.value).toBe("val_a");
          expect(results.has("absent")).toBeFalsy();
        });
      });

      // PERMANENT-SKIP: docs/porting/out-of-scope.md, "dalli's wire layer is memjs" — a tombstone is the meta `I` flag.
      it.skip("reports a tombstoned item as stale rather than missing", () => {});

      it("returns an empty hash for no keys", async () => {
        await memcachedPersistent({}, async (dc) => {
          expect(await dc.getMultiWithMetadataResult([])).toBeEmpty();
        });
      });

      it("forwards req_options to #get_multi_with_metadata", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
          await dc.set("a", "va");

          const results = await dc.getMultiWithMetadataResult("a", {
            reqOptions: { pToken: "pod1" },
          });

          expect([...results.keys()]).toEqual(["a"]);
          expect(results.get("a")!.value).toBe("va");

          await expect(
            dc.getMultiWithMetadataResult("a", { reqOptions: { pToken: "pod1\r\nflush_all" } }),
          ).rejects.toThrow(ArgumentError);
        });
      });
    });
  });
});
