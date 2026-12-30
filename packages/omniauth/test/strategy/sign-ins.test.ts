import type {} from "@blazetrails/vitest-matchers";
import { MockRequest, Utils } from "@blazetrails/rack";
import { fetch, Hash } from "@blazetrails/ruby-compat/hash";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OmniAuth } from "../../lib/omniauth.js";
import { SignIns } from "../../lib/strategy/sign-ins.js";
import { ExampleStrategy, strategyClass, type StrategyInstance } from "../helper.js";

type Env = Record<string, unknown>;
type Session = Record<string, unknown>;
type SignInHost = StrategyInstance & {
  call(env: Env): Promise<unknown>;
  rememberSignIn(key: string, data?: Record<string, unknown> | null): Promise<unknown>;
  rememberedSignIn(): Promise<Record<string, unknown> | null>;
  callbackSignInKey(): unknown;
};

const params = (strategy: StrategyInstance) => strategy.request().params as Record<string, unknown>;

const SignInStrategy = class extends strategyClass() {
  async requestPhase(this: SignInHost): Promise<unknown> {
    await this.rememberSignIn(fetch(params(this), "key") as string);
    return await this.redirect(
      `https://provider.example/?key=${fetch(params(this), "key") as string}`,
    );
  }

  callbackSignInKey(this: SignInHost): unknown {
    return params(this)["key"] ?? null;
  }

  async callbackPhase(this: SignInHost): Promise<unknown> {
    return await this.callAppBang();
  }
};
SignInStrategy.option("name", "test");

const SignInDataStrategy = class extends SignInStrategy {
  async requestPhase(this: SignInHost): Promise<unknown> {
    const key = fetch(params(this), "key") as string;
    await this.rememberSignIn(key, { verifier: `verifier-${key}` });
    return await this.redirect(`https://provider.example/?key=${key}`);
  }

  async callbackPhase(this: SignInHost): Promise<unknown> {
    return [
      200,
      {},
      [
        JSON.stringify([
          await this.rememberedSignIn(),
          (await this.rememberedSignIn()) === (await this.rememberedSignIn()),
          this.env["omniauth.origin"],
        ]),
      ],
    ];
  }
};

