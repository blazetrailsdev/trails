import { describe, expect, it } from "vitest";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { MemoryStore } from "../../lib/cache/memory-store.js";

const relation = {
  cacheKey: async () => "projects/query-abc",
  cacheVersion: async () => "2-20261025",
};

describe("Store async cache keys", () => {
  it("awaits a cache key and version nested in an array name", async () => {
    const cache = new MemoryStore();
    await cache.write(["views", ["post/1", relation]], "fragment");
    expect(await cache.read("views/post/1/projects/query-abc", { version: "2-20261025" })).toBe(
      "fragment",
    );
    expect(await cache.read(["views", ["post/1", relation]])).toBe("fragment");
    expect(await cache.read("views/post/1/projects/query-abc", { version: "1" })).toBeNull();
  });
});

describe("a cache key with a Symbol", () => {
  it("is expanded by its name", async () => {
    const [kind, draft] = [Symbol.for("kind"), Symbol.for("draft")];
    const store = new MemoryStore({ namespace: Symbol.for("app") as never });
    for (const key of [{ kind: draft }, new Hash().set(kind, draft)]) {
      await store.write(key as never, 1);
      expect(await store.read(["kind=draft"] as never)).toBe(1);
      await store.clear();
    }
  });
});
