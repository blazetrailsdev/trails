import type {} from "@blazetrails/vitest-matchers";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include, rbModAncestors } from "@blazetrails/ruby-compat/include";
import { rbProcCall, rbSingletonClass } from "@blazetrails/ruby-compat/object";

import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from "vitest";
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
        Object.defineProperty(subject, "name", { value: "OmniAuth::Strategies::MyProvider" });
        expect(new subject(app).options.get("name")).toBe("myprovider");
      });

      it("keeps a name given as an option", () => {
        const subject = strategyClass();
        Object.defineProperty(subject, "name", { value: "OmniAuth::Strategies::MyProvider" });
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

  describe("#call", () => {
    let options: Env | null = null;
    let app = (_env: Env): unknown => [404, {}, ["Awesome"]];
    let memo: ExampleStrategy | null = null;
    const strategy = (): ExampleStrategy => (memo ??= new ExampleStrategy(app, options ?? {}));

    beforeEach(() => {
      options = null;
      memo = null;
      app = (_env: Env) => [404, {}, ["Awesome"]];
    });

    const sessionOf = (env: Env) => env["rack.session"] as Env;
    const call = (path = "/auth/test", props: Env = {}) =>
      strategy().call(makeEnv(path, props)) as Promise<[number, Env, unknown[]]>;

    function receiveFail(s: ExampleStrategy = strategy()) {
      return vi.spyOn(s, "failBang").mockResolvedValue(null);
    }

    function expectFail(
      failBang: ReturnType<typeof receiveFail>,
      message: string,
      kind = StandardError,
    ) {
      expect(failBang).toHaveBeenCalledExactlyOnceWith(message, expect.any(kind));
    }

    async function callExpectingFail(message: string, path?: string, props?: Env) {
      const failBang = receiveFail();
      await call(path, props);
      expectFail(failBang, message);
    }

    async function rescueRuntimeError(block: () => Promise<unknown>): Promise<void> {
      try {
        await block();
      } catch (e) {
        if (!(e instanceof RuntimeError)) throw e;
      }
    }

    describe("omniauth.origin", () => {
      describe("disabled", () => {
        it("does not set omniauth.origin", async () => {
          options = { originParam: false };
          await callExpectingFail("Request Phase", "/auth/test", { QUERY_STRING: "return=/foo" });
          expect((strategy().lastEnv!["rack.session"] as Env)["omniauth.origin"] ?? null).toEqual(
            null,
          );
        });
      });

      describe("custom", () => {
        it("sets from a custom param", async () => {
          options = { originParam: "return" };
          await callExpectingFail("Request Phase", "/auth/test", { QUERY_STRING: "return=/foo" });
          expect((strategy().lastEnv!["rack.session"] as Env)["omniauth.origin"]).toBe("/foo");
        });
      });

      describe("default flow", () => {
        const session = () => strategy().lastEnv!["rack.session"] as Env;

        it("is set on the request phase", async () => {
          await callExpectingFail("Request Phase", "/auth/test", {
            HTTP_REFERER: "http://example.com/origin",
          });
          expect(session()["omniauth.origin"]).toBe("http://example.com/origin");
        });
        it("is turned into an env variable on the callback phase", async () => {
          await callExpectingFail("Callback Phase", "/auth/test/callback", {
            "rack.session": { "omniauth.origin": "http://example.com/origin" },
          });
          expect(strategy().lastEnv!["omniauth.origin"]).toBe("http://example.com/origin");
        });
        it("is nil on the callback phase if the stored origin is blank", async () => {
          await callExpectingFail("Callback Phase", "/auth/test/callback", {
            "rack.session": { "omniauth.origin": "" },
          });
          expect(strategy().lastEnv!["omniauth.origin"]).toBeNull();
        });
        it("sets from the params if provided", async () => {
          await callExpectingFail("Request Phase", "/auth/test", { QUERY_STRING: "origin=/foo" });
          expect(session()["omniauth.origin"]).toBe("/foo");
        });
        it("does not store an origin param whose scheme could execute as script", async () => {
          await callExpectingFail("Request Phase", "/auth/test", {
            QUERY_STRING: "origin=javascript:alert(document.cookie)",
          });
          expect(session()).not.toHaveKey("omniauth.origin");
        });
        it("stores an origin param with a non-web deep-link scheme", async () => {
          await callExpectingFail("Request Phase", "/auth/test", {
            QUERY_STRING: "origin=myapp://oauth/done",
          });
          expect(session()["omniauth.origin"]).toBe("myapp://oauth/done");
        });
        it("ignores the referer when a present origin param is rejected", async () => {
          await callExpectingFail("Request Phase", "/auth/test", {
            QUERY_STRING: "origin=javascript:alert(1)",
            HTTP_REFERER: "http://example.com/origin",
          });
          expect(session()).not.toHaveKey("omniauth.origin");
        });
        it("stores an origin param that is a String subclass", async () => {
          const origin = new (class extends String {})("/foo");
          await callExpectingFail("Request Phase", "/auth/test", {
            QUERY_STRING: "origin=/foo",
            "rack.request.query_string": "origin=/foo",
            "rack.request.query_hash": { origin },
          });
          expect(session()["omniauth.origin"]).toBe(origin);
        });
        it("does not store an array-valued origin param", async () => {
          await callExpectingFail("Request Phase", "/auth/test", {
            QUERY_STRING: "origin[]=javascript:alert(1)",
          });
          expect(session()).not.toHaveKey("omniauth.origin");
        });
        it("is set on the failure env", async () => {
          const onFailure = vi
            .spyOn(OmniAuth.config(), "onFailure")
            .mockReturnValue((env: Env) => env);
          options = { failure: "forced_fail" };
          await call("/auth/test/callback", { "rack.session": { "omniauth.origin": "/awesome" } });
          expect(onFailure).toHaveBeenCalledOnce();
        });

        describe("with script_name", () => {
          it("is set on the request phase, containing full path", async () => {
            const env = {
              HTTP_REFERER: "http://example.com/sub_uri/origin",
              SCRIPT_NAME: "/sub_uri",
            };
            await callExpectingFail("Request Phase", "/auth/test", env);
            expect(session()["omniauth.origin"]).toBe("http://example.com/sub_uri/origin");
          });
          it("is turned into an env variable on the callback phase, containing full path", async () => {
            const env = {
              "rack.session": { "omniauth.origin": "http://example.com/sub_uri/origin" },
              SCRIPT_NAME: "/sub_uri",
            };
            await callExpectingFail("Callback Phase", "/auth/test/callback", env);
            expect(strategy().lastEnv!["omniauth.origin"]).toBe(
              "http://example.com/sub_uri/origin",
            );
          });
        });
      });
    });

    describe("default paths", () => {
      it("uses the default request path", async () => {
        await callExpectingFail("Request Phase");
      });
      it("is case insensitive on request path", async () => {
        await callExpectingFail("Request Phase", "/AUTH/Test");
      });
      it("is case insensitive on callback path", async () => {
        await callExpectingFail("Callback Phase", "/AUTH/TeSt/CaLlBAck");
      });
      it("runs the callback phase when the callback path has a format suffix", async () => {
        await callExpectingFail("Callback Phase", "/auth/test/callback.json");
      });
      it("does not run the callback phase for a longer path that starts with the callback path", async () => {
        const failBang = receiveFail();
        await call("/auth/test/callbacks");
        expect(failBang).not.toHaveBeenCalled();
      });
      it("uses the default callback path", async () => {
        await callExpectingFail("Callback Phase", "/auth/test/callback");
      });
      it("strips trailing spaces on request", async () => {
        await callExpectingFail("Request Phase", "/auth/test/");
      });
      it("strips trailing spaces on callback", async () => {
        await callExpectingFail("Callback Phase", "/auth/test/callback/");
      });

      describe("callback_url", () => {
        it("uses the default callback_path", async () => {
          const fullHost = vi.spyOn(strategy(), "fullHost").mockReturnValue("http://example.com");
          await callExpectingFail("Request Phase");
          expect(strategy().callbackUrl()).toBe("http://example.com/auth/test/callback");
          expect(fullHost).toHaveBeenCalledOnce();
        });
        it("preserves the query parameters", async () => {
          vi.spyOn(strategy(), "fullHost").mockReturnValue("http://example.com");
          await rescueRuntimeError(() => call("/auth/test", { QUERY_STRING: "id=5" }));
          expect(strategy().callbackUrl()).toBe("http://example.com/auth/test/callback?id=5");
        });
        it("consider script name", async () => {
          vi.spyOn(strategy(), "fullHost").mockReturnValue("http://example.com");
          await rescueRuntimeError(() => call("/auth/test", { SCRIPT_NAME: "/sub_uri" }));
          expect(strategy().callbackUrl()).toBe("http://example.com/sub_uri/auth/test/callback");
        });
      });
    });

    describe(":form option", () => {
      it("calls through to the supplied form option if one exists", async () => {
        strategy().options.set("form", (_env: Env) => "Called me!");
        expect(await call("/auth/test")).toBe("Called me!");
      });
      it("calls through to the app if :form => true is set as an option", async () => {
        strategy().options.set("form", true);
        expect(await call("/auth/test")).toEqual(app(makeEnv("/auth/test")));
      });
    });

    describe("dynamic paths", () => {
      it("runs the request phase if the custom request path evaluator is truthy", async () => {
        options = { requestPath: (_env: Env) => true };
        await callExpectingFail("Request Phase", "/asoufibasfi");
      });
      it("runs the callback phase if the custom callback path evaluator is truthy", async () => {
        options = { callbackPath: (_env: Env) => true };
        await callExpectingFail("Callback Phase", "/asoufiasod");
      });
      it("provides a custom callback path if request_path evals to a string", () => {
        const strategyInstance = new (freshStrategy())(null, {
          requestPath: (_env: Env) => "/auth/boo/callback/22",
        });
        expect(strategyInstance.callbackPath()).toBe("/auth/boo/callback/22");
      });
      it("uses the default callback path if request_path does not eval to a string", () => {
        const strategyInstance = new ExampleStrategy(app, { requestPath: (_env: Env) => true });
        expect(strategyInstance.callbackPath()).toBe("/auth/test/callback");
      });
      it("correctly reports the callback path when the custom callback path evaluator is truthy", async () => {
        const strategyInstance = new ExampleStrategy(app, {
          callbackPath: (env: Env) => env["PATH_INFO"] === "/auth/bish/bosh/callback",
        });
        const failBang = receiveFail(strategyInstance);
        await strategyInstance.call(makeEnv("/auth/bish/bosh/callback"));
        expectFail(failBang, "Callback Phase");
        expect(strategyInstance.callbackPath()).toBe("/auth/bish/bosh/callback");
      });
    });

    describe("custom paths", () => {
      it("uses a custom request_path if one is provided", async () => {
        options = { requestPath: "/awesome" };
        await callExpectingFail("Request Phase", "/awesome");
      });
      it("uses a custom callback_path if one is provided", async () => {
        options = { callbackPath: "/radical" };
        await callExpectingFail("Callback Phase", "/radical");
      });

      describe("callback_url", () => {
        it("uses a custom callback_path if one is provided", async () => {
          options = { callbackPath: "/radical" };
          const fullHost = vi.spyOn(strategy(), "fullHost").mockReturnValue("http://example.com");
          await callExpectingFail("Callback Phase", "/radical");
          expect(strategy().callbackUrl()).toBe("http://example.com/radical");
          expect(fullHost).toHaveBeenCalledOnce();
        });
        it("preserves the query parameters", async () => {
          options = { callbackPath: "/radical" };
          vi.spyOn(strategy(), "fullHost").mockReturnValue("http://example.com");
          await rescueRuntimeError(() => call("/auth/test", { QUERY_STRING: "id=5" }));
          expect(strategy().callbackUrl()).toBe("http://example.com/radical?id=5");
        });
      });
    });

    describe("custom prefix", () => {
      beforeEach(() => {
        options = { pathPrefix: "/wowzers" };
      });
      it("uses a custom prefix for request", async () => {
        await callExpectingFail("Request Phase", "/wowzers/test");
      });
      it("uses a custom prefix for callback", async () => {
        await callExpectingFail("Callback Phase", "/wowzers/test/callback");
      });

      describe("callback_url", () => {
        it("uses a custom prefix", async () => {
          const fullHost = vi.spyOn(strategy(), "fullHost").mockReturnValue("http://example.com");
          await callExpectingFail("Request Phase", "/wowzers/test");
          expect(strategy().callbackUrl()).toBe("http://example.com/wowzers/test/callback");
          expect(fullHost).toHaveBeenCalledOnce();
        });
        it("preserves the query parameters", async () => {
          vi.spyOn(strategy(), "fullHost").mockReturnValue("http://example.com");
          await rescueRuntimeError(() => call("/auth/test", { QUERY_STRING: "id=5" }));
          expect(strategy().callbackUrl()).toBe("http://example.com/wowzers/test/callback?id=5");
        });
      });
    });

    describe("with relative url root", () => {
      const props = { SCRIPT_NAME: "/myapp" };

      it("accepts the request", async () => {
        await callExpectingFail("Request Phase", "/auth/test", props);
        expect(strategy().requestPath()).toBe("/myapp/auth/test");
      });
      it("accepts the callback", async () => {
        await callExpectingFail("Callback Phase", "/auth/test/callback", props);
      });

      describe("callback_url", () => {
        it("redirects to the correctly prefixed callback", async () => {
          const fullHost = vi.spyOn(strategy(), "fullHost").mockReturnValue("http://example.com");
          await callExpectingFail("Request Phase", "/auth/test", props);
          expect(strategy().callbackUrl()).toBe("http://example.com/myapp/auth/test/callback");
          expect(fullHost).toHaveBeenCalledOnce();
        });
      });

      describe("custom request", () => {
        beforeEach(() => {
          options = { requestPath: "/myapp/override", callbackPath: "/myapp/override/callback" };
        });
        it("does not prefix a custom request path", async () => {
          const fullHost = vi.spyOn(strategy(), "fullHost").mockReturnValue("http://example.com");
          expect(strategy().requestPath()).toBe("/myapp/override");
          await callExpectingFail("Request Phase", "/override", props);
          expect(strategy().callbackUrl()).toBe("http://example.com/myapp/override/callback");
          expect(fullHost).toHaveBeenCalledOnce();
        });
      });

      describe("error during call_app!", () => {
        class OtherPhaseStrategy extends ExampleStrategy {
          otherPhase(): Promise<unknown> {
            return this.callAppBang();
          }
        }

        class AppError extends StandardError {}
        const otherPhaseStrategy = () =>
          new OtherPhaseStrategy((_env: Env) => {
            throw new AppError("Some error in the app!");
          });
        it("raises the application error", async () => {
          await expect(otherPhaseStrategy().call(makeEnv("/some/path"))).rejects.toThrow(
            new AppError("Some error in the app!"),
          );
        });
        it("clears the app error flag before re-raising the error", async () => {
          const s = otherPhaseStrategy();
          const env = { ...makeEnv(), "omniauth.error.app": true };
          s.env = env;
          const error = new AppError("Some error in the app!");
          await expect(s.handlePhaseError(error)).rejects.toThrow(error);
          expect(env).not.toHaveKey("omniauth.error.app");
        });
      });

      describe("error during auth phase", () => {
        class AuthError extends StandardError {}
        class SomeStrategy extends ExampleStrategy {
          async requestPhase(): Promise<unknown> {
            throw new AuthError("Some error in authentication");
          }
        }

        it("passes the error to fail!()", async () => {
          const s = new SomeStrategy(app);
          const failBang = receiveFail(s);
          await s.call(makeEnv("/auth/test", props));
          expectFail(failBang, "Some error in authentication", AuthError);
        });
      });
    });

    describe("request method restriction", () => {
      beforeAll(() => {
        OmniAuth.config().allowedRequestMethods = ["put", "post"];
      });
      it("does not allow a request method of the wrong type", async () => {
        await expect(call("/auth/test", { REQUEST_METHOD: "GET" })).resolves.not.toThrow();
      });
      it("allows a request method of the correct type", async () => {
        await callExpectingFail("Request Phase", "/auth/test");
      });

      afterAll(() => {
        OmniAuth.config().allowedRequestMethods = ["post"];
      });
    });

    describe("phase hooks", () => {
      afterEach(() => {
        OmniAuth.config().setBeforeRequestPhase(null);
        OmniAuth.config().setAfterRequestPhase(null);
        OmniAuth.config().setBeforeCallbackPhase(null);
      });
      it("skips a hook that is set to false", async () => {
        try {
          OmniAuth.config().setRequestValidationPhase(false as never);
          await callExpectingFail("Request Phase", "/auth/test");
        } finally {
          OmniAuth.config().setRequestValidationPhase(null);
        }
      });
      it("calls the before and after request phase hooks", async () => {
        options = { form: (_env: Env) => [200, {}, ["form"]] };
        OmniAuth.config().beforeRequestPhase((env: Env) => (env["before_request"] = true));
        OmniAuth.config().afterRequestPhase((env: Env) => (env["after_request"] = true));
        const env = makeEnv("/auth/test");
        await strategy().call(env);
        expect(env).toInclude({ before_request: true, after_request: true });
      });
      it("calls the before callback phase hook", async () => {
        OmniAuth.config().beforeCallbackPhase((env: Env) => (env["before_callback"] = true));
        await callExpectingFail("Callback Phase", "/auth/test/callback");
        expect(strategy().lastEnv!["before_callback"]).toBe(true);
      });
    });

    describe("phase details", () => {
      const onFailure = (env: Env) => [401, {}, [String(env["omniauth.error.type"])]];
      let debug: MockInstance;

      beforeEach(() => {
        vi.spyOn(OmniAuth.config(), "onFailure").mockReturnValue(onFailure);
        debug = vi.spyOn(OmniAuth.logger(), "debug").mockReturnValue(true);
      });
      it("passes requests outside of its paths to the app with the env", async () => {
        const app = (env: Env) => [200, {}, [env["PATH_INFO"]]];
        const env = makeEnv("/elsewhere");
        expect(await new ExampleStrategy(app).call(env)).toEqual([200, {}, ["/elsewhere"]]);
        expect(env).not.toHaveKey("omniauth.strategy");
      });
      it("sets omniauth.strategy on its own paths", async () => {
        const env = makeEnv("/auth/test");
        await strategy().call(env);
        expect(env["omniauth.strategy"]).toBe(strategy());
      });
      it("runs other_phase for requests outside of its paths when defined", async () => {
        const klass = class extends ExampleStrategy {
          otherPhase(): unknown {
            return [200, {}, ["other phase"]];
          }
        };
        expect(await new klass(app).call(makeEnv("/elsewhere"))).toEqual([
          200,
          {},
          ["other phase"],
        ]);
      });
      it("passes the env to mock_call! in test mode", async () => {
        try {
          OmniAuth.config().testMode = true;
          const env = makeEnv("/elsewhere");
          const mockCallBang = vi.spyOn(strategy(), "mockCallBang").mockResolvedValue("mocked");
          expect(await strategy().call(env)).toBe("mocked");
          expect(mockCallBang).toHaveBeenCalledExactlyOnceWith(env);
        } finally {
          OmniAuth.config().testMode = false;
        }
      });
      it("does not warn about GET requests when only POST is allowed", async () => {
        const log = vi.spyOn(strategy(), "log").mockReturnValue(null);
        await call();
        expect(log).not.toHaveBeenCalledWith("warn", expect.stringMatching(/GET/));
      });

      describe("on the request path", () => {
        it("logs the start of the request phase", async () => {
          await call();
          expect(debug).toHaveBeenCalledWith("(test) Request phase initiated.");
        });
        it("stores the query and form params in the session", async () => {
          const env = makeEnv("/auth/test", {
            QUERY_STRING: "foo=bar",
            "rack.input": new StringIO("baz=qux"),
          });
          await strategy().call(env);
          expect(sessionOf(env)["omniauth.params"]).toEqual({
            foo: "bar",
            baz: "qux",
          });
        });
        it("does not store the authenticity token in the session", async () => {
          const env = makeEnv("/auth/test", {
            "rack.input": new StringIO("authenticity_token=secret&baz=qux"),
          });
          await strategy().call(env);
          expect(sessionOf(env)["omniauth.params"]).toEqual({ baz: "qux" });
        });
        it("runs the setup phase", async () => {
          options = { setup: (env: Env) => (env["setup_ran"] = env["PATH_INFO"]) };
          const env = makeEnv();
          await strategy().call(env);
          expect(env["setup_ran"]).toBe("/auth/test");
        });
        it("fails with :authenticity_error when the request validation phase rejects the request", async () => {
          try {
            const error = new OmniAuth.AuthenticityError("bad token");
            OmniAuth.config().setRequestValidationPhase((_env: Env) => {
              throw error;
            });
            const env = makeEnv();
            expect(await strategy().call(env)).toEqual([401, {}, ["authenticity-error"]]);
            expect(env["omniauth.error"]).toBe(error);
          } finally {
            OmniAuth.config().setRequestValidationPhase(null);
          }
        });
        it("renders a form from a Rack endpoint, passing it the env", async () => {
          options = { form: (env: Env) => [200, {}, [env["PATH_INFO"]]] };
          expect(await call()).toEqual([200, {}, ["/auth/test"]]);
          expect(debug).toHaveBeenCalledWith("(test) Rendering form from supplied Rack endpoint.");
        });
        it("renders a form from the app when :form is true", async () => {
          const calls: unknown[] = [];
          const app = (env: Env) => {
            calls.push(env["PATH_INFO"]);
            return [200, {}, ["app form"]];
          };
          const strategy = new ExampleStrategy(app, { form: true });

          expect(await strategy.call(makeEnv())).toEqual([200, {}, ["app form"]]);
          expect(calls).toEqual(["/auth/test"]);
          expect(debug).toHaveBeenCalledWith("(test) Rendering form from underlying application.");
        });
        it("returns the response of the app when :form is true", async () => {
          const app = (env: Env) => [200, {}, [`form for ${env["PATH_INFO"] as string}`]];
          const strategy = new ExampleStrategy(app, { form: true });
          strategy.env = makeEnv();
          expect(await strategy.requestResponse()).toEqual([200, {}, ["form for /auth/test"]]);
        });
        it("runs the request phase when :form is false", async () => {
          options = { form: false };
          expect(await call()).toEqual([401, {}, ["Request Phase"]]);
        });
        it("does not store the referer as the origin when origin_param is disabled", async () => {
          options = { originParam: false };
          const env = makeEnv("/auth/test", { HTTP_REFERER: "http://example.com/origin" });
          await strategy().call(env);
          expect(env["rack.session"]).not.toHaveKey("omniauth.origin");
        });
        it("does not store the referer as the origin when it is the request path", async () => {
          const env = makeEnv("/auth/test", { HTTP_REFERER: "http://example.com/auth/test" });
          await strategy().call(env);
          expect(env["rack.session"]).not.toHaveKey("omniauth.origin");
        });
        it("stores the referer as the origin when the origin param has no value", async () => {
          const env = makeEnv("/auth/test", {
            QUERY_STRING: "origin",
            HTTP_REFERER: "http://example.com/origin",
          });
          await strategy().call(env);
          expect(sessionOf(env)["omniauth.origin"]).toBe("http://example.com/origin");
        });
        it("does not store a referer whose scheme could execute as script", async () => {
          const env = makeEnv("/auth/test", { HTTP_REFERER: "javascript:alert(document.cookie)" });
          await strategy().call(env);
          expect(env["rack.session"]).not.toHaveKey("omniauth.origin");
        });
        it("stores the referer unchanged when it is valid", async () => {
          const referer = "http://example.com/origin";
          const env = makeEnv("/auth/test", { HTTP_REFERER: referer });
          await strategy().call(env);
          expect(sessionOf(env)["omniauth.origin"]).toBe(referer);
        });
        it("scrubs a referer with invalid bytes instead of raising", async () => {
          const env = makeEnv("/auth/test", {
            HTTP_REFERER: new Uint8Array([
              ...new TextEncoder().encode("http://example.com/"),
              0xff,
            ]),
          });
          await strategy().call(env);
          expect(sessionOf(env)["omniauth.origin"]).toEqual("http://example.com/\u{fffd}");
        });

        it("treats the request path literally rather than as a regexp", async () => {
          options = { requestPath: "/auth/te.t" };
          const env = makeEnv("/auth/te.t", { HTTP_REFERER: "http://example.com/auth/test" });
          await strategy().call(env);
          expect(sessionOf(env)["omniauth.origin"]).toBe("http://example.com/auth/test");
        });
        it("only skips a referer that ends with the request path", async () => {
          const env = makeEnv("/auth/test", {
            HTTP_REFERER: "http://example.com/auth/test\n/origin",
          });
          await strategy().call(env);
          expect(sessionOf(env)["omniauth.origin"]).toBe("http://example.com/auth/test\n/origin");
        });
      });

      describe("on the callback path", () => {
        it("logs the start of the callback phase", async () => {
          await call("/auth/test/callback");
          expect(debug).toHaveBeenCalledWith("(test) Callback phase initiated.");
        });
        it("runs the setup phase", async () => {
          options = { setup: (env: Env) => (env["setup_ran"] = env["PATH_INFO"]) };
          const env = makeEnv("/auth/test/callback");
          await strategy().call(env);
          expect(env["setup_ran"]).toBe("/auth/test/callback");
        });
        it("moves omniauth.params from the session to the env", async () => {
          const env = makeEnv("/auth/test/callback", {
            "rack.session": { "omniauth.params": { foo: "bar" } },
          });
          await strategy().call(env);
          expect(env["omniauth.params"]).toEqual({ foo: "bar" });
          expect(env["rack.session"]).not.toHaveKey("omniauth.params");
        });
        it("sets omniauth.params to an empty hash when none are stored", async () => {
          const env = makeEnv("/auth/test/callback");
          await strategy().call(env);
          expect(env["omniauth.params"]).toEqual({});
        });
        it("moves omniauth.origin from the session to the env", async () => {
          const env = makeEnv("/auth/test/callback", {
            "rack.session": { "omniauth.origin": "/origin" },
          });
          await strategy().call(env);
          expect(env["omniauth.origin"]).toBe("/origin");
          expect(env["rack.session"]).not.toHaveKey("omniauth.origin");
        });
      });

      describe("with several allowed request methods", () => {
        let oldMethods: string[];
        beforeEach(() => {
          oldMethods = OmniAuth.config().allowedRequestMethods;
          OmniAuth.config().allowedRequestMethods = ["get", "post"];
        });
        afterEach(() => {
          OmniAuth.config().allowedRequestMethods = oldMethods;
        });
        it("lists them all in response to an OPTIONS request", async () => {
          const response = await call("/auth/test", { REQUEST_METHOD: "OPTIONS" });
          expect(response).toEqual([200, { Allow: "GET, POST" }, []]);
        });
      });
    });

    describe("receiving an OPTIONS request", () => {
      describe("to the request path", () => {
        const response = () => call("/auth/test", { REQUEST_METHOD: "OPTIONS" });
        it("responds with 200", async () => {
          expect((await response())[0]).toBe(200);
        });
        it("sets the Allow header properly", async () => {
          expect((await response())[1]["Allow"]).toBe("POST");
        });
      });

      describe("to the request path", () => {
        const response = () => call("/auth/test/callback", { REQUEST_METHOD: "OPTIONS" });
        it("responds with 200", async () => {
          expect((await response())[0]).toBe(200);
        });
        it("sets the Allow header properly", async () => {
          expect((await response())[1]["Allow"]).toBe("POST");
        });
      });

      describe("to some other path", () => {
        it("does not short-circuit the request", async () => {
          const env = makeEnv("/other", { REQUEST_METHOD: "OPTIONS" });
          expect(await strategy().call(env)).toEqual(app(env));
        });
      });

      describe("with a before_options_phase hook", () => {
        afterEach(() => OmniAuth.config().setBeforeOptionsPhase(null));

        it("calls the hook", async () => {
          OmniAuth.config().beforeOptionsPhase((env: Env) => (env["options_hook"] = true));
          const env = makeEnv("/auth/test", { REQUEST_METHOD: "OPTIONS" });
          await strategy().call(env);
          expect(env["options_hook"]).toBe(true);
        });
      });
    });

    describe("options mutation", () => {
      beforeEach(() => {
        options = { dup: true };
      });

      describe("in request phase", () => {
        it("does not affect original options", async () => {
          options!["testOption"] = true;
          options!["mutateOnRequest"] = (options: Options) => options.delete("testOption");
          await call();
          expect(strategy().options).toHaveKey("testOption");
        });
        it("does not affect deep options", async () => {
          options!["deepOption"] = { testOption: true };
          options!["mutateOnRequest"] = (options: Options) =>
            (options.get("deepOption") as Options).delete("testOption");
          await call();
          expect(strategy().options.get("deepOption")).toHaveKey("testOption");
        });
      });

      describe("in callback phase", () => {
        it("does not affect original options", async () => {
          options!["testOption"] = true;
          options!["mutateOnCallback"] = (options: Options) => options.delete("testOption");
          await call("/auth/test/callback", { REQUEST_METHOD: "POST" });
          expect(strategy().options).toHaveKey("testOption");
        });
        it("does not affect deep options", async () => {
          options!["deepOption"] = { testOption: true };
          options!["mutateOnCallback"] = (options: Options) =>
            (options.get("deepOption") as Options).delete("testOption");
          await call("/auth/test/callback", { REQUEST_METHOD: "POST" });
          expect(strategy().options.get("deepOption")).toHaveKey("testOption");
        });
      });
    });

    describe("test mode", () => {
      const mockAuth = () => OmniAuth.config().mockAuth as Record<string, unknown>;
      const session = () => strategy().env["rack.session"] as Env;

      beforeEach(() => {
        app = (_env: Env) => [404, { "Content-Type": "text/html" }, []];
        OmniAuth.config().testMode = true;
      });
      it("short circuits the request phase entirely", async () => {
        const response = await call();
        expect(response[0]).toBe(302);
        expect(response[1]["location"]).toBe("/auth/test/callback");
      });
      it("doesn't short circuit the request if request method is not allowed", async () => {
        const response = await call("/auth/test", { REQUEST_METHOD: "DELETE" });
        expect(response[0]).toBe(404);
      });
      it("is case insensitive on request path", async () => {
        expect((await call("/AUTH/Test"))[0]).toBe(302);
      });
      it("respects SCRIPT_NAME (a.k.a. BaseURI)", async () => {
        const response = await call("/auth/test", { SCRIPT_NAME: "/sub_uri" });
        expect(response[1]["location"]).toBe("/sub_uri/auth/test/callback");
      });
      it("redirects on failure", async () => {
        const response = (await rbProcCall(
          OmniAuth.config().onFailure(),
          makeEnv("/auth/test", { "omniauth.error.type": "error" }),
        )) as [number, Env];
        expect(response[0]).toBe(302);
        expect(response[1]["location"]).toBe("/auth/failure?message=error");
      });
      it("respects SCRIPT_NAME (a.k.a. BaseURI) on failure", async () => {
        const response = (await rbProcCall(
          OmniAuth.config().onFailure(),
          makeEnv("/auth/test", { SCRIPT_NAME: "/sub_uri", "omniauth.error.type": "error" }),
        )) as [number, Env];
        expect(response[0]).toBe(302);
        expect(response[1]["location"]).toBe("/sub_uri/auth/failure?message=error");
      });
      it("is case insensitive on callback path", async () => {
        expect((await call("/AUTH/TeSt/CaLlBAck"))[0]).toBe((await call("/auth/test/callback"))[0]);
      });
      it("sets omniauth.auth when the callback path has a format suffix", async () => {
        mockAuth()["test"] = { uid: "abc" };
        await call("/auth/test/callback.json");
        expect((strategy().env["omniauth.auth"] as Env)["uid"]).toBe("abc");
      });
      it("maintains host and port", async () => {
        const response = await call("/auth/test", {
          "rack.url_scheme": "http",
          SERVER_NAME: "example.org",
          SERVER_PORT: 9292,
        });
        expect(response[1]["location"]).toBe("http://example.org:9292/auth/test/callback");
      });
      it("maintains query string parameters", async () => {
        const response = await call("/auth/test", { QUERY_STRING: "cheese=stilton" });
        expect(response[1]["location"]).toBe("/auth/test/callback?cheese=stilton");
      });
      it("does not short circuit requests outside of authentication", async () => {
        expect(await call("/")).toEqual(app(makeEnv("/")));
      });
      it("responds with the default hash if none is set", async () => {
        mockAuth()["test"] = null;
        await call("/auth/test/callback");
        expect((strategy().env["omniauth.auth"] as AuthHash).get("uid")).toBe("1234");
      });
      it("responds with a provider-specific hash if one is set", async () => {
        mockAuth()["test"] = {
          uid: "abc",
        };
        await call("/auth/test/callback");
        expect((strategy().env["omniauth.auth"] as Env)["uid"]).toBe("abc");
      });
      it("simulates login failure if mocked data is set as a symbol", async () => {
        mockAuth()["test"] = "invalid_credentials";
        await call("/auth/test/callback");
        expect(strategy().env["omniauth.error.type"]).toBe("invalid_credentials");
      });

      describe("omniauth.origin", () => {
        describe("disabled", () => {
          it("does not set omniauth.origin", async () => {
            options = { originParam: false };
            await call("/auth/test", { HTTP_REFERER: "http://example.com/origin" });
            expect(session()["omniauth.origin"] ?? null).toBeNull();
          });
        });

        describe("default flow", () => {
          it("sets omniauth.origin to the HTTP_REFERER on the request phase by default", async () => {
            await call("/auth/test", { HTTP_REFERER: "http://example.com/origin" });
            expect(session()["omniauth.origin"]).toBe("http://example.com/origin");
          });
          it("sets omniauth.origin from the params if provided", async () => {
            await call("/auth/test", { QUERY_STRING: "origin=/foo" });
            expect(session()["omniauth.origin"]).toBe("/foo");
          });
        });

        describe("custom", () => {
          it("sets omniauth.origin from a custom param", async () => {
            options = { originParam: "return" };
            await call("/auth/test", { QUERY_STRING: "return=/foo" });
            expect(session()["omniauth.origin"]).toBe("/foo");
          });
        });
      });
      it("turns omniauth.origin into an env variable on the callback phase", async () => {
        mockAuth()["test"] = {};
        await call("/auth/test/callback", {
          "rack.session": { "omniauth.origin": "http://example.com/origin" },
        });
        expect(strategy().env["omniauth.origin"]).toBe("http://example.com/origin");
      });
      it("does not override omniauth.origin if already set on the callback phase", async () => {
        await call("/auth/test/callback", {
          "rack.session": { "omniauth.origin": "http://example.com/origin" },
          "omniauth.origin": "/foo",
        });
        expect(strategy().env["omniauth.origin"]).toBe("/foo");
        expect(session()["omniauth.origin"] ?? null).toBeNull();
      });
      it("executes callback hook when a failure is mocked", async () => {
        mockAuth()["test"] = "invalid_credentials";
        OmniAuth.config().beforeCallbackPhase((env: Env) => {
          env["foobar"] = "baz";
        });
        await call("/auth/test/callback");
        expect(strategy().env["foobar"]).toBe("baz");
        expect(strategy().env["omniauth.error.type"]).toBe("invalid_credentials");
      });
      it("executes callback hook on the callback phase", async () => {
        mockAuth()["test"] = {};
        OmniAuth.config().beforeCallbackPhase((env: Env) => {
          env["foobar"] = "baz";
        });
        await call("/auth/test/callback", {
          "rack.session": { "omniauth.origin": "http://example.com/origin" },
        });
        expect(strategy().env["foobar"]).toBe("baz");
      });
      it("sets omniauth.params with query params on the request phase", async () => {
        mockAuth()["test"] = {};
        await call("/auth/test", { QUERY_STRING: "foo=bar", "rack.input": new StringIO("") });
        expect(session()["omniauth.params"]).toEqual({ foo: "bar" });
      });
      it("sets omniauth.params with form params but not the authenticity token on the request phase", async () => {
        mockAuth()["test"] = {};
        const props = {
          REQUEST_METHOD: "POST",
          "rack.input": new StringIO("foo=bar&authenticity_token=secret"),
        };
        await call("/auth/test", props);
        expect(session()["omniauth.params"]).toEqual({ foo: "bar" });
      });
      it("executes request hook on the request phase", async () => {
        mockAuth()["test"] = {};
        OmniAuth.config().beforeRequestPhase((env: Env) => {
          env["foobar"] = "baz";
        });
        await call("/auth/test", { QUERY_STRING: "foo=bar" });
        expect(strategy().env["foobar"]).toBe("baz");
      });
      it("executes after request hook on the request phase", async () => {
        mockAuth()["test"] = {};
        OmniAuth.config().afterRequestPhase((env: Env) => {
          env["after_request"] = "executed";
        });
        await call("/auth/test", { QUERY_STRING: "foo=bar" });
        expect(strategy().env["after_request"]).toBe("executed");
      });
      it("turns omniauth.params into an env variable on the callback phase", async () => {
        mockAuth()["test"] = {};
        await call("/auth/test/callback", {
          "rack.session": { "omniauth.params": { foo: "bar" } },
        });
        expect(strategy().env["omniauth.params"]).toEqual({ foo: "bar" });
      });
      it("sets omniauth.origin to nil on the callback phase if the stored origin is blank", async () => {
        mockAuth()["test"] = {};
        await call("/auth/test/callback", { "rack.session": { "omniauth.origin": "" } });
        expect(strategy().env["omniauth.origin"]).toBeNull();
      });
      it("executes the request validation phase on the request phase", async () => {
        try {
          OmniAuth.config().setRequestValidationPhase((env: Env) => (env["validated"] = true));
          await call();
          expect(strategy().env["validated"]).toBe(true);
        } finally {
          OmniAuth.config().setRequestValidationPhase(null);
        }
      });

      describe("when the app raises an error on the callback phase", () => {
        beforeEach(() => {
          app = (_env: Env) => {
            throw new ArgumentError("app error");
          };
        });
        it("re-raises the error instead of calling fail!", async () => {
          mockAuth()["test"] = {};
          const failBang = receiveFail();
          await expect(call("/auth/test/callback")).rejects.toThrow(new ArgumentError("app error"));
          expect(failBang).not.toHaveBeenCalled();
        });
      });
      it("rescues errors in request_call", async () => {
        vi.spyOn(strategy(), "mockRequestCall").mockRejectedValue(new StandardError("Oh no"));
        await callExpectingFail("Oh no");
      });

      afterEach(() => {
        OmniAuth.config().testMode = false;
        OmniAuth.config().setBeforeCallbackPhase(null);
        OmniAuth.config().setBeforeRequestPhase(null);
        OmniAuth.config().setAfterRequestPhase(null);
        delete mockAuth()["test"];
      });
    });
  });
});
