import { describe, it, expect } from "vitest";
import { expandCacheKey } from "../../lib/cache.js";
import { Entry } from "../../lib/cache/entry.js";
import { MemoryStore } from "../../lib/cache/memory-store.js";
import { assertNil } from "../../lib/testing/assertions.js";
import { setEnv, env } from "@blazetrails/ruby-compat/process-adapter";

function withEnv(kv: Record<string, string>, fn: () => void) {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(kv)) {
    saved[k] = env[k];
    setEnv(k, v);
  }
  try {
    fn();
  } finally {
    for (const k of Object.keys(kv)) {
      setEnv(k, saved[k]);
    }
  }
}

describe("CacheKeyTest", () => {
  it("entry legacy optional ivars", () => {
    class LegacyEntry extends Entry {
      constructor(value: unknown) {
        super(value);
      }
    }
    const entry = new LegacyEntry("foo");
    expect(entry.value).toBe("foo");
  });

  it("expand cache key", () => {
    expect(expandCacheKey([1, "2", true])).toBe("1/2/true");
    expect(expandCacheKey([1, "2", true], "name")).toBe("name/1/2/true");
  });

  it("expand cache key with trails cache id", () => {
    withEnv({ TRAILS_CACHE_ID: "c99" }, () => {
      expect(expandCacheKey("foo")).toBe("c99/foo");
      expect(expandCacheKey(["foo"])).toBe("c99/foo");
      expect(expandCacheKey(["foo", "bar"])).toBe("c99/foo/bar");
      expect(expandCacheKey("foo", "nm")).toBe("nm/c99/foo");
      expect(expandCacheKey(["foo"], "nm")).toBe("nm/c99/foo");
      expect(expandCacheKey(["foo", "bar"], "nm")).toBe("nm/c99/foo/bar");
    });
  });

  it("expand cache key with trails app version", () => {
    withEnv({ TRAILS_APP_VERSION: "rails3" }, () => {
      expect(expandCacheKey("foo")).toBe("rails3/foo");
    });
  });

  it("expand cache key trails cache id should win over trails app version", () => {
    withEnv({ TRAILS_CACHE_ID: "c99", TRAILS_APP_VERSION: "rails3" }, () => {
      expect(expandCacheKey("foo")).toBe("c99/foo");
    });
  });

  it("expand cache key respond to cache key", () => {
    const key = Object.assign("foo", {
      cacheKey() {
        return "foo_key";
      },
    });
    expect(expandCacheKey(key)).toBe("foo_key");
  });

  it("expand cache key array with something that responds to cache key", () => {
    const key = Object.assign("foo", {
      cacheKey() {
        return "foo_key";
      },
    });
    expect(expandCacheKey([key])).toBe("foo_key");
  });

  it("expand cache key of nil", () => {
    expect(expandCacheKey(null)).toBe("");
  });

  it("expand cache key of false", () => {
    expect(expandCacheKey(false)).toBe("false");
  });

  it("expand cache key of true", () => {
    expect(expandCacheKey(true)).toBe("true");
  });

  it("expand cache key of array like object", () => {
    expect(expandCacheKey(["foo", "bar", "baz"].values())).toBe("foo/bar/baz");
  });

  it("set and get namespace", () => {
    const cache = new MemoryStore();
    assertNil(cache.namespace);
    cache.namespace = "test";
    expect(cache.namespace).toBe("test");

    cache.namespace = "test2";
    expect(cache.namespace).toBe("test2");
  });

  it("expand cache key prefers cache key with version over cache key", () => {
    const key = {
      cacheKeyWithVersion() {
        return "versioned_key";
      },
      cacheKey() {
        return "plain_key";
      },
    };
    expect(expandCacheKey(key)).toBe("versioned_key");
  });
});
