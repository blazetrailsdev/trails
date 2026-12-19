import type {} from "@blazetrails/vitest-matchers";
import { block, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { describe, expect, it, vi } from "vitest";
import { Builder } from "../lib/builder.js";
import { OmniAuth, Strategies } from "../lib/omniauth.js";
import "./helper.js";

type Env = Record<string, unknown>;

describe("OmniAuth::Builder", () => {
  function recorder() {
    return class {
      app: unknown;
      args: unknown[];
      opts: Record<string, unknown>;
      block: unknown;

      constructor(app: unknown, ...args: unknown[]) {
        this.block = rbBlockGivenP(args.at(-1)) ? args.pop() : null;
        this.opts = isPlainHash(args.at(-1)) ? (args.pop() as Record<string, unknown>) : {};
        this.app = app;
        this.args = args;
      }
    };
  }

  function stubStrategy(name: string, value: unknown): () => void {
    (Strategies as unknown as Record<string, unknown>)[name] = value;
    return () => delete (Strategies as unknown as Record<string, unknown>)[name];
  }

  function withConfigReset(
    option:
      | "onFailure"
      | "beforeOptionsPhase"
      | "beforeRequestPhase"
      | "afterRequestPhase"
      | "beforeCallbackPhase",
    fn: () => void,
  ): void {
    const oldConfig = OmniAuth.config()[option]();
    fn();
    const writer = `set${option[0].toUpperCase()}${option.slice(1)}` as "setOnFailure";
    OmniAuth.config()[writer](oldConfig);
  }

  describe("#provider", () => {
    it("uses the strategy with the arguments, merged options and block", () => {
      const klass = recorder();
      const inner = (_env: Env) => null;
      const prok = block(() => null);
      const middleware = new Builder(null, {}, (b) => {
        const builder = b as Builder;
        builder.options({ foo: "bar", baz: "tik" });
        builder.provider(klass, "key", "secret", { baz: "tok" }, prok);
        builder.run(inner);
      }).toApp() as unknown as InstanceType<typeof klass>;

      expect(middleware).toBeInstanceOf(klass);
      expect(middleware.app).toBe(inner);
      expect(middleware.args).toEqual(["key", "secret"]);
      expect(middleware.opts).toEqual({ foo: "bar", baz: "tok" });
      expect(middleware.block).toBe(prok);
    });

    it("uses the strategy named by a symbol or string", () => {
      const klass = recorder();
      const restore = stubStrategy("MyStrategy", klass);
      try {
        const inner = (_env: Env) => null;
        const builder = new Builder(inner);
        builder.provider("my_strategy");
        builder.provider("my_strategy", { foo: "bar" });
        const middleware = builder.toApp() as unknown as InstanceType<typeof klass>;

        expect(middleware).toBeInstanceOf(klass);
        expect(middleware.opts).toEqual({});
        expect(middleware.app).toBeInstanceOf(klass);
        expect((middleware.app as InstanceType<typeof klass>).opts).toEqual({ foo: "bar" });
        expect((middleware.app as InstanceType<typeof klass>).app).toBe(inner);
      } finally {
        restore();
      }
    });

    it("translates a symbol to a constant", () => {
      const klass = class {};
      const restore = stubStrategy("MyStrategy", klass);
      try {
        const builder = new Builder(null);
        const use = vi.spyOn(builder, "use");
        builder.provider("my_strategy");
        expect(use).toHaveBeenCalledWith(klass, {});
      } finally {
        restore();
      }
    });

    it("accepts a class", () => {
      class ExampleClass {}

      expect(
        () => new Builder(null, {}, (b) => (b as Builder).provider(ExampleClass)),
      ).not.toThrow();
    });

    it("raises a helpful LoadError message if it can't find the class", () => {
      const err = (() => {
        try {
          new Builder(null, {}, (b) => (b as Builder).provider("lorax"));
        } catch (e) {
          return e;
        }
      })();
      expect(err).toBeInstanceOf(LoadError);
      expect((err as Error).message).toBe(
        'Could not find matching strategy for "lorax". You may need to install an additional gem (such as omniauth-lorax).',
      );
    });

    it("doesn't translate a symbol to a top-level constant", () => {
      class MyStrategy {}
      (globalThis as Record<string, unknown>)["MyStrategy"] = MyStrategy;
      try {
        expect(() => new Builder(null, {}, (b) => (b as Builder).provider("my_strategy"))).toThrow(
          new LoadError(
            'Could not find matching strategy for "my_strategy". You may need to install an additional gem (such as omniauth-my_strategy).',
          ),
        );
      } finally {
        delete (globalThis as Record<string, unknown>)["MyStrategy"];
      }
    });
  });

  describe("#options", () => {
    it("defaults to an empty hash", () => {
      expect(new Builder(null).options()).toEqual({});
    });

    it("falls back to an empty hash after being set to nil", () => {
      const builder = new Builder(null);
      builder.options(null);

      expect(builder.options()).toEqual({});
    });

    it("merges provided options in", () => {
      const k = class {};
      const b = new Builder(null);
      const use = vi.spyOn(b, "use").mockReturnValue(null);

      b.options({ foo: "bar" });
      b.provider(k, { baz: "tik" });
      expect(use).toHaveBeenCalledWith(k, { foo: "bar", baz: "tik" });
    });

    it("adds an argument if no options are provided", () => {
      const k = class {};
      const b = new Builder(null);
      const use = vi.spyOn(b, "use").mockReturnValue(null);

      b.options({ foo: "bar" });
      b.provider(k);
      expect(use).toHaveBeenCalledWith(k, { foo: "bar" });
    });
  });

  for (const [rubyName, option] of [
    ["#on_failure", "onFailure"],
    ["#before_options_phase", "beforeOptionsPhase"],
    ["#before_request_phase", "beforeRequestPhase"],
    ["#after_request_phase", "afterRequestPhase"],
    ["#before_callback_phase", "beforeCallbackPhase"],
  ] as const) {
    describe(rubyName, () => {
      it("passes the block to the config", () => {
        const prok = () => null;

        withConfigReset(option, () => {
          new Builder(null)[option](prok);

          expect(OmniAuth.config()[option]()).toBe(prok);
        });
      });
    });
  }

  describe("#configure", () => {
    it("passes the block to the config", () => {
      const prok = () => null;
      const configure = vi.spyOn(OmniAuth, "configure");

      new Builder(null).configure(prok);

      expect(configure).toHaveBeenCalledWith(prok);
      configure.mockRestore();
    });
  });

  describe("#call", () => {
    it("passes env to to_app.call", async () => {
      const app = (env: Env) => [200, {}, env["CUSTOM_ENV_VALUE"]];
      const builder = new Builder(app);
      const env = { REQUEST_METHOD: "GET", PATH_INFO: "/some/path", CUSTOM_ENV_VALUE: "VALUE" };

      expect(await builder.call(env)).toEqual([200, {}, "VALUE"]);
    });

    it("builds the middleware stack once and reuses it", async () => {
      let built = 0;
      const middleware = class {
        app: { call?: unknown } | ((env: Env) => unknown);
        constructor(app: (env: Env) => unknown) {
          built += 1;
          this.app = app;
        }

        call(env: Env): unknown {
          return (this.app as (env: Env) => unknown)(env);
        }
      };
      const builder = new Builder((_env: Env) => [200, {}, ["ok"]]);
      builder.provider(middleware);
      const env = { REQUEST_METHOD: "GET", PATH_INFO: "/" };

      expect([await builder.call(env), await builder.call(env)]).toEqual([
        [200, {}, ["ok"]],
        [200, {}, ["ok"]],
      ]);
      expect(built).toBe(1);
    });
  });
});
