import {
  checkForOverflowBang,
  CookieJar,
  CookieOverflow,
} from "../../../../lib/action-dispatch/middleware/cookies.js";
import { FlashHash } from "../../../../lib/action-dispatch/middleware/flash.js";
import { Request } from "../../../../lib/action-dispatch/http/request.js";
import { describe, it, expect, vi } from "vitest";
import {
  DisabledSessionError,
  Options,
  Session,
} from "../../../../lib/action-dispatch/request/session.js";

function makeReq(): Request {
  return new Request({});
}

describe("Session::Options", () => {
  it("answers the Hash-shaped reads Rack::Session::Abstract::Persisted makes", async () => {
    const options = new Options(null, { skip: true, expireAfter: 60 });

    expect(options.get("skip")).toBe(true);
    expect(["maxAge", "renew", "drop", "defer", "expireAfter"].map((k) => options.get(k))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      60,
    ]);
    expect(options.toHash()).toEqual({ skip: true, expireAfter: 60 });
    expect(options.get("skip")).toBe(true);
  });

  it("keeps id callable over the stored id, and to_hash unfiltered", async () => {
    const store = { extractSessionId: () => "extracted" };
    const req = makeReq();
    const options = new Options(store as never, { id: "stored", path: "/" });

    expect(options.id(req)).toBe("stored");
    expect(new Options(store as never, {}).id(req)).toBe("extracted");
    expect(options.toHash()).toEqual({ id: "stored", path: "/" });
  });
});

