import { MemoryStore } from "@blazetrails/activesupport";
import {
  Builder,
  type RackApp,
  type RackEnv,
  type RackMiddleware,
  type Request,
} from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveSupportCacheStore } from "../../../lib/adapters/active-support-cache-store.js";
import type { Memoizable } from "../../../lib/adapters/memoizable.js";
import { OperationLogger } from "../../../lib/adapters/operation-logger.js";
import type { DSL } from "../../../lib/dsl.js";
import { Flipper } from "../../../lib/flipper.js";
import { Memoizer, type MemoizerOptions } from "../../../lib/middleware/memoizer.js";
import "../../spec-helper.js";
import { captureOutput } from "../../support/spec-helpers.js";

const { Memory, ActorLimit, Sync } = Flipper.Adapters;

type App = RackApp | RackMiddleware;

const newMemoizer = (app: (env: RackEnv) => unknown, opts?: MemoizerOptions) =>
  new Memoizer(app as unknown as RackApp, opts);

function flipperMiddleware(
  context: () => { flipper: DSL; adapter: OperationLogger },
  get: (uri: string, params?: object, env?: RackEnv) => Promise<unknown>,
): void {
  let flipper: DSL;
  let adapter: OperationLogger;
  let env: RackEnv;

  beforeEach(() => {
    ({ flipper, adapter } = context());
    env = { flipper };
  });

  const cache = () => (flipper.adapter as unknown as Memoizable).cache;

  it("delegates", async () => {
    let called = false;
    const app = async () => {
      called = true;
      return [200, {}, null];
    };
    const middleware = newMemoizer(app);
    await middleware.call(env);
    expect(called).toEqual(true);
  });

  it("clears the local cache with a successful request", async () => {
    cache()["hello"] = "world";
    await get("/", {}, { flipper });
    expect(cache()).toEqual({});
  });

  it("clears the local cache even when the request raises an error", async () => {
    cache()["hello"] = "world";
    await get("/fail", {}, { flipper }).catch(() => null);
    expect(cache()).toEqual({});
  });

  it("caches getting a feature for duration of request", async () => {
    await flipper.get("stats").enable();

    adapter.reset();

    const app = async () => {
      await flipper.get("stats").isEnabled();
      await flipper.get("stats").isEnabled();
      await flipper.get("stats").isEnabled();
      await flipper.get("stats").isEnabled();
      await flipper.get("stats").isEnabled();
      await flipper.get("stats").isEnabled();
      return [200, {}, []];
    };

    const middleware = newMemoizer(app);
    await middleware.call(env);

    expect(adapter.count("get")).toBe(1);
  });
}

