import { describe, expect, it } from "vitest";
import { MemoryStore } from "@blazetrails/activesupport";
import { CacheStore } from "../../../../lib/action-dispatch/middleware/session/cache-store.js";
import { SessionId } from "@blazetrails/rack-session";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { Session } from "../../../../lib/action-dispatch/request/session.js";

const opts = (o: Record<string, unknown> = {}) => new Session.Options(null, o);

function makeStore(opts: { expireAfter?: number } = {}): {
  store: CacheStore;
  cache: MemoryStore;
} {
  const cache = new MemoryStore();
  const store = new CacheStore(undefined, { cache, ...opts });
  return { store, cache };
}

function req() {
  const headers = new Map<string, unknown>();
  return {
    getHeader: (k: string) => headers.get(k),
    setHeader: (k: string, v: unknown) => headers.set(k, v),
  };
}

describe("ActionDispatch::Session::CacheStore", () => {
  it("defaults expireAfter to the cache's expiresIn before the store copies its options", () => {
    const cache = new MemoryStore({ expiresIn: 300 });
    const store = new CacheStore(undefined, { cache });
    expect(hashAref(store.defaultOptions, "expireAfter")).toBe(300);
  });

  it("requires a cache option", async () => {
    expect(() => new CacheStore(undefined, {})).toThrow(/cache/);
  });

  describe("findSession", () => {
    it("returns a new sid and empty hash when sid is null", async () => {
      const { store } = makeStore();
      const [sid, session] = await store.findSession(req(), null);
      expect(sid).toBeInstanceOf(SessionId);
      expect(sid.publicId).toMatch(/^[0-9a-f]{32}$/);
      expect(sid.privateId).toMatch(/^2::[0-9a-f]{64}$/);
      expect(session).toEqual({});
    });

    it("returns the stored session when found by privateId", async () => {
      const { store, cache } = makeStore();
      const sid = new SessionId("a".repeat(32));
      await cache.write(`_session_id:${sid.privateId}`, { user: 1 });
      const [returned, session] = await store.findSession(req(), sid);
      expect(returned).toBe(sid);
      expect(session).toEqual({ user: 1 });
    });

    it("falls back to publicId lookup", async () => {
      const { store, cache } = makeStore();
      const sid = new SessionId("b".repeat(32));
      await cache.write(`_session_id:${sid.publicId}`, { user: 2 });
      const [, session] = await store.findSession(req(), sid);
      expect(session).toEqual({ user: 2 });
    });

    it("returns new sid when stored session is missing", async () => {
      const { store } = makeStore();
      const sid = new SessionId("c".repeat(32));
      const [returned, session] = await store.findSession(req(), sid);
      expect(returned).not.toBe(sid);
      expect(session).toEqual({});
    });
  });

  describe("writeSession", () => {
    it("writes session under the privateId key", async () => {
      const { store, cache } = makeStore();
      const sid = new SessionId("d".repeat(32));
      await store.writeSession(req(), sid, { user: 3 }, opts({ expireAfter: 60 }));
      expect(await cache.read(`_session_id:${sid.privateId}`)).toEqual({ user: 3 });
    });

    it("deletes the cache entry when session is null", async () => {
      const { store, cache } = makeStore();
      const sid = new SessionId("e".repeat(32));
      await cache.write(`_session_id:${sid.privateId}`, { user: 4 });
      await store.writeSession(req(), sid, null, opts());
      expect(await cache.read(`_session_id:${sid.privateId}`)).toBeNull();
    });
  });

  describe("deleteSession", () => {
    it("removes both privateId and publicId entries and returns a fresh sid", async () => {
      const { store, cache } = makeStore();
      const sid = new SessionId("f".repeat(32));
      await cache.write(`_session_id:${sid.privateId}`, { user: 5 });
      await cache.write(`_session_id:${sid.publicId}`, { user: 5 });
      const fresh = await store.deleteSession({}, sid, opts());
      expect(await cache.read(`_session_id:${sid.privateId}`)).toBeNull();
      expect(await cache.read(`_session_id:${sid.publicId}`)).toBeNull();
      expect(fresh!.publicId).not.toBe(sid.publicId);
    });
  });
});
