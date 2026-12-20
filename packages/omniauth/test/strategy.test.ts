import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import { include, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbSingletonClass } from "@blazetrails/ruby-compat/object";

import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthHash } from "../lib/auth-hash.js";
import { OmniAuth } from "../lib/omniauth.js";
import { Options } from "../lib/strategy.js";
import { ClassMethods } from "../lib/strategy/class-methods.js";
import { ExampleStrategy, strategyClass, type StrategyInstance } from "./helper.js";

type Env = Record<string, unknown>;
type FetcherName = "uid" | "info" | "credentials" | "extra";

function makeEnv(path = "/auth/test", props: Env = {}): Env {
  return {
    REQUEST_METHOD: "POST",
    PATH_INFO: path,
    "rack.session": {},
    "rack.input": new StringIO("test=true"),
    ...props,
  };
}

describe("OmniAuth::Strategy", () => {
  const app = (_env: Env) => [404, {}, ["Awesome"]];
  const freshStrategy = () => strategyClass();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe(".included", () => {
    it("registers the class as a strategy and sets up its default options", () => {
      const klass = strategyClass();
      try {
        expect(OmniAuth.strategies().at(-1)).toBe(klass);
        expect(rbModAncestors(rbSingletonClass(klass))).toContain(ClassMethods);
        expect(Object.fromEntries(klass.defaultOptions().toHash())).toEqual({
          setup: false,
          skipInfo: false,
          originParam: "origin",
        });
      } finally {
        OmniAuth.strategies().splice(OmniAuth.strategies().indexOf(klass), 1);
      }
    });
  });

  describe(".default_options", () => {
    it("is inherited from a parent class", () => {
      const superklass = strategyClass();
      superklass.configure(null, (c) => {
        c.set("foo", "bar");
      });

      const klass = class extends superklass {};
      expect(klass.defaultOptions().get("foo")).toBe("bar");
    });
  });

  describe("user_info", () => {
    it("should default to an empty hash", () => {
      const strategy = new (freshStrategy())(app, { skipInfo: true }) as StrategyInstance & {
        userInfo(): unknown;
      };
      expect(strategy.userInfo()).toEqual({});
    });
  });

  describe(".configure", () => {
    describe("when block is passed", () => {
      it("allows for default options setting", () => {
        const subject = strategyClass();
        subject.configure(null, (c) => {
          c.set("wakka", "doo");
        });
        expect(subject.defaultOptions().get("wakka")).toBe("doo");
      });

      it("works when block doesn't evaluate to true", () => {
        const subject = strategyClass();
        const environmentVariable = null;
        subject.configure(null, (c) => {
          c.set("abc", "123");
          c.set("hgi", environmentVariable);
        });
        expect(subject.defaultOptions().get("abc")).toBe("123");
      });
    });

    it("takes a hash and deep merge it", () => {
      const subject = strategyClass();
      subject.configure({ abc: { def: 123 } });
      subject.configure({ abc: { hgi: 456 } });
      expect(Object.fromEntries((subject.defaultOptions().get("abc") as Options).toHash())).toEqual(
        { def: 123, hgi: 456 },
      );
    });
  });

  describe("#fail!", () => {
    it("provides exception information when one is provided", async () => {
      const env = makeEnv();
      const exception = new RuntimeError("No session!");
      const error = vi.spyOn(OmniAuth.logger(), "error").mockReturnValue(true);

      await new ExampleStrategy(app, { failure: "failed", failureException: exception }).call(env);

      expect(error).toHaveBeenCalledWith(
        `(test) Authentication failure! failed: RuntimeError, ${exception.message}`,
      );
    });

    it("provides a generic message when not provided an exception", async () => {
      const env = makeEnv();
      const error = vi.spyOn(OmniAuth.logger(), "error").mockReturnValue(true);

      await new ExampleStrategy(app, { failure: "Some Issue" }).call(env);

      expect(error).toHaveBeenCalledWith("(test) Authentication failure! Some Issue encountered.");
    });

    describe("when called directly", () => {
      function setup(): { env: Env; strategy: ExampleStrategy } {
        const env = makeEnv();
        const strategy = new ExampleStrategy(app);
        strategy.env = env;
        const onFailure = (e: Env) => [401, {}, [`:${e["omniauth.error.type"] as string}`]];
        vi.spyOn(OmniAuth.config(), "onFailure").mockReturnValue(onFailure);
        return { env, strategy };
      }

      it("records the failure in the env and returns the on_failure response", async () => {
        const { env, strategy } = setup();
        const exception = new RuntimeError("boom");

        expect(await strategy.failBang("invalid_credentials", exception)).toEqual([
          401,
          {},
          [":invalid_credentials"],
        ]);
        expect(env["omniauth.error"]).toBe(exception);
        expect(env["omniauth.error.type"]).toBe("invalid_credentials");
        expect(env["omniauth.error.strategy"]).toBe(strategy);
      });

      it("does not require an exception", async () => {
        const { env, strategy } = setup();
        expect(await strategy.failBang("timeout")).toEqual([401, {}, [":timeout"]]);
        expect(env).toInclude({ "omniauth.error": null, "omniauth.error.type": "timeout" });
      });

      it("logs the exception's message", async () => {
        const { strategy } = setup();
        class CustomError extends StandardError {
          get message(): string {
            return "custom message";
          }
        }
        const error = vi.spyOn(OmniAuth.logger(), "error").mockReturnValue(true);

        await strategy.failBang("oops", new CustomError());
        expect(error).toHaveBeenCalledWith(
          "(test) Authentication failure! oops: CustomError, custom message",
        );
      });
    });
  });

  describe("#skip_info?", () => {
    it("is true if options.skip_info is true", async () => {
      expect(await new ExampleStrategy(app, { skipInfo: true }).isSkipInfo()).toBeTruthy();
    });

    it("is false if options.skip_info is false", async () => {
      expect(await new ExampleStrategy(app, { skipInfo: false }).isSkipInfo()).toBeFalsy();
    });

    it("is false by default", async () => {
      expect(await new ExampleStrategy(app).isSkipInfo()).toBeFalsy();
    });

    it("is true if options.skip_info is a callable that evaluates to truthy", async () => {
      const instance = new ExampleStrategy(app, { skipInfo: (uid: unknown) => uid });
      const uid = vi.spyOn(instance, "uid").mockResolvedValue(true);
      expect(await instance.isSkipInfo()).toBeTruthy();
      expect(uid).toHaveBeenCalled();
    });
  });

  describe(".option", () => {
    it("sets a default value", () => {
      const subject = strategyClass();
      subject.option("abc", 123);
      expect(subject.defaultOptions().get("abc")).toBe(123);
    });

    it("sets the default value to nil if none is provided", () => {
      const subject = strategyClass();
      subject.option("abc");
      expect(subject.defaultOptions().get("abc")).toBeNull();
    });
  });

  describe(".args", () => {
    it("sets args to the specified argument if there is one", () => {
      const subject = strategyClass();
      subject.args(["abc", "def"]);
      expect(subject.args()).toEqual(["abc", "def"]);
    });

    it("wraps a single argument in an array", () => {
      const subject = strategyClass();
      subject.args("abc");
      expect(subject.args()).toEqual(["abc"]);
    });

    it("is inheritable", () => {
      const subject = strategyClass();
      subject.args(["abc", "def"]);
      const c = class extends subject {};
      expect(c.args()).toEqual(["abc", "def"]);
    });

    it("accepts corresponding options as default arg values", () => {
      const subject = strategyClass();
      subject.args(["a", "b"]);
      subject.option("a", "1");
      subject.option("b", "2");

      expect(new subject(null).options.get("a")).toBe("1");
      expect(new subject(null).options.get("b")).toBe("2");
      expect(new subject(null, "3", "4").options.get("b")).toBe("4");
      expect(new subject(null, null, "4").options.get("a")).toBe(null);
    });

    it("raises an ArgumentError when given more arguments than declared", () => {
      const subject = strategyClass();
      subject.args(["a"]);
      expect(() => new subject(null, "1", "2")).toThrow(
        expect.objectContaining({
          constructor: ArgumentError,
          message: expect.stringMatching(/wrong number of arguments/),
        }),
      );
    });
  });

  describe("fetcher procs", () => {
    for (const fetcher of ["uid", "info", "credentials", "extra"] as FetcherName[]) {
      describe(`.${fetcher}`, () => {
        it("sets and retrieve a proc", () => {
          const subject = freshStrategy();
          const proc = () => "Hello";
          subject[fetcher](proc);
          expect(subject[fetcher]()).toBe(proc);
        });
      });
    }
  });

  describe("fetcher stacks", () => {
    for (const fetcher of ["uid", "info", "credentials", "extra"] as FetcherName[]) {
      describe(`.${fetcher}_stack`, () => {
        it("is an array of called ancestral procs", async () => {
          const subject = freshStrategy();
          const fetchy = () => "Hello";
          subject[fetcher](fetchy);
          expect(await subject[`${fetcher}Stack`](new subject(app))).toEqual(["Hello"]);
        });

        it("ignores ancestors that are not strategies but respond to the same method", async () => {
          const unrelated = {
            [fetcher](_requiredArg: unknown): never {
              throw new RuntimeError("should not be called");
            },
          };
          const klass = strategyClass();
          include(klass, unrelated);
          klass[fetcher](() => "Hello");
          expect(await klass[`${fetcher}Stack`](new klass(app))).toEqual(["Hello"]);
        });
      });
    }
  });

  for (const abstractMethod of ["requestPhase"] as const) {
    describe(abstractMethod, () => {
      it("raises a NotImplementedError", async () => {
        const strat = strategyClass();
        await expect(new strat(app)[abstractMethod]()).rejects.toThrow(NotImplementedError);
      });
    });
  }

  describe("#auth_hash", () => {
    function subject() {
      const klass = strategyClass();
      klass.option("name", "auth_hasher");
      return klass;
    }

    it("calls through to uid, info, credentials, and extra", async () => {
      const instance = new (subject())(app) as StrategyInstance;
      const uid = vi.spyOn(instance, "uid").mockResolvedValue(null);
      const info = vi.spyOn(instance, "info").mockResolvedValue({});
      const credentials = vi.spyOn(instance, "credentials").mockResolvedValue({ expires: true });
      const extra = vi.spyOn(instance, "extra").mockResolvedValue({ something: "else" });
      await instance.authHash();
      expect(uid).toHaveBeenCalled();
      expect(info).toHaveBeenCalled();
      expect(credentials).toHaveBeenCalledOnce();
      expect(extra).toHaveBeenCalledOnce();
    });

    it("returns an AuthHash", async () => {
      const instance = new (subject())(app) as StrategyInstance;
      vi.spyOn(instance, "uid").mockResolvedValue("123");
      vi.spyOn(instance, "info").mockResolvedValue({ name: "Hal Awesome" });
      vi.spyOn(instance, "credentials").mockResolvedValue({ expires: true });
      vi.spyOn(instance, "extra").mockResolvedValue({ something: "else" });
      const hash = (await instance.authHash()) as AuthHash &
        Record<string, Record<string, unknown>>;
      expect(hash).toBeInstanceOf(AuthHash);
      expect(hash.uid).toBe("123");
      expect(hash.info.name).toBe("Hal Awesome");
      expect(hash.credentials.expires).toBe(true);
      expect(hash.extra.something).toBe("else");
    });

    it("omits info, credentials, and extra when they are skipped or empty", async () => {
      const instance = new (subject())(app, { skipInfo: true }) as StrategyInstance;
      vi.spyOn(instance, "uid").mockResolvedValue("123");
      vi.spyOn(instance, "credentials").mockResolvedValue(null as never);
      vi.spyOn(instance, "extra").mockResolvedValue(null as never);
      const hash = await instance.authHash();
      expect([...hash.keys()]).toContainExactly("provider", "uid");
    });
  });

  describe("#initialize", () => {
    describe("options extraction", () => {
      it("is the last argument if the last argument is a Hash", () => {
        expect(new ExampleStrategy(app, { abc: 123 }).options.get("abc")).toBe(123);
      });

      it("is the default options if any are provided", () => {
        vi.spyOn(ExampleStrategy as never, "defaultOptions").mockReturnValue(
          new Options({ abc: 123 }) as never,
        );
        expect(new ExampleStrategy(app).options.get("abc")).toBe(123);
      });
    });

    describe("custom args", () => {
      it("sets options based on the arguments if they are supplied", () => {
        const subject = strategyClass();
        subject.args(["abc", "def"]);
        const s = new subject(app, 123, 456);
        expect(s.options.get("abc")).toBe(123);
        expect(s.options.get("def")).toBe(456);
      });
    });

    it("yields the options to a block if one is given", () => {
      const b = vi.fn();
      new ExampleStrategy(app, b);
      expect(b).toHaveBeenCalledExactlyOnceWith(expect.any(Options));
    });

    it("stores the app", () => {
      expect(new ExampleStrategy(app).app).toBe(app);
    });

    it("initializes env to nil", () => {
      const strategy = new ExampleStrategy(app);
      expect(Object.hasOwn(strategy, "env")).toBe(true);
      expect(strategy.env).toBeNull();
    });

    it("does not change the default options of the class", () => {
      const klass = class extends ExampleStrategy {};
      new klass(app, { abc: 123 });
      expect((klass as unknown as ReturnType<typeof strategyClass>).defaultOptions()).not.toHaveKey(
        "abc",
      );
    });

    it("merges a Hash subclass given as the last argument", () => {
      const options = new Options({ abc: 123 });
      expect(new ExampleStrategy(app, options).options.get("abc")).toBe(123);
    });

    describe("name option", () => {
      it("defaults to the downcased last segment of the class name", () => {
        const subject = strategyClass();
        defineConstants([[() => subject, null, "OmniAuth::Strategies::MyProvider"]]);
        expect(new subject(app).options.get("name")).toBe("myprovider");
      });

      it("keeps a name given as an option", () => {
        const subject = strategyClass();
        defineConstants([[() => subject, null, "OmniAuth::Strategies::MyProvider"]]);
        expect(new subject(app, { name: "custom" }).options.get("name")).toBe("custom");
      });
    });

    describe("with declared args", () => {
      it("takes options from a Hash after the arguments", () => {
        const subject = strategyClass();
        subject.args(["abc"]);
        const s = new subject(app, 123, { def: 456 });
        expect(s.options.get("abc")).toBe(123);
        expect(s.options.get("def")).toBe(456);
      });

      it("keeps the default options for arguments that are not given", () => {
        const subject = strategyClass();
        subject.args(["a", "b"]);
        subject.option("b", "2");
        const s = new subject(app, "1");
        expect(s.options.get("a")).toBe("1");
        expect(s.options.get("b")).toBe("2");
      });

      it("raises an ArgumentError naming the extra arguments", () => {
        const subject = strategyClass();
        subject.args(["a"]);
        expect(() => new subject(app, "1", "2", 3)).toThrow(
          new ArgumentError('Received wrong number of arguments. ["2", 3]'),
        );
      });
    });
  });
});