describe("Flipper::Middleware::Memoizer", () => {
  let adapter: OperationLogger;
  let flipper: DSL;
  let env: RackEnv;

  beforeEach(() => {
    adapter = new OperationLogger(new Memory());
    flipper = Flipper.new(adapter);
    env = { flipper };
  });

  const context = () => ({ flipper, adapter });
  const ok = async () => [200, {}, []];

  function buildApp(...middlewares: MemoizerOptions[]): App {
    return new Builder(null, {}, (builder) => {
      for (const opts of middlewares) builder.use(Memoizer, opts);
      builder.map("/", (builder) => {
        builder.run(ok);
      });
      builder.map("/fail", (builder) => {
        builder.run(async () => {
          throw new RuntimeError("FAIL!");
        });
      });
    }).toApp() as App;
  }

  const newGet =
    (app: () => App) =>
    async (uri: string, params: object = {}, env: RackEnv = {}): Promise<unknown> =>
      await new Session(app()).get(uri, params, env);

  it("raises if initialized with app and flipper instance", () => {
    expect(() => newMemoizer(ok, flipper as never)).toThrow(/no longer initializes with a flipper/);
  });

  it("raises if initialized with app and block", () => {
    const block = () => flipper;
    expect(() => newMemoizer(ok, block as never)).toThrow(/no longer initializes with a flipper/);
  });

  describe("with preload: true", () => {
    flipperMiddleware(
      context,
      newGet(() => buildApp({ preload: true })),
    );

    it("eagerly caches known features for duration of request", async () => {
      await flipper.get("stats").enable();
      await flipper.get("shiny").enable();

      adapter.reset();

      const app = async () => {
        await flipper.get("stats").isEnabled();
        await flipper.get("stats").isEnabled();
        await flipper.get("shiny").isEnabled();
        await flipper.get("shiny").isEnabled();
        return [200, {}, []];
      };

      const middleware = newMemoizer(app, { preload: true });
      await middleware.call(env);

      expect(adapter.operations.length).toBe(1);
      expect(adapter.count("getAll")).toBe(1);
    });

    it("caches unknown features for duration of request", async () => {
      adapter.reset();

      const results: boolean[] = [];
      const app = async () => {
        results.push(await flipper.get("other").isEnabled());
        results.push(await flipper.get("other").isEnabled());
        return [200, {}, []];
      };

      const middleware = newMemoizer(app, { preload: true });
      await middleware.call(env);

      expect(results).toEqual([false, false]);
      expect(adapter.count("getAll")).toEqual(1);
      expect(adapter.count("get")).toEqual(0);
    });
  });

  describe("when the instance does not need preloading", () => {
    beforeEach(() => {
      vi.spyOn(flipper, "isPreload").mockReturnValue(false);
    });

    it("skips preload: true and still memoizes", async () => {
      await flipper.get("stats").enable();
      adapter.reset();

      const app = async () => {
        await flipper.get("stats").isEnabled();
        await flipper.get("stats").isEnabled();
        return [200, {}, []];
      };

      await newMemoizer(app, { preload: true }).call(env);

      expect(adapter.count("getAll")).toBe(0);
      expect(adapter.count("get")).toBe(1);
    });

    it("skips preloading specific features", async () => {
      adapter.reset();
      await newMemoizer(ok, { preload: ["stats"] }).call(env);
      expect(adapter.operations).toEqual([]);
    });

    it("does not call a preload block", async () => {
      const preload = vi.fn(() => {
        throw new RuntimeError("preload block called");
      });
      await newMemoizer(ok, { preload }).call(env);
      expect(preload).not.toHaveBeenCalled();
    });
  });

  describe("with preload specific", () => {
    flipperMiddleware(
      context,
      newGet(() => buildApp({ preload: ["stats"] })),
    );

    it("eagerly caches specified features for duration of request", async () => {
      adapter.reset();

      const app = async () => {
        await flipper.get("stats").isEnabled();
        await flipper.get("stats").isEnabled();
        await flipper.get("shiny").isEnabled();
        await flipper.get("shiny").isEnabled();
        return [200, {}, []];
      };

      const middleware = newMemoizer(app, { preload: ["stats"] });
      await middleware.call(env);

      expect(adapter.count("getMulti")).toBe(1);
      expect(adapter.last("getMulti")!.args).toEqual([[flipper.get("stats")]]);
    });

    it("caches unknown features for duration of request", async () => {
      adapter.reset();

      const app = async () => {
        await flipper.get("other").isEnabled();
        await flipper.get("other").isEnabled();
        return [200, {}, []];
      };

      const middleware = newMemoizer(app, { preload: ["stats"] });
      await middleware.call(env);

      expect(adapter.count("get")).toBe(1);
      expect(adapter.last("get")!.args).toEqual([flipper.get("other")]);
    });
  });

  describe("with preload block", () => {
    const get = newGet(() => {
      const app = async () => {
        await flipper.get("stats").isEnabled();
        await flipper.get("stats").isEnabled();
        await flipper.get("shiny").isEnabled();
        await flipper.get("shiny").isEnabled();
        return [200, {}, []];
      };

      return newMemoizer(app, {
        preload: (request: Request) => {
          switch (request.path) {
            case "/true":
              return true;
            case "/specific":
              return ["stats"];
            default:
              return false;
          }
        },
      });
    });

    flipperMiddleware(context, get);

    it("eagerly caches known features for duration of request if block returns true", async () => {
      await flipper.get("stats").enable();
      await flipper.get("shiny").enable();

      adapter.reset();

      await get("/true", {}, { flipper });

      expect(adapter.operations.length).toBe(1);
      expect(adapter.count("getAll")).toBe(1);
      expect(adapter.count("get")).toBe(0);
    });

    it("does not eagerly cache known features if block returns false", async () => {
      await flipper.get("stats").enable();
      await flipper.get("shiny").enable();

      adapter.reset();

      await get("/false", {}, { flipper });

      expect(adapter.operations.length).toBe(2);
      expect(adapter.count("getAll")).toBe(0);
      expect(adapter.count("get")).toBe(2);
    });

    it("eagerly caches specified features for duration of request if block returns array of specified features", async () => {
      await flipper.get("stats").enable();
      await flipper.get("shiny").enable();

      adapter.reset();

      await get("/specific", {}, { flipper });

      expect(adapter.operations.length).toBe(2);
      expect(adapter.count("getMulti")).toBe(1);
      expect(adapter.count("get")).toBe(1);
    });
  });

  describe("with multiple instances", () => {
    const superGet = newGet(() => buildApp({ preload: ["stats"] }, { preload: true }));
    const get = async (uri: string, params: object = {}, env: RackEnv = {}): Promise<string> =>
      await captureOutput(() => superGet(uri, params, env));

    flipperMiddleware(context, get);

    it("does not call preload in second instance", async () => {
      const preloadAll = vi.spyOn(flipper, "preloadAll");

      const output = await get("/", {}, { flipper });

      expect(preloadAll).not.toHaveBeenCalled();
      expect(output).toMatch(/Flipper::Middleware::Memoizer appears to be running twice/);
      expect(adapter.count("getMulti")).toBe(1);
      expect(adapter.last("getMulti")!.args).toEqual([[flipper.get("stats")]]);
    });
  });

  describe("when an app raises an exception", () => {
    it("resets memoize", async () => {
      const app = async () => {
        throw new RuntimeError("unhandled exception");
      };
      const middleware = newMemoizer(app);
      await expect(middleware.call(env)).rejects.toThrow(RuntimeError);
      expect(flipper.isMemoizing()).toBe(false);
    });
  });

  describe("with flipper setup in env", () => {
    flipperMiddleware(
      context,
      newGet(() => buildApp({})),
    );
  });

  const threeChecks = async () => {
    await Flipper.isEnabled("stats");
    await Flipper.isEnabled("stats");
    await Flipper.isEnabled("stats");
    return [200, {}, []];
  };

  describe("with Flipper setup in env", () => {
    it("caches getting a feature for duration of request", async () => {
      Flipper.configure((config) => {
        config.adapter(() => new OperationLogger(new Memory()));
      });
      await Flipper.enable("stats");
      const logger = Flipper.adapter as unknown as OperationLogger;
      logger.reset();

      const middleware = newMemoizer(threeChecks);
      await middleware.call({ flipper: Flipper });

      expect(logger.count("get")).toBe(1);
    });
  });

  describe("defaults to Flipper", () => {
    it("caches getting a feature for duration of request", async () => {
      Flipper.configure((config) => {
        config.default(() => {
          const memoryAdapter = new Memory();
          const loggedAdapter = new OperationLogger(memoryAdapter);
          return Flipper.new(loggedAdapter);
        });
      });
      await Flipper.enable("stats");
      const logger = Flipper.adapter as unknown as OperationLogger;
      logger.reset();

      const middleware = newMemoizer(threeChecks);
      await middleware.call({});

      expect(logger.count("get")).toBe(1);
    });
  });

  describe("with preload:true", () => {
    let options: MemoizerOptions;
    const get = newGet(() => buildApp(options));

    beforeEach(() => {
      options = { preload: true };
    });

    describe("and unless option", () => {
      beforeEach(() => {
        options.unless = (request) => request.path.startsWith("/assets");
      });

      it("does NOT preload if request matches unless block", async () => {
        const preloadAll = vi.spyOn(flipper, "preloadAll");
        await get("/assets/foo.png", {}, { flipper });
        expect(preloadAll).not.toHaveBeenCalled();
      });

      it("does preload if request does NOT match unless block", async () => {
        const preloadAll = vi.spyOn(flipper, "preloadAll");
        await get("/some/other/path", {}, { flipper });
        expect(preloadAll).toHaveBeenCalledOnce();
      });
    });

    describe("and if option", () => {
      beforeEach(() => {
        options.if = (request) => !request.path.startsWith("/assets");
      });

      it("does NOT preload if request does not match if block", async () => {
        const preloadAll = vi.spyOn(flipper, "preloadAll");
        await get("/assets/foo.png", {}, { flipper });
        expect(preloadAll).not.toHaveBeenCalled();
      });

      it("does preload if request matches if block", async () => {
        const preloadAll = vi.spyOn(flipper, "preloadAll");
        await get("/some/other/path", {}, { flipper });
        expect(preloadAll).toHaveBeenCalledOnce();
      });
    });
  });

  describe("with preload:true and caching adapter", () => {
    const get = newGet(() => {
      const app = async () => {
        await flipper.get("stats").isEnabled();
        await flipper.get("stats").isEnabled();
        await flipper.get("shiny").isEnabled();
        await flipper.get("shiny").isEnabled();
        return [200, {}, []];
      };

      return newMemoizer(app, { preload: true });
    });

    it("eagerly caches known features for duration of request", async () => {
      const memory = new Memory();
      const loggedMemory = new OperationLogger(memory);
      const cache = new MemoryStore();
      await cache.clear();
      const cached = new ActiveSupportCacheStore(loggedMemory, cache);
      const loggedCached = new OperationLogger(cached);
      const flipper = Flipper.new(loggedCached);
      await flipper.get("stats").enable();
      await flipper.get("shiny").enable();

      loggedMemory.reset();
      loggedCached.reset();

      await get("/", {}, { flipper });
      expect(loggedCached.count("getAll")).toBe(1);
      expect(loggedMemory.count("getAll")).toBe(1);

      await get("/", {}, { flipper });
      expect(loggedCached.count("getAll")).toBe(2);
      expect(loggedMemory.count("getAll")).toBe(1);

      await get("/", {}, { flipper });
      expect(loggedCached.count("getAll")).toBe(3);
      expect(loggedMemory.count("getAll")).toBe(1);
    });
  });

  describe("with preload:true and Sync adapter wrapped with ActorLimit", () => {
    it("preloads even when remote has more actors than local limit", async () => {
      const local = new Memory();
      const remote = new Memory();
      const remoteFlipper = Flipper.new(remote);

      for (let i = 0; i < 10; i++) {
        await remoteFlipper.get("stats").enableActor(new Flipper.Actor(`User;${i}`));
      }

      const syncAdapter = await Sync.new(local, remote, { interval: 0 });
      const limitedAdapter = new ActorLimit(syncAdapter, 5);
      const testFlipper = Flipper.new(limitedAdapter);

      const app = async (env: RackEnv) => {
        const f = env["flipper"] as DSL;
        await f.get("stats").isEnabled();
        return [200, {}, []];
      };
      const middleware = newMemoizer(app, { preload: true });

      await expect(middleware.call({ flipper: testFlipper })).resolves.not.toThrow();

      expect((await testFlipper.get("stats").actorsValue()).size).toEqual(10);
    });
  });
});
