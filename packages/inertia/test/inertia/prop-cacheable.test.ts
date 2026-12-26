import { describe, expect, it, vi } from "vitest";
import "../test-helper.js";
import { DeferProp, InertiaRails, RawJson } from "../../lib/index.js";
import { ActiveSupportJSON, MemoryStore, seconds } from "@blazetrails/activesupport";
import { travel } from "@blazetrails/activesupport/testing/time-helpers";
import { mimicController } from "../support/shared-examples.js";

describe("InertiaRails::PropCacheable", () => {
  describe("#cached?", () => {
    it("defaults to false", () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      const propClass = DeferProp;
      const prop = new propClass(() => "value");
      expect(prop.isCached()).toBe(false);
    });

    it("returns true when cache is set with a string key", () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      const propClass = DeferProp;
      const prop = new propClass({ cache: "my_key" }, () => "value");
      expect(prop.isCached()).toBe(true);
    });

    it("returns true when cache is set with a hash key", () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      const propClass = DeferProp;
      const prop = new propClass({ cache: { key: "my_key", expiresIn: 5 } }, () => "value");
      expect(prop.isCached()).toBe(true);
    });

    it("raises ArgumentError when cache is a hash without :key", () => {
      const cacheStore = new MemoryStore();
      vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
      const propClass = DeferProp;
      expect(() => {
        new propClass({ cache: { expiresIn: 5 } }, () => "value");
      }).toThrow(/requires a :key/);
    });
  });

  describe("#call", () => {
    describe("without cache", () => {
      it("evaluates the block normally", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
        const propClass = DeferProp;
        const prop = new propClass(() => "computed");
        const controller = mimicController();
        expect(await prop.call(controller)).toBe("computed");
      });
    });

    describe("with cache: string key", () => {
      it("evaluates block on cache miss, caches, and returns RawJson", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
        let callCount = 0;
        const propClass = DeferProp;
        const prop = new propClass({ cache: "test_key" }, () => {
          callCount += 1;
          return { items: [1, 2, 3] };
        });
        const controller = mimicController();
        const result = await prop.call(controller);
        expect(result).toBeInstanceOf(RawJson);
        expect(ActiveSupportJSON.encode(result)).toEqual(JSON.stringify({ items: [1, 2, 3] }));
        expect(callCount).toBe(1);
        expect(await cacheStore.read("inertia_rails/@2/test_key")).toEqual(
          JSON.stringify({ items: [1, 2, 3] }),
        );
      });

      it("returns RawJson on cache hit without evaluating block", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
        await cacheStore.write("inertia_rails/@2/test_key", '{"items":[1,2,3]}');
        let callCount = 0;
        const propClass = DeferProp;
        const prop = new propClass({ cache: "test_key" }, () => {
          callCount += 1;
          return "should not run";
        });
        const controller = mimicController();
        const result = await prop.call(controller);
        expect(result).toBeInstanceOf(RawJson);
        expect(ActiveSupportJSON.encode(result)).toBe('{"items":[1,2,3]}');
        expect(callCount).toBe(0);
      });
    });

    describe("with cache: array key", () => {
      it("derives cache key from array", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
        const propClass = DeferProp;
        const prop = new propClass({ cache: ["stats", "user_1"] }, () => ({ count: 42 }));
        const controller = mimicController();
        await prop.call(controller);
        expect(await cacheStore.read("inertia_rails/@2/stats/user_1")).toEqual(
          JSON.stringify({ count: 42 }),
        );
      });
    });

    describe("with cache: hash (extended format)", () => {
      it("extracts key and passes options to cache store", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
        const propClass = DeferProp;
        const prop = new propClass(
          { cache: { key: "test_key", expiresIn: seconds(1) } },
          () => "value",
        );
        const controller = mimicController();
        await prop.call(controller);
        expect(await cacheStore.read("inertia_rails/@2/test_key")).toBe('"value"');
        travel(seconds(2));
        expect(await cacheStore.read("inertia_rails/@2/test_key")).toBeNull();
      });
    });

    describe("with cache: AR-like object", () => {
      it("derives key from cache_key_with_version", async () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
        const arObject = new (class {
          cacheKeyWithVersion() {
            return "users/1-20260410";
          }
        })();
        const propClass = DeferProp;
        const prop = new propClass({ cache: arObject }, () => ({ name: "Bob" }));
        const controller = mimicController();
        await prop.call(controller);
        expect(await cacheStore.read("inertia_rails/@2/users/1-20260410")).toEqual(
          JSON.stringify({ name: "Bob" }),
        );
      });
    });

    describe("cache does not interfere with other prop options", () => {
      it("preserves group option on DeferProp", () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
        const propClass = DeferProp;
        const prop = new propClass({ cache: "key", group: "sidebar" }, () => "value");
        expect(prop.group).toBe("sidebar");
        expect(prop.isCached()).toBe(true);
      });

      it("preserves once option on DeferProp", () => {
        const cacheStore = new MemoryStore();
        vi.spyOn(InertiaRails as any, "cacheStore").mockReturnValue(cacheStore);
        const propClass = DeferProp;
        const prop = new propClass({ cache: "key", once: true }, () => "value");
        expect(prop.isOnce()).toBe(true);
        expect(prop.isCached()).toBe(true);
      });
    });
  });
});