describe("Session", () => {
  it("destroy on a disabled session touches no store", async () => {
    const req = makeReq();
    const session = Session.disabled(req);
    await session.destroy();
    expect(await session.isEmpty()).toBe(true);
  });

  it("write to a disabled session raises DisabledSessionError", async () => {
    const req = makeReq();
    const session = Session.disabled(req);
    await expect(session.set("foo", "bar")).rejects.toThrow(DisabledSessionError);
  });

  it("destroy deletes the session through the store and reloads the new sid", async () => {
    const req = makeReq();
    const deleteSession = vi.fn().mockReturnValue(2);
    const store = {
      loadSession: () => [1, { foo: "bar" }] as [unknown, Record<string, unknown>],
      sessionExists: () => true,
      deleteSession,
      extractSessionId: () => 1,
    };
    const session = await Session.create(store, req, { key: "_session_id" });

    await session.destroy();

    expect(deleteSession).toHaveBeenCalledWith(req, 1, Options.find(req));
    expect(session.isLoaded()).toBe(true);
  });

  it("update raises TypeError for a value that does not convert to a Hash", async () => {
    const req = makeReq();
    const store = {
      loadSession: () => [1, {}] as [unknown, Record<string, unknown>],
      sessionExists: () => true,
      deleteSession: async () => null,
      extractSessionId: () => 1,
    };
    const session = await Session.create(store, req, {});

    await expect(session.update(null)).rejects.toThrow(
      "no implicit conversion of NilClass into Hash",
    );
    await expect(session.update([1, 2])).rejects.toThrow(
      "no implicit conversion of Array into Hash",
    );
  });

  it("delete answers the removed value, and null for a key it does not hold", async () => {
    const store = {
      loadSession: () => [1, { rails: "ftw" }],
      sessionExists: () => true,
      deleteSession: async () => null,
    };
    const session = await Session.create(store as never, makeReq(), {});
    expect(await session.delete("rails")).toBe("ftw");
    expect(await session.delete("rails")).toBeNull();
  });

  it("delete removes the session from the request", async () => {
    const req = makeReq();
    Session.disabled(req);
    expect(Session.find(req)).toBeNull();

    Session.set(req, Session.disabled(req));
    expect(Session.find(req)).not.toBeNull();

    Session.delete(req);
    expect(Session.find(req)).toBeNull();
  });

  it("inspect reports a not yet loaded session without loading it", async () => {
    const req = makeReq();
    const loadSession = vi.fn(() => [1, { a: 1 }] as [unknown, Record<string, unknown>]);
    const store = {
      loadSession,
      sessionExists: () => true,
      deleteSession: async () => null,
      extractSessionId: () => 1,
    };
    const session = await Session.create(store, req, {});

    expect(session.inspect()).toMatch(
      /^#<ActionDispatch::Request::Session:0x[0-9a-f]+ not yet loaded>$/,
    );
    expect(loadSession).not.toHaveBeenCalled();
    expect(session.isLoaded()).toBe(false);

    await session.get("foo");
    const inspected = session.inspect();
    expect(inspected).toMatch(/^#<ActionDispatch::Request::Session:0x[0-9a-f]+ @by=/);
    expect(inspected).toContain(', @delegate={"a"=>1}, @loaded=true, ');
  });

  it("inspect renders a subclass's own class rather than Session's", async () => {
    class MySession extends Session {}
    const req = makeReq();
    const store = {
      loadSession: () => [1, {}] as [unknown, Record<string, unknown>],
      sessionExists: () => true,
      deleteSession: async () => null,
      extractSessionId: () => 1,
    };
    const session = new MySession(store, req, {});

    expect(session.inspect()).toMatch(/^#<MySession:0x[0-9a-f]+ not yet loaded>$/);
  });
});

describe("Session lazy async load", () => {
  it("loads once when two accessors race, so neither write is lost", async () => {
    const loadSession = vi.fn(async () => [1, {}] as [unknown, Record<string, unknown>]);
    const store = {
      loadSession,
      sessionExists: () => true,
      deleteSession: async () => null,
      extractSessionId: () => 1,
    };
    const s = await Session.create(store, makeReq(), {});

    await Promise.all([s.set("a", 1), s.set("b", 2)]);

    expect(await s.toHash()).toEqual({ a: 1, b: 2 });
    expect(loadSession).toHaveBeenCalledTimes(1);
  });
});

describe("Session and FlashHash with a Symbol key", () => {
  it("reads and writes the session by its name", async () => {
    const session = await Session.create(
      { loadSession: () => ["1", { user: "ann" }], sessionExists: () => true } as never,
      makeReq(),
      {},
    );
    const user = Symbol.for("user") as never;
    expect(await session.get(user)).toBe("ann");
    await session.set(Symbol.for("cart"), 2);
    expect(await session.get("cart")).toBe(2);
    expect(await session.hasKey(user)).toBe(true);
    await session.delete(user);
    expect(await session.hasKey("user")).toBe(false);
  });

  it("reads and writes the flash by its name", () => {
    const flash = new FlashHash();
    const notice = Symbol.for("notice") as never;
    flash.set(notice, "Saved");
    expect(flash.toHash()).toEqual({ notice: "Saved" });
    expect(flash.get(notice)).toBe("Saved");
    flash.now.set(Symbol.for("alert") as never, "No");
    expect(flash.get("alert")).toBe("No");
    flash.delete(notice);
    expect(flash.isKey("notice")).toBe(false);
  });
});

describe("CookieJar with a Symbol name", () => {
  it("reads, writes and deletes by its name", () => {
    const jar = CookieJar.build(makeReq() as never, { user: "ann" });
    const user = Symbol.for("user") as never;
    expect(jar.get(user)).toBe("ann");
    expect(jar.delete(user)).toBe("ann");
    expect(jar.isDeleted(user, { path: "/" })).toBe(jar.isDeleted("user", { path: "/" }));
    expect(jar.isKey("user")).toBe(false);
    const theme = Symbol.for("theme") as never;
    jar.set(theme, "dark");
    expect([jar.get("theme"), jar.get(theme), jar.isKey(theme)]).toEqual(["dark", "dark", true]);
  });
});

describe("checkForOverflowBang with a Symbol name", () => {
  it("counts and names it as its String", () => {
    expect(() =>
      checkForOverflowBang(Symbol.for("user") as never, { value: "x".repeat(4093) }),
    ).toThrow(new CookieOverflow("user cookie overflowed with size 4097 bytes"));
    expect(() =>
      checkForOverflowBang(Symbol.for("user") as never, { value: "x".repeat(4092) }),
    ).not.toThrow();
  });
});

describe("Headers with a Symbol key", () => {
  it("reads and writes by its name", () => {
    const request = makeReq();
    request.headers.set(Symbol.for("HTTP_X_KIND") as never, "a");
    expect(request.headers.get("X-Kind")).toBe("a");
    expect(request.headers.get(Symbol.for("X-Kind") as never)).toBe("a");
  });
});
