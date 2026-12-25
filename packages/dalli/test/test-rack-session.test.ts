import {
  Lint,
  MockRequest,
  Response,
  Utils,
  type MockResponse,
  type RackApp,
  type RackEnv,
} from "@blazetrails/rack";
import { SessionId, type SecureSessionHash } from "@blazetrails/rack-session";
import { Warning } from "@blazetrails/ruby-compat/kernel-warn";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbInspect, TopLevel } from "@blazetrails/ruby-compat/object";
import { stderr, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { Client } from "../lib/client.js";
import { Dalli, NetworkError, RingError } from "../lib/dalli.js";
import { Dalli as RackSessionDalli } from "../lib/rack/session/dalli.js";
import { isMemcachedConfigured, MEMCACHE_SERVERS, singleServerClient } from "./helper.js";
import { storeUndeserializable } from "./utils/memcached-mock.js";

const sessionOf = (env: RackEnv) => env["rack.session"] as SecureSessionHash;

class SessionOptionsWithoutSlice {
  constructor(private options: Record<string, unknown>) {}

  get(key: string): unknown {
    return this.options[key];
  }

  toHash(): Record<string, unknown> {
    return { ...this.options };
  }
}

describe.skipIf(!isMemcachedConfigured)("Rack::Session::Dalli", () => {
  const server = MEMCACHE_SERVERS.split(",")[0];
  const sessionKey = RackSessionDalli.DEFAULT_OPTIONS["key"] as string;
  const sessionMatch = new RegExp(`${sessionKey}=([0-9a-fA-F]+);`);
  const opened: RackSessionDalli[] = [];
  const build = (app: RackApp, options: Record<string, unknown> = {}) => {
    const rsd = new RackSessionDalli(app, options);
    opened.push(rsd);
    return rsd;
  };
  const request = (app: { call: RackApp }) => {
    const mock = new MockRequest((env) => app.call(env));
    return (path: string, cookie: string | null = null) =>
      mock.get(path, cookie === null ? {} : { HTTP_COOKIE: cookie });
  };
  const counter = (n: number) => rbInspect({ counter: n });
  const lint = (app: RackApp) => new Lint(app) as unknown as RackApp & { call: RackApp };
  const setCookie = (res: MockResponse) => res.headers["set-cookie"] as string;
  const sidMatch = (cookie: string) => cookie.match(sessionMatch)!;
  const useLogger = () => {
    const log = new StringIO();
    vi.spyOn(Dalli, "logger").mockReturnValue(new Logger(log));
    return log;
  };
  const incrementorProc: RackApp = async (env) => {
    const session = sessionOf(env);
    if ((await session.get("counter")) == null) await session.set("counter", 0);
    await session.set("counter", ((await session.get("counter")) as number) + 1);
    return new Response(session.inspect()).toA();
  };
  const incrementor = lint(incrementorProc);
  const requests = (option: string) => {
    const rsd = build(incrementor);
    const optionSession = lint((env) => {
      (env["rack.session.options"] as Record<string, unknown>)[option] = true;
      return incrementorProc(env);
    });
    return [request(rsd), request(new Utils.Context(rsd, optionSession))];
  };
  const noPoolScript = async () => {
    const { data } = build(incrementor, { namespace: "test:no_pool" });
    if (!(data instanceof Client)) throw new RuntimeError("expected a Dalli::Client");
    await data.set("ping", "pong");
    if ((await data.get("ping")) !== "pong") throw new RuntimeError("round trip failed");
    try {
      build(incrementor, { poolSize: 2 });
    } catch (e) {
      if (e instanceof LoadError) return "ok\n";
    }
    throw new RuntimeError("expected LoadError when pooling without connection_pool");
  };
  let fiberYield: () => Promise<void>;
  const slowRequest = async (app: { call: RackApp }, cookie: string) => {
    let resume!: () => void;
    let response!: Promise<MockResponse>;
    const resumed = new Promise<void>((resolve) => (resume = resolve));
    await new Promise<void>((resolve, reject) => {
      fiberYield = () => {
        resolve();
        return resumed;
      };
      response = request(app)("/slow", cookie);
      response.catch(reject);
    });
    return () => {
      resume();
      return response;
    };
  };
  const userIdProc: RackApp = async (env) => {
    const session = sessionOf(env);
    switch (env["PATH_INFO"]) {
      case "/login":
        await session.set("user_id", 1);
        break;
      case "/logout":
        if ((await session.get("user_id")) == null) throw new RuntimeError("User not logged in");
        await session.delete("user_id");
        session.options()["renew"] = true;
        break;
      case "/slow":
        await fiberYield();
        break;
    }
    return new Response(session.inspect()).toA();
  };
  const userIdSession = lint(userIdProc);
  beforeEach(() => {
    RackSessionDalli.DEFAULT_DALLI_OPTIONS.memcacheServer = server;
    build(incrementor);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    for (const { data } of opened.splice(0)) {
      await (data instanceof Client ? data.close() : data.shutdown((c) => c.close()));
    }
  });

  it("faults on no connection", async () => {
    const rsd = build(incrementor, { memcacheServer: "nosuchserver" });
    await expect(rsd.data.with((c) => c.set("ping", ""))).rejects.toThrow(RingError);
  });

  it("connects to existing server", async () => {
    const rsd = build(incrementor, { namespace: "test:rack:session" });
    const written = [vi.spyOn(stdout, "write"), vi.spyOn(stderr, "write")];
    await rsd.data.with((c) => c.set("ping", ""));
    expect(written.flatMap((stream) => stream.mock.calls)).toEqual([]);
  });

  it("passes options to MemCache", async () => {
    const opts = { namespace: "test:rack:session", compressionMinSize: 1234 };
    const { data } = build(incrementor, opts);
    const { namespace, compressionMinSize } = await data.with((c) => c["_options"]);
    expect(namespace).toBe(opts.namespace);
    expect(compressionMinSize).toBe(opts.compressionMinSize);
  });

  it("rejects a :cache option", () => {
    const cache = singleServerClient({ namespace: "test:rack:session" });
    expect(() => new RackSessionDalli(incrementor, { cache, namespace: "foobar" })).toThrow(
      RuntimeError,
    );
  });

  it("generates sids without an existing Dalli::Client", () => {
    const rsd = build(incrementor);
    expect(rsd.generateSid()).toBeTruthy();
  });

  it("upgrades to a connection pool", async () => {
    const opts = { namespace: "test:rack:session", poolSize: 10 };
    await import("@blazetrails/connection-pool");
    const rsd = build(incrementor, opts);
    expect((rsd.data as Exclude<typeof rsd.data, Client>).available()).toBe(10);
    await rsd.data.with((mc) => {
      expect(mc["_options"].namespace).toBe(opts.namespace);
    });
  });

  it("loads and works without the connection_pool gem when pooling is not used", async () => {
    const { ConnectionPool } = TopLevel;
    delete TopLevel.ConnectionPool;
    onTestFinished(() => {
      TopLevel.ConnectionPool = ConnectionPool;
    });
    vi.spyOn(Warning, "warn").mockReturnValue(undefined);
    const [out, err] = await noPoolScript().then(
      (ok) => [ok, null],
      (e: unknown) => [null, e],
    );
    expect(err === null).toBeTruthy();
    expect(out).toBe("ok\n");
  });

  it("does not pass pool options to Dalli::Client or modify the options hash", async () => {
    const opts = Object.freeze({ namespace: "test:rack:session", poolSize: 2, poolTimeout: 3 });
    await import("@blazetrails/connection-pool");
    const rsd = build(incrementor, opts);
    expect((rsd.data as Exclude<typeof rsd.data, Client>).available()).toBe(2);
    await rsd.data.with((mc) => {
      const clientOptions = mc["_options"];
      expect("poolSize" in clientOptions).toBeFalsy();
      expect("poolTimeout" in clientOptions).toBeFalsy();
      expect(clientOptions.namespace).toBe("test:rack:session");
    });
    expect(opts).toEqual({ namespace: "test:rack:session", poolSize: 2, poolTimeout: 3 });
  });

  it("logs a warning when deleting a session fails, without raising", async () => {
    const rsd = build(incrementor);
    const sid = new SessionId("abc123");
    const log = useLogger();
    vi.spyOn(rsd.data as Client, "delete").mockRejectedValue(new NetworkError("boom"));
    const result = await rsd.deleteSession(null, sid, { drop: true });
    expect(result).toBeNull();
    expect(log.string()).toMatch(
      /WARN.*Rack::Session::Dalli failed to delete a session.*Dalli::NetworkError: boom/,
    );
    expect(log.string()).not.toContain(sid.privateId);
  });

  it("starts a new session when the stored one cannot be decoded", async () => {
    const rsd = build(userIdSession);
    const req = request(rsd);
    const oldCookie = setCookie(await req("/login"));
    const oldSid = new SessionId(sidMatch(oldCookie)[1]);
    const port = Number(server.slice(server.lastIndexOf(":") + 1));
    await storeUndeserializable(port, `rack:session:${oldSid.privateId}`);
    const log = useLogger();
    const res = await req("/", oldCookie);
    expect(res.status).toBe(200);
    expect(res.body).toBe("{}");
    const newCookie = setCookie(res);
    expect(newCookie ?? null).not.toBeNull();
    expect(sidMatch(newCookie)[1]).not.toBe(oldSid.publicId);
    expect(log.string()).toMatch(/WARN.*couldn't decode a stored session, so it started a new one/);
    expect(log.string()).not.toContain(oldSid.privateId);
    await req("/login", newCookie);
    expect((await req("/", newCookie)).body).toContain("user_id");
  });

  it("creates a new cookie", async () => {
    const res = await request(build(incrementor))("/");
    expect(setCookie(res)).toContain(`${sessionKey}=`);
    expect(res.body).toBe(counter(1));
  });

  it("determines session from a cookie", async () => {
    const req = request(build(incrementor));
    const cookie = setCookie(await req("/"));
    expect((await req("/", cookie)).body).toBe(counter(2));
    expect((await req("/", cookie)).body).toBe(counter(3));
  });

  it("determines session only from a cookie by default", async () => {
    const req = request(build(incrementor));
    const sid = sidMatch(setCookie(await req("/")))[1];
    expect((await req(`/?rack.session=${sid}`)).body).toBe(counter(1));
    expect((await req(`/?rack.session=${sid}`)).body).toBe(counter(1));
  });

  it("determines session from params", async () => {
    const req = request(build(incrementor, { cookieOnly: false }));
    const sid = sidMatch(setCookie(await req("/")))[1];
    expect((await req(`/?rack.session=${sid}`)).body).toBe(counter(2));
    expect((await req(`/?rack.session=${sid}`)).body).toBe(counter(3));
  });

  it("survives nonexistant cookies", async () => {
    const badCookie = "rack.session=blarghfasel";
    const res = await request(build(incrementor))("/", badCookie);
    expect(res.body).toBe(counter(1));
    expect(sidMatch(setCookie(res))[0]).not.toMatch(new RegExp(badCookie));
  });

  it("survives nonexistant blank cookies", async () => {
    const badCookie = "rack.session=";
    const res = await request(build(incrementor))("/", badCookie);
    expect(sidMatch(setCookie(res))[0]).not.toMatch(new RegExp(`${badCookie}$`));
  });

  it("sets an expiration on new sessions", async () => {
    const rsd = build(incrementor, { expireAfter: 1 });
    let res = await request(rsd)("/");
    expect(res.body).toContain(counter(1));
    const cookie = setCookie(res);
    await rbFSleep(2);
    res = await request(rsd)("/", cookie);
    expect(setCookie(res)).not.toBe(cookie);
    expect(res.body).toContain(counter(1));
  });

  it("maintains freshness of existing sessions", async () => {
    const rsd = build(incrementor, { expireAfter: 60 });
    let res = await request(rsd)("/");
    expect(res.body).toContain(counter(1));
    const cookie = setCookie(res);
    res = await request(rsd)("/", cookie);
    expect(sidMatch(setCookie(res))[0]).toBe(sidMatch(cookie)[0]);
    expect(res.body).toContain(counter(2));
  });

  it("expires a session that has been refreshed", async () => {
    const rsd = build(incrementor, { expireAfter: 1 });
    let res = await request(rsd)("/");
    const cookie = setCookie(res);
    await request(rsd)("/", cookie);
    await rbFSleep(2);
    res = await request(rsd)("/", cookie);
    expect(setCookie(res)).not.toBe(cookie);
    expect(res.body).toContain(counter(1));
  });

  it("does not send the same session id if it did not change", async () => {
    const req = request(build(incrementor));
    const res0 = await req("/");
    const cookie = sidMatch(setCookie(res0))[0];
    expect(res0.body).toBe(counter(1));
    const res1 = await req("/", cookie);
    expect(setCookie(res1) ?? null).toBeNull();
    expect(res1.body).toBe(counter(2));
    const res2 = await req("/", cookie);
    expect(setCookie(res2) ?? null).toBeNull();
    expect(res2.body).toBe(counter(3));
  });

  it("deletes cookies with :drop option", async () => {
    const [req, dreq] = requests("drop");
    const res1 = await req("/");
    const cookie = setCookie(res1);
    const session = sidMatch(cookie)[0];
    expect(res1.body).toBe(counter(1));
    const res2 = await dreq("/", cookie);
    expect(setCookie(res2) ?? null).toBeNull();
    expect(res2.body).toBe(counter(2));
    const res3 = await req("/", cookie);
    expect(sidMatch(setCookie(res3))[0]).not.toBe(session);
    expect(res3.body).toBe(counter(1));
  });

  it("provides new session id with :renew option", async () => {
    const [req, rreq] = requests("renew");
    const res1 = await req("/");
    const cookie = setCookie(res1);
    const session = sidMatch(cookie)[0];
    expect(res1.body).toBe(counter(1));
    const res2 = await rreq("/", cookie);
    const newCookie = setCookie(res2);
    expect(sidMatch(newCookie)[0]).not.toBe(session);
    expect(res2.body).toBe(counter(2));
    expect((await req("/", newCookie)).body).toBe(counter(3));
    expect((await req("/", cookie)).body).toBe(counter(1));
  });

  it("omits cookie with :defer option but still updates the state", async () => {
    const [creq, dreq] = requests("defer");
    let res0 = await dreq("/");
    expect(setCookie(res0) ?? null).toBeNull();
    expect(res0.body).toBe(counter(1));
    res0 = await creq("/");
    expect((await dreq("/", setCookie(res0))).body).toBe(counter(2));
    expect((await dreq("/", setCookie(res0))).body).toBe(counter(3));
  });

  it("omits cookie and state update with :skip option", async () => {
    const [creq, sreq] = requests("skip");
    let res0 = await sreq("/");
    expect(setCookie(res0) ?? null).toBeNull();
    expect(res0.body).toBe(counter(1));
    res0 = await creq("/");
    expect((await sreq("/", setCookie(res0))).body).toBe(counter(2));
    expect((await sreq("/", setCookie(res0))).body).toBe(counter(2));
  });

  it("updates deep hashes correctly", async () => {
    const hashCheck: RackApp = async (env) => {
      const session = sessionOf(env);
      if (await session.isInclude("test")) {
        ((await session.get("f")) as { g: { h: string } }).g.h = "j";
      } else {
        await session.update({ a: "b", c: { d: "e" }, f: { g: { h: "i" } }, test: true });
      }
      return [200, {}, [JSON.stringify(await session.toHash())]];
    };
    const req = request(build(hashCheck));
    const res0 = await req("/");
    const ses0 = JSON.parse(res0.body);
    expect(ses0).not.toBeNull();
    let h = { a: "b", c: { d: "e" }, f: { g: { h: "i" } }, test: true };
    expect(rbInspect(ses0)).toBe(rbInspect(h));
    const ses1 = JSON.parse((await req("/", setCookie(res0))).body);
    expect(ses1).not.toBeNull();
    h = { a: "b", c: { d: "e" }, f: { g: { h: "j" } }, test: true };
    expect(rbInspect(ses1)).toBe(rbInspect(h));
    expect(ses1).not.toEqual(ses0);
  });

  it("doesn't allow session id to be reused", async () => {
    const rsd = build(userIdSession);
    const loginCookie = setCookie(await request(rsd)("/login"));
    const resumeSlow = await slowRequest(rsd, loginCookie);
    expect((await request(rsd)("/", loginCookie)).body).toBe(rbInspect({ user_id: 1 }));
    const logoutCookie = setCookie(await request(rsd)("/logout", loginCookie));
    expect(sidMatch(logoutCookie)[0]).not.toBe(sidMatch(loginCookie)[0]);
    const slowResponse = await resumeSlow();
    expect(slowResponse.status).toBe(401);
    expect(slowResponse.body).toBe("Wrong session ID");
    expect(slowResponse.headers["content-type"]).toBe("text/plain");
    expect(setCookie(slowResponse)).toBe(
      `${sessionKey}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT`,
    );
    expect((await request(rsd)("/", loginCookie)).body).toBe("{}");
  });

  it("returns a valid 401 that expires the cookie on the configured path and domain", async () => {
    const rsd = build(userIdSession, { path: "/app", domain: "example.com" });
    const app = lint((env) => rsd.call(env));
    const loginCookie = setCookie(await request(app)("/login"));
    const resumeSlow = await slowRequest(app, loginCookie);
    await request(app)("/logout", loginCookie);
    const slowResponse = await resumeSlow();
    expect(slowResponse.status).toBe(401);
    const cookie = setCookie(slowResponse);
    expect(cookie).toContain("domain=example.com");
    expect(cookie).toContain("path=/app");
    expect(cookie).toContain("max-age=0");
  });

  it("expires the cookie when the session options are not a Hash", async () => {
    const app: RackApp = async (env) => {
      if (env["PATH_INFO"] === "/slow") {
        await sessionOf(env).get("user_id");
        env["rack.session.options"] = new SessionOptionsWithoutSlice(
          env["rack.session.options"] as Record<string, unknown>,
        );
      }
      return userIdProc(env);
    };
    const rsd = build(app, { path: "/app", domain: "example.com" });
    const loginCookie = setCookie(await request(rsd)("/login"));
    const resumeSlow = await slowRequest(rsd, loginCookie);
    await request(rsd)("/logout", loginCookie);
    const slowResponse = await resumeSlow();
    expect(slowResponse.status).toBe(401);
    const cookie = setCookie(slowResponse);
    expect(cookie).toContain("domain=example.com");
    expect(cookie).toContain("path=/app");
    expect(cookie).toContain("max-age=0");
  });
});
