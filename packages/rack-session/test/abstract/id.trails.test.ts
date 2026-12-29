import { hashAref } from "@blazetrails/ruby-compat/hash";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { RACK_SESSION, RACK_SESSION_OPTIONS, Raw } from "@blazetrails/rack";
import { StringIO } from "@blazetrails/ruby-compat";
import { Request } from "@blazetrails/rack";
import { setVerbose } from "@blazetrails/ruby-compat";
import { afterEach, describe, expect, it } from "vitest";

import type { PersistedRequest, PersistedSession } from "../../lib/index.js";
import {
  DEFAULT_OPTIONS,
  Persisted,
  PersistedSecure,
  SecureSessionHash,
  SessionHash,
  SessionId,
} from "../../lib/index.js";

function stubRequest(): PersistedRequest {
  return {
    env: {},
    cookies: {},
    params: {},
    getHeader: () => undefined as unknown as PersistedSession,
    setHeader: () => {},
    fetchHeader: <T>(key: string, block: (key: string) => T) => block(key),
    sessionOptions: {},
  };
}

function stubStore(
  id: unknown = "id",
  session: Record<string, unknown> = { foo: ":bar", baz: ":qux", x: { y: 1 } },
): Persisted {
  return {
    loadSession: () => [id, session],
    sessionExists: () => true,
  } as unknown as Persisted;
}

describe("Rack::Session::SessionId", () => {
  it("private_id is versioned and hashed", async () => {
    const sid = new SessionId("a".repeat(32));
    expect(sid.privateId).toMatch(/^2::[0-9a-f]{64}$/);
  });

  it("cookie_value and to_s answer the public id", async () => {
    const sid = new SessionId("abc");
    expect(sid.cookieValue).toBe("abc");
    expect(String(sid)).toBe("abc");
  });

  it("empty? is always false", async () => {
    expect(new SessionId("").isEmpty()).toBe(false);
  });
});

describe("Rack::Session::Abstract::Persisted", () => {
  it("deletes key, cookie_only and same_site out of the default options", async () => {
    const store = new Persisted(undefined, { key: "_sid", sameSite: ":lax" });
    expect(store.key).toBe("_sid");
    expect(store.sameSite).toBe(":lax");
    expect(store.defaultOptions).not.toHaveProperty("key");
    expect(store.defaultOptions).not.toHaveProperty("cookieOnly");
    expect(store.defaultOptions).not.toHaveProperty("sameSite");
    expect(store.defaultOptions.path).toBe(DEFAULT_OPTIONS.path);
  });

  it("prepare_session merges a session_was whose to_hash is async", async () => {
    const req = new Request({ [RACK_SESSION]: { toHash: async () => ({ a: 1 }) } });
    const store = Object.assign(new Persisted(), { findSession: () => ["id", {}] });
    await store.prepareSession(req as PersistedRequest);
    expect((req.getHeader(RACK_SESSION) as SessionHash).toHash()).toEqual({ a: 1 });
  });

  it("find_session is not implemented", async () => {
    expect(() => new Persisted()["findSession"](stubRequest(), null)).toThrow(
      "#find_session not implemented.",
    );
  });
});

describe("Rack::Session::Abstract::PersistedSecure", () => {
  it("generate_sid wraps the hex sid in a SessionId", async () => {
    const sid = new PersistedSecure()["generateSid"]();
    expect(sid).toBeInstanceOf(SessionId);
    expect(sid.publicId).toMatch(/^[0-9a-f]{64}$/);
  });

  it("generate_sid takes the rand arm when :secure_random is false", async () => {
    const store = new PersistedSecure(undefined, { secureRandom: false });
    expect(store["generateSid"]().publicId).toMatch(/^[0-9a-f]{32}$/);
  });

  it("extract_session_id answers the falsy public id itself", async () => {
    const store = new PersistedSecure(undefined, { cookieOnly: true });
    expect(store.extractSessionId(stubRequest())).toBeNull();
  });

  it("cookie_value reads cookie_value off the written data", async () => {
    const sid = new SessionId("xyz");
    expect(new PersistedSecure().cookieValue(sid)).toBe("xyz");
  });
});

describe("Rack::Session::Abstract::SessionHash", () => {
  function sessionHash(session: Record<string, unknown> = { foo: ":bar" }): SessionHash {
    return new SessionHash(stubStore("id", session), null);
  }

  it("fetch answers a stored null rather than the default", async () => {
    expect(sessionHash({ foo: null }).fetch("foo", ":default")).toBeNull();
  });

  it("fetch reads an explicitly passed undefined default as a default, not an omission", async () => {
    expect(sessionHash().fetch("unknown", undefined)).toBeUndefined();
  });

  it("delete answers the removed value, and null for a key it does not hold", async () => {
    const session = new SessionHash(stubStore(), stubRequest());
    expect(session.delete("foo")).toBe(":bar");
    expect(session.delete("foo")).toBeNull();
  });

  it("inspect renders the not-yet-loaded form until the store is read", async () => {
    const hash = sessionHash();
    expect(hash.inspect()).toMatch(
      /^#<Rack::Session::Abstract::SessionHash:0x[0-9a-f]+ not yet loaded>$/,
    );
    hash.loadBang();
    expect(hash.inspect()).toBe('{"foo"=>:bar}');
  });

  it("id memoizes the seat, so a null extracted id is asked for once", async () => {
    let calls = 0;
    const store = {
      extractSessionId: () => {
        calls += 1;
        return null;
      },
    } as unknown as Persisted;
    const hash = new SessionHash(store, null);
    expect(hash.id()).toBeNull();
    expect(hash.id()).toBeNull();
    expect(calls).toBe(1);
  });
});

