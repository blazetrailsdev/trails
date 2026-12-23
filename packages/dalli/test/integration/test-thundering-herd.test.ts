import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { describe, expect, it } from "vitest";
import { memcachedPersistent } from "../helper.js";

describe("thundering herd protection", () => {
  describe("using the meta protocol", () => {
    describe("get_with_metadata", () => {
      it("supports vivify_ttl option for thundering herd protection", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const result = await dc.getWithMetadata("vivify_key", { vivifyTtl: 30 });

          expect(result.wonRecache).toBeTruthy();
        });
      });

      it("keeps the vivify stub alive for a vivify_ttl over 30 days", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

          const vivifyTtl = 31 * 24 * 60 * 60;
          const first = await dc.getWithMetadata("long_vivify_key", { vivifyTtl });
          const second = await dc.getWithMetadata("long_vivify_key", { vivifyTtl });

          expect(first.wonRecache).toBeTruthy();
          expect(second.wonRecache).toBeFalsy();
          expect(second.lostRecache).toBeTruthy();
        });
      });
    });

    describe("fetch_with_lock", () => {
      it("regenerates value on cache miss", async () => {
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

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
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();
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
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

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
        await memcachedPersistent({}, async (dc) => {
          await dc.flush();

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
