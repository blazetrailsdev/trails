import "./helper.js";
import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { CacheResult } from "../lib/cache-result.js";

describe("Dalli::CacheResult", () => {
  describe("a hit", () => {
    const result = () =>
      new CacheResult({
        value: "v",
        cas: 42,
        miss: false,
        stale: false,
        wonRecache: false,
        lostRecache: false,
      });

    it("exposes value and cas", () => {
      expect(result().value).toBe("v");
      expect(result().cas).toBe(42);
    });

    it("is a hit, not a miss", () => {
      expect(result().isMiss()).toBeFalsy();
      expect(result().isHit()).toBeTruthy();
    });

    it("is not stale", () => {
      expect(result().isStale()).toBeFalsy();
    });

    it("did not win or lose a recache race", () => {
      expect(result().isWonRecache()).toBeFalsy();
      expect(result().isLostRecache()).toBeFalsy();
    });

    it("has no hit-status/last-access/ttl-remaining metadata unless requested", () => {
      expect(result().hitBefore).toBeNull();
      expect(result().lastAccess).toBeNull();
      expect(result().ttlRemaining).toBeNull();
    });

    it("is frozen", () => {
      expect(Object.isFrozen(result())).toBeTruthy();
    });
  });

  describe("a miss", () => {
    const result = () => new CacheResult({ value: null, cas: 0, miss: true, stale: false });

    it("is a miss, not a hit", () => {
      expect(result().isMiss()).toBeTruthy();
      expect(result().isHit()).toBeFalsy();
    });

    it("has a nil value", () => {
      expect(result().value).toBeNull();
    });
  });

  describe("a tombstoned (stale) item", () => {
    const result = () => new CacheResult({ value: "original", cas: 7, miss: false, stale: true });

    it("is stale but not a miss", () => {
      expect(result().isStale()).toBeTruthy();
      expect(result().isMiss()).toBeFalsy();
      expect(result().isHit()).toBeTruthy();
    });

    it("still exposes the last-known value", () => {
      expect(result().value).toBe("original");
    });
  });

  describe("thundering-herd metadata", () => {
    it("exposes won_recache", () => {
      const result = new CacheResult({
        value: "v",
        cas: 1,
        miss: false,
        stale: false,
        wonRecache: true,
      });

      expect(result.isWonRecache()).toBeTruthy();
      expect(result.isLostRecache()).toBeFalsy();
    });

    it("exposes lost_recache", () => {
      const result = new CacheResult({
        value: "v",
        cas: 1,
        miss: false,
        stale: false,
        lostRecache: true,
      });

      expect(result.isLostRecache()).toBeTruthy();
      expect(result.isWonRecache()).toBeFalsy();
    });
  });

  describe("optional metadata", () => {
    it("passes through hit_before, last_access, and ttl_remaining when present", () => {
      const result = new CacheResult({
        value: "v",
        cas: 1,
        miss: false,
        stale: false,
        hitBefore: true,
        lastAccess: 42,
        ttlRemaining: 100,
      });

      expect(result.hitBefore).toBeTruthy();
      expect(result.lastAccess).toBe(42);
      expect(result.ttlRemaining).toBe(100);
    });
  });

  describe("invariant enforcement", () => {
    it("rejects a result that is both a miss and stale", () => {
      const build = () => new CacheResult({ value: null, cas: 0, miss: true, stale: true });
      expect(build).toThrow(ArgumentError);
      let error: Error | null = null;
      try {
        build();
      } catch (e) {
        error = e as Error;
      }

      expect(error!.message).toBe("a result cannot be both a miss and stale");
    });
  });

  describe("defaults", () => {
    it("treats miss, stale, won_recache, and lost_recache as false when absent from the hash", () => {
      const result = new CacheResult({ value: "v", cas: 1 });

      expect(result.isMiss()).toBeFalsy();
      expect(result.isStale()).toBeFalsy();
      expect(result.isWonRecache()).toBeFalsy();
      expect(result.isLostRecache()).toBeFalsy();
    });
  });
});
