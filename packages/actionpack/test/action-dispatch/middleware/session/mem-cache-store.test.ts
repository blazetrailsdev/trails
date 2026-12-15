import { describe, expect, it } from "vitest";
import { MemoryStore } from "@blazetrails/activesupport";
import { CacheStore } from "../../../../lib/action-dispatch/middleware/session/cache-store.js";
import { MemCacheStore } from "../../../../lib/action-dispatch/middleware/session/mem-cache-store.js";
import { SessionId } from "@blazetrails/rack-session";

describe("ActionDispatch::Session::MemCacheStore", () => {
  it("aliases :expires to :expire_after", async () => {
    const cache = new MemoryStore();
    const store = new MemCacheStore(undefined, { cache, expires: 600 });
    expect(store.options.expireAfter).toBe(600);
  });

  it("keeps :expire_after when both are given", async () => {
    const cache = new MemoryStore();
    const store = new MemCacheStore(undefined, {
      cache,
      expires: 600,
      expireAfter: 900,
    });
    expect(store.options.expireAfter).toBe(900);
  });

  it("inherits CacheStore session behavior", async () => {
    const cache = new MemoryStore();
    const store = new MemCacheStore(undefined, { cache });
    const [sid, session] = await store.findSession(
      { getHeader: () => null, setHeader: () => null },
      null,
    );
    expect(sid).toBeInstanceOf(SessionId);
    expect(session).toEqual({});
  });

  it("requires a cache option", async () => {
    expect(() => new MemCacheStore(undefined, {})).toThrow(/cache/);
  });

  it("registers mixin methods as own properties on the prototype", async () => {
    const proto = MemCacheStore.prototype;
    const ownNames = [
      "initializeSid",
      "makeRequest",
      "staleSessionCheckBang",
      "prepareSession",
      "isLoadedSession",
      "generateSid",
    ];
    for (const name of ownNames) {
      expect(name in proto).toBe(true);
      expect((proto as any)[name]).toBe((CacheStore.prototype as any)[name]);
    }
  });

  it("keeps generateSid returning SessionId after mixin inclusion", async () => {
    const cache = new MemoryStore();
    const store = new MemCacheStore(undefined, { cache });
    expect(await store.generateSid()).toBeInstanceOf(SessionId);
  });
});