describe("Rack::Session::Abstract::Persisted", () => {
  it("session_class answers SessionHash, and SecureSessionHash on PersistedSecure", async () => {
    expect(new Persisted().sessionClass()).toBe(SessionHash);
    expect(new PersistedSecure().sessionClass()).toBe(SecureSessionHash);
    expect(PersistedSecure.SecureSessionHash).toBe(SecureSessionHash);
  });
});

describe("Rack::Session::Abstract::PersistedSecure::SecureSessionHash", () => {
  it("inspect names the subclass's own full constant path", async () => {
    const hash = new SecureSessionHash(stubStore(), null);
    expect(hash.inspect()).toMatch(
      /^#<Rack::Session::Abstract::PersistedSecure::SecureSessionHash:0x[0-9a-f]+ not yet loaded>$/,
    );
  });
});

describe("Rack::Session::Abstract::Persisted#call", () => {
  class TestStore extends Persisted {
    written: Array<[unknown, Record<string, unknown>]> = [];

    override findSession(): [unknown, Record<string, unknown>] {
      return ["sid", { counter: 1 }];
    }

    override async writeSession(
      _req: PersistedRequest,
      sid: unknown,
      session: Record<string, unknown>,
    ): Promise<unknown> {
      this.written.push([sid, session]);
      return sid;
    }

    override async deleteSession(): Promise<unknown> {
      return this.generateSid();
    }
  }

  const app = async (env: RackEnv): Promise<RackResponse> => {
    (env["rack.session"] as SessionHash).set("counter", 2);
    return [200, {}, [""]];
  };

  it("commits the session through the plain options hash the request seats", async () => {
    const store = new TestStore(app, { expireAfter: 60 });
    const [status, headers] = await store.call({ HTTP_COOKIE: "rack.session=sid" });

    expect(status).toBe(200);
    expect(store.written).toEqual([["sid", { counter: 2 }]]);
    expect(String(hashAref(headers, "set-cookie"))).toMatch(/rack\.session=sid/);
  });

  it("merges the options through to_hash, the way cookie.merge! converts", async () => {
    const store = new TestStore(app);
    const seat = {
      delegate: { path: "/deep", id: "stored" } as Record<string, unknown>,
      toHash(): Record<string, unknown> {
        return { ...this.delegate };
      },
    };
    const cookies: Array<Record<string, unknown>> = [];
    store.setCookie = (_req, _res, cookie) => {
      cookies.push(cookie);
    };
    const req = store.makeRequest({ HTTP_COOKIE: "rack.session=sid" });
    await store.prepareSession(req);
    req.setHeader(RACK_SESSION_OPTIONS, seat);
    (req.getHeader(RACK_SESSION) as unknown as SessionHash).set("counter", 2);
    await store.commitSession(req, new Raw(200, {}));

    expect(cookies[0]?.["path"]).toBe("/deep");
    expect(cookies[0]?.["id"]).toBe("stored");
  });

  it("skips the commit when the session options carry skip", async () => {
    const store = new TestStore(app, { skip: true });
    await store.call({ HTTP_COOKIE: "rack.session=sid" });
    expect(store.written).toEqual([]);
  });

  describe("commit_session deferral notice", () => {
    afterEach(() => {
      setVerbose(false);
    });

    async function deferredCommit(): Promise<StringIO> {
      const errors = new StringIO();
      const env: Record<string, unknown> = { "rack.errors": errors };
      const req = new Request(env) as unknown as PersistedRequest;
      const store = new Persisted(undefined, { defer: true });
      (store as unknown as { writeSession: unknown }).writeSession = async () => "data";
      const backing = {
        loadSession: () => ["sid", {}],
        sessionExists: () => true,
      } as unknown as Persisted;
      const session = (env["rack.session"] = new SessionHash(backing, req));
      session.set("foo", "bar");
      req.setHeader(RACK_SESSION_OPTIONS, { defer: true });
      await store.commitSession(req, new Raw(200, {}));
      errors.rewind();
      return errors;
    }

    it("stays silent while $VERBOSE is false", async () => {
      expect((await deferredCommit()).read()).toBe("");
    });

    it("writes to rack.errors while $VERBOSE is true", async () => {
      setVerbose(true);
      expect((await deferredCommit()).read()).toBe("Deferring cookie for sid\n");
    });
  });
});

describe("Rack::Session::Abstract::SessionHash with a Symbol key", () => {
  it("reads and writes by its name", async () => {
    const session = new SessionHash(stubStore(), stubRequest());
    expect(await session.get(Symbol.for("foo") as never)).toBe(":bar");
    await session.set(Symbol.for("cart") as never, 2);
    expect(await session.get("cart")).toBe(2);
  });
});