describe("sign-ins", () => {
  const app = (env: Env) => [
    200,
    {},
    [JSON.stringify([env["omniauth.origin"], env["omniauth.params"]])],
  ];
  let strategy: SignInHost;
  let session: Session;
  let validationPhase: ReturnType<ReturnType<typeof OmniAuth.config>["requestValidationPhase"]>;

  beforeEach(() => {
    strategy = new SignInStrategy(app) as SignInHost;
    session = {};
    validationPhase = OmniAuth.config().requestValidationPhase();
    OmniAuth.config().setRequestValidationPhase(null);
  });

  afterEach(() => {
    OmniAuth.config().setRequestValidationPhase(validationPhase);
    vi.restoreAllMocks();
  });

  const envFor = (uri: string, opts: Env = {}): Env =>
    MockRequest.envFor(uri, { "rack.session": session, ...opts });
  const call = async (s: { call(env: Env): Promise<unknown> }, env: Env) =>
    (await s.call(env)) as [number, Record<string, string>, string[]];
  const signIns = () => session["omniauth.sign_ins"] as Record<string, Record<string, unknown>>;
  const setEnv = (s: StrategyInstance, env: Env) => {
    s.env = env;
  };

  async function start(key: string, origin = `/${key}`): Promise<void> {
    const response = await call(
      strategy,
      envFor(`http://app.example/auth/test?key=${key}&origin=${origin}`, { ":method": "POST" }),
    );
    expect(response[1]["location"]).toBe(`https://provider.example/?key=${key}`);
  }

  async function finish(key: string): Promise<unknown> {
    const query = Utils.buildQuery({ key });
    const response = await call(strategy, envFor(`http://app.example/auth/test/callback?${query}`));
    return JSON.parse(response[2].join(""));
  }

  it("gives each callback its own sign-in's origin and params, in any order", async () => {
    await start("a");
    await start("b");
    expect(Object.keys(signIns())).toEqual(["a", "b"]);
    expect(await finish("a")).toEqual(["/a", { key: "a", origin: "/a" }]);
    expect(Object.keys(signIns())).toEqual(["b"]);
    expect(Object.keys(session)).not.toInclude("omniauth.origin", "omniauth.params");
    expect(await finish("b")).toEqual(["/b", { key: "b", origin: "/b" }]);
    expect(signIns()).toEqual({});
  });

  it(`remembers the latest ${SignIns.MAX_REMEMBERED_SIGN_INS}, forgetting the oldest`, async () => {
    expect(SignIns.MAX_REMEMBERED_SIGN_INS).toBe(3);
    const keys = ["a", "b", "c", "d"];
    for (const key of keys) await start(key);
    expect(Object.keys(signIns())).toEqual(keys.slice(1));
    expect(await finish("a")).toEqual([null, { key: "d", origin: "/d" }]);
    expect(await finish("b")).toEqual(["/b", { key: "b", origin: "/b" }]);
  });

  describe("when OmniAuth.config.max_remembered_sign_ins is set", () => {
    let originalMax: number;

    beforeEach(() => {
      originalMax = OmniAuth.config().maxRememberedSignIns;
      OmniAuth.config().maxRememberedSignIns = 1;
    });

    afterEach(() => {
      OmniAuth.config().maxRememberedSignIns = originalMax;
    });

    it("forgets the oldest sign-in when the max is exceeded", async () => {
      expect(OmniAuth.config().maxRememberedSignIns).toBe(1);
      const keys = ["a", "b"];
      for (const key of keys) await start(key);
      expect(Object.keys(signIns())).toEqual(keys.slice(1));
      expect(await finish("a")).toEqual([null, { key: "b", origin: "/b" }]);
      expect(await finish("b")).toEqual(["/b", { key: "b", origin: "/b" }]);
    });
  });

  it("moves a reused key to the newest place, with its new origin", async () => {
    await start("a");
    await start("b");
    await start("a", "/again");
    expect(Object.keys(signIns())).toEqual(["b", "a"]);
    expect(((await finish("a")) as unknown[])[0]).toBe("/again");
  });

  it("falls back to omniauth.params, and no origin, for a key it never remembered", async () => {
    await start("a");
    expect(await finish("z")).toEqual([null, { key: "a", origin: "/a" }]);
    expect(Object.keys(signIns())).toEqual(["a"]);
  });

  it("moves the origin into the sign-in, so an abandoned sign-in's origin doesn't reach the next one", async () => {
    await start("a", "/a");
    expect(session).not.toHaveKey("omniauth.origin");
    await strategy.call(envFor("http://app.example/auth/test?key=b", { ":method": "POST" }));
    expect(signIns()["b"]).not.toHaveKey("origin");
    expect(await finish("b")).toEqual([null, { key: "b" }]);
    expect(((await finish("a")) as unknown[])[0]).toBe("/a");
  });

  it("keeps an origin the app stored before the request phase, for a sign-in without one of its own", async () => {
    session["omniauth.origin"] = "/from-app";
    await strategy.call(envFor("http://app.example/auth/test?key=a", { ":method": "POST" }));
    expect(((await finish("a")) as unknown[])[0]).toBe("/from-app");
  });

  it("moves the origin with a frozen key, so it allocates no string", async () => {
    const deleted: string[] = [];
    const session = Object.create({
      delete(this: Session, key: string) {
        deleted.push(key);
        const value = this[key] ?? null;
        delete this[key];
        return value;
      },
    }) as Session;
    session["omniauth.origin"] = "/a";
    setEnv(strategy, MockRequest.envFor("http://app.example/", { "rack.session": session }));
    await strategy.rememberSignIn("a");
    expect(deleted).toEqual(["omniauth.origin"]);
    expect(Object.isFrozen(deleted[0])).toBeTruthy();
  });

  it("gives the origin to the first sign-in remembered in a request phase", async () => {
    setEnv(strategy, envFor("http://app.example/"));
    session["omniauth.origin"] = "/a";
    await strategy.rememberSignIn("a");
    await strategy.rememberSignIn("b");
    expect(signIns()).toEqual({ a: { origin: "/a" }, b: {} });
  });

  it("falls back when the callback has no key, or one that is not a string", async () => {
    await start("a");
    session["omniauth.origin"] = "/latest";
    expect(
      (await call(strategy, envFor("http://app.example/auth/test/callback?key[]=a")))[2].join(""),
    ).toContain("/latest");
    expect(Object.keys(signIns())).toEqual(["a"]);
  });

  it("doesn't write sign-ins to the session for a callback whose key isn't remembered", async () => {
    session["omniauth.sign_ins"] = Object.freeze({ a: {} });
    await finish("z");
    expect(Object.isFrozen(session["omniauth.sign_ins"])).toBeTruthy();
    delete session["omniauth.sign_ins"];
    await finish("z");
    expect(session).not.toHaveKey("omniauth.sign_ins");
  });

  it("doesn't remember an empty key", async () => {
    await start("");
    expect(session).not.toHaveKey("omniauth.sign_ins");
  });

  it("remembers a sign-in without an origin", async () => {
    await strategy.call(envFor("http://app.example/auth/test?key=a", { ":method": "POST" }));
    expect(signIns()).toEqual({ a: { params: { key: "a" } } });
    expect(await finish("a")).toEqual([null, { key: "a" }]);
  });

  it("remembers a sign-in outside the request phase, as when a strategy calls it directly", async () => {
    setEnv(strategy, envFor("http://app.example/"));
    await strategy.rememberSignIn("a");
    expect(signIns()).toEqual({ a: {} });
  });

  it("leaves out an empty origin, giving the callback a nil origin", async () => {
    await start("a", "");
    expect(signIns()["a"]).not.toHaveKey("origin");
    expect(((await finish("a")) as unknown[])[0]).toBeNull();
  });

  it("leaves out empty params, giving the callback empty params", async () => {
    setEnv(strategy, envFor("http://app.example/"));
    session["omniauth.origin"] = "/a";
    session["omniauth.params"] = {};
    await strategy.rememberSignIn("a");
    expect(signIns()).toEqual({ a: { origin: "/a" } });
    expect(await finish("a")).toEqual(["/a", {}]);
  });

  it(`leaves out params larger than ${SignIns.MAX_REMEMBERED_PARAMS_BYTESIZE} bytes, with a warning`, async () => {
    const max = SignIns.MAX_REMEMBERED_PARAMS_BYTESIZE;
    expect(max).toBe(512);
    const notRemembering = vi.fn();
    const warn = vi.spyOn(OmniAuth.logger(), "warn").mockImplementation((message?: unknown) => {
      if (/Not remembering/.test(String(message))) notRemembering(message);
      return true;
    });
    const request = (key: string, size: number) =>
      strategy.call(
        envFor(`http://app.example/auth/test?key=${key}&origin=/${key}&x=${"x".repeat(size)}`, {
          ":method": "POST",
        }),
      );
    await request("a", max - 13);
    expect(Object.keys(signIns()["a"]["params"] as object)).toEqual(["key", "origin", "x"]);
    await request("b", max - 12);
    expect(signIns()["b"]).toEqual({ origin: "/b" });
    expect(notRemembering).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/Not remembering/),
    );
    expect(warn).toHaveBeenCalledWith(
      `(test) Not remembering ${max + 1} bytes of params for this sign-in, more than ${max}. The callback gets empty omniauth.params.`,
    );
    expect(await finish("b")).toEqual(["/b", {}]);
  });

  it("counts the bytes of nested params, in hashes and arrays", async () => {
    const max = SignIns.MAX_REMEMBERED_PARAMS_BYTESIZE;
    const warn = vi.spyOn(OmniAuth.logger(), "warn").mockReturnValue(true);
    setEnv(strategy, envFor("http://app.example/"));
    const nested = (size: number) => ({ a: ["xx", { b: "x".repeat(size) }], c: null, d: "eee" });
    session["omniauth.params"] = nested(max - 9);
    await strategy.rememberSignIn("a");
    expect(signIns()["a"]).toHaveKey("params");
    session["omniauth.params"] = nested(max - 8);
    await strategy.rememberSignIn("b");
    expect(signIns()["b"]).toEqual({});
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(new RegExp(`Not remembering ${max + 1} bytes`)),
    );
  });

  describe("when OmniAuth.config.max_remembered_params_bytesize is set", () => {
    let originalMax: number;

    beforeEach(() => {
      originalMax = OmniAuth.config().maxRememberedParamsBytesize;
      OmniAuth.config().maxRememberedParamsBytesize = 256;
    });

    afterEach(() => {
      OmniAuth.config().maxRememberedParamsBytesize = originalMax;
    });

    it("uses the configured max bytesize", async () => {
      const max = OmniAuth.config().maxRememberedParamsBytesize;
      const notRemembering = vi.fn();
      const warn = vi.spyOn(OmniAuth.logger(), "warn").mockImplementation((message?: unknown) => {
        if (/Not remembering/.test(String(message))) notRemembering(message);
        return true;
      });
      const request = (key: string, size: number) =>
        strategy.call(
          envFor(`http://app.example/auth/test?key=${key}&origin=/${key}&x=${"x".repeat(size)}`, {
            ":method": "POST",
          }),
        );
      await request("a", max - 13);
      expect(Object.keys(signIns()["a"]["params"] as object)).toEqual(["key", "origin", "x"]);
      await request("b", max - 12);
      expect(signIns()["b"]).toEqual({ origin: "/b" });
      expect(notRemembering).toHaveBeenCalledExactlyOnceWith(
        expect.stringMatching(/Not remembering/),
      );
      expect(warn).toHaveBeenCalledWith(
        `(test) Not remembering ${max + 1} bytes of params for this sign-in, more than ${max}. The callback gets empty omniauth.params.`,
      );
      expect(await finish("b")).toEqual(["/b", {}]);
    });
  });

  it("doesn't change the data the strategy passes", async () => {
    setEnv(strategy, envFor("http://app.example/"));
    session["omniauth.origin"] = "/a";
    const data = Object.freeze({ verifier: "v" });
    await strategy.rememberSignIn("a", data);
    expect(signIns()).toEqual({ a: { verifier: "v", origin: "/a" } });
  });

  it("stores the strategy's own data in the sign-in, for the callback to read", async () => {
    const strategy = new SignInDataStrategy(app) as SignInHost;
    const env = (path: string) =>
      envFor(`http://app.example/auth/test${path}`, { ":method": "POST" });
    await strategy.call(env("?key=a&origin=/a"));
    await strategy.call(env("?key=b&origin=/b"));
    expect(signIns()).toEqual({
      a: { verifier: "verifier-a", origin: "/a", params: { key: "a", origin: "/a" } },
      b: { verifier: "verifier-b", origin: "/b", params: { key: "b", origin: "/b" } },
    });
    const body = (await call(strategy, env("/callback?key=a")))[2].join("");
    expect(JSON.parse(body)).toEqual([
      { verifier: "verifier-a", origin: "/a", params: { key: "a", origin: "/a" } },
      true,
      "/a",
    ]);
    expect(Object.keys(signIns())).toEqual(["b"]);
    expect(JSON.parse((await call(strategy, env("/callback?key=z")))[2].join(""))).toEqual([
      null,
      true,
      null,
    ]);
    expect(Object.keys(signIns())).toEqual(["b"]);
  });

  it("replaces remembered sign-ins that are not a hash", async () => {
    session["omniauth.sign_ins"] = "junk";
    await start("a");
    expect(Object.keys(signIns())).toEqual(["a"]);
    session["omniauth.sign_ins"] = "junk";
    session["omniauth.origin"] = "/latest";
    expect(((await finish("a")) as unknown[])[0]).toBe("/latest");
  });

  it("accepts remembered sign-ins in a Hash subclass, like HashWithIndifferentAccess", async () => {
    await start("a");
    session["omniauth.sign_ins"] = new (class extends Hash<string, unknown> {})().mergeBang(
      signIns(),
    );
    delete session["omniauth.origin"];
    expect(((await finish("a")) as unknown[])[0]).toBe("/a");
  });

  it("changes remembered sign-ins by assigning the session key, not in place", async () => {
    await start("a");
    await start("b");
    Object.freeze(signIns());
    expect(((await finish("a")) as unknown[])[0]).toBe("/a");
    Object.freeze(signIns());
    await start("c");
    expect(Object.keys(signIns())).toEqual(["b", "c"]);
  });

  it("keeps a single origin and params for a strategy that doesn't remember sign-ins", async () => {
    const strategy = new ExampleStrategy(app);
    await strategy.call(envFor("http://app.example/auth/test?origin=/a", { ":method": "POST" }));
    expect(Object.keys(session)).toContainExactly("omniauth.origin", "omniauth.params");
    expect(strategy.callbackSignInKey()).toBeNull();
  });
});
