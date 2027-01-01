import { Session } from "node:inspector";
import { runInThisContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { ArgumentError } from "../lib/argument-error.js";
import { rbEqq } from "../lib/rb-equal.js";
import {
  excBacktraceLocations,
  Location,
  rbFCaller,
  rbFCallerLocations,
} from "../lib/backtrace-location.js";
import {
  Method,
  iseqLocationSetup,
  rbCheckArity,
  rbIseqMinMaxArity,
  rbIseqParameters,
  rbObjMethod,
  rbObjMethods,
  rbProcArity,
  rbProcLocation,
} from "../lib/method.js";
import { extend, rbObjClone, rbObjIsKindOf } from "../lib/include.js";
import { NameError } from "../lib/name-error.js";
import { TypeError } from "../lib/type-error.js";

describe("rbObjMethod", () => {
  class Missing {
    respondToMissing(method: string): boolean {
      return method === "forwarded";
    }

    methodMissing(method: string, ...args: unknown[]): unknown {
      return [method, ...args];
    }
  }

  it("binds a method_missing-backed Method when respond_to_missing? answers", () => {
    const method = rbObjMethod(new Missing(), "forwarded");
    expect(method.name()).toEqual("forwarded");
    expect(method.call(1)).toEqual(["forwarded", 1]);
  });

  it("takes the name as a Symbol or a String, and raises TypeError for anything else", () => {
    const obj = {
      check(): string {
        return "checked";
      },
    };
    expect(rbObjMethod(obj, ":check").name()).toEqual("check");
    expect(rbObjMethod(obj, "check").call()).toEqual("checked");
    expect(() => rbObjMethod(obj, 1)).toThrow(TypeError);
    expect(() => rbObjMethod(obj, 1)).toThrow("1 is not a symbol nor a string");
  });

  it("raises NameError for a name the receiver does not answer", () => {
    expect(() => rbObjMethod(new Missing(), "nope")).toThrow(NameError);
    expect(() => rbObjMethod(new Missing(), "nope")).toThrow(
      "undefined method 'nope' for an instance of Missing",
    );
  });
});

describe("Method#===", () => {
  it("calls the method and reads its result with Ruby truthiness", () => {
    const obj = { self: (value: unknown) => value };
    expect(rbEqq(rbObjMethod(obj, "self"), 0)).toBe(true);
    expect(rbEqq(rbObjMethod(obj, "self"), null)).toBe(false);
  });
});

describe("Method#arity", () => {
  const arity = (fn: (...args: never[]) => unknown) => new Method(null, "m", fn as never).arity();

  it("counts required parameters and answers -min-1 once an optional or rest appears", () => {
    expect(arity(function (_a: unknown) {})).toBe(1);
    expect(arity(function (_a: unknown, _b = {}) {})).toBe(-2);
    expect(arity((...a: unknown[]) => a)).toBe(-1);
    expect(arity(() => 1)).toBe(0);
    expect(arity((a: unknown) => a)).toBe(1);
    expect(arity(async (a: unknown, b: unknown) => [a, b])).toBe(2);
    expect(arity(async (a: unknown) => a)).toBe(1);
    expect(arity(((a: unknown, b: unknown) => [a, b]).bind(null))).toBe(2);
    expect(arity(Object.defineProperty(() => 1, "arity", { value: () => -3 }))).toBe(-3);
  });

  it("reads method shorthand and async method forms", () => {
    const obj = {
      one(gid: unknown) {
        return gid;
      },
      async two(gid: unknown, options = {}) {
        return [gid, options];
      },
      async three({ a }: { a: unknown }, [b]: unknown[] = []) {
        return [a, b];
      },
    };
    expect(rbObjMethod(obj, "one").arity()).toBe(1);
    expect(rbObjMethod(obj, "two").arity()).toBe(-2);
    expect(rbObjMethod(obj, "three").arity()).toBe(-2);
  });

  it("answers -1 for a method_missing-backed Method", () => {
    const target = {
      respondToMissing: () => true,
      methodMissing: (...args: unknown[]) => args,
    };
    expect(rbObjMethod(target, "anything").arity()).toBe(-1);
  });
});

describe("rbCheckArity", () => {
  it("raises MRI's wrong number of arguments for a fixed, optional or rest list", () => {
    expect(() => rbCheckArity(function (_a: unknown) {}, 0)).toThrow(ArgumentError);
    expect(() => rbCheckArity(function (_a: unknown) {}, 0)).toThrow(
      "wrong number of arguments (given 0, expected 1)",
    );
    expect(() => rbCheckArity(function (_a: unknown, _b = {}) {}, 3)).toThrow(
      "wrong number of arguments (given 3, expected 1..2)",
    );
    expect(() => rbCheckArity((_a: unknown, ..._b: unknown[]) => 1, 0)).toThrow(
      "wrong number of arguments (given 0, expected 1+)",
    );
    expect(() => rbCheckArity(() => 1, 1)).toThrow(
      "wrong number of arguments (given 1, expected 0)",
    );
  });

  it("counts positional arguments alone and names required keywords when keywords are passed", () => {
    const required = (_a: unknown, { b }: { b?: unknown } = {}) => b;
    expect(() => rbCheckArity(required, 1, true)).not.toThrow();
    expect(() => rbCheckArity(required, 2, true)).toThrow(
      "wrong number of arguments (given 2, expected 1; required keyword: b)",
    );
    const optional = (_a: unknown, _b: unknown, { c = 1 }: { c?: unknown } = {}) => c;
    expect(() => rbCheckArity(optional, 2, true)).not.toThrow();
    expect(() => rbCheckArity(optional, 3, true)).toThrow(
      "wrong number of arguments (given 3, expected 2)",
    );
    expect(() => rbCheckArity((..._a: unknown[]) => 1, 7, true)).not.toThrow();
    expect(() => rbCheckArity((_a: unknown) => 1, 0, true)).not.toThrow();
    expect(() => rbCheckArity((_a: unknown) => 1, 1, true)).toThrow(
      "wrong number of arguments (given 2, expected 1)",
    );
  });

  it("counts a destructured parameter with defaults inside its pattern as required", () => {
    const min = rbIseqMinMaxArity;
    expect(min(({ a = 1 }: { a?: number }) => a)).toEqual([1, 1]);
    expect(min(([x = 1]: number[]) => x)).toEqual([1, 1]);
    expect(min(({ a = 1 }: { a?: number } = {}) => a)).toEqual([0, 1]);
    expect(min(async (a: unknown) => a)).toEqual([1, 1]);
    expect(min(new Function("return async x => x")())).toEqual([1, 1]);
    expect(
      min(function (a = "x, y = z", b = ")") {
        return [a, b];
      }),
    ).toEqual([0, 2]);
    expect(() => rbCheckArity(({ a = 1 }: { a?: number }) => a, 0)).toThrow(
      "wrong number of arguments (given 0, expected 1)",
    );
  });

  it("raises with a backtrace that begins at its caller", () => {
    const sender = (): void => rbCheckArity((a: unknown) => a, 0);
    const exc = (() => {
      try {
        return sender();
      } catch (e) {
        return e;
      }
    })();
    expect(excBacktraceLocations(exc as Error)![0].label).toBe("sender");
  });

  it("answers nothing when argc is in range", () => {
    expect(() => rbCheckArity(function (_a: unknown, _b = {}) {}, 1)).not.toThrow();
    expect(() => rbCheckArity(function (_a: unknown, _b = {}) {}, 2)).not.toThrow();
    expect(() => rbCheckArity((..._a: unknown[]) => 1, 7)).not.toThrow();
  });
});

describe("Method#source_location", () => {
  class Located {
    here(): void {}
    declare native: typeof Array.prototype.map;
  }
  Located.prototype.native = Array.prototype.map;
  iseqLocationSetup(Located.prototype.here, "located.ts", 12);

  it("answers the path and first line the body was set up with", () => {
    expect(rbObjMethod(new Located(), "here").sourceLocation()).toEqual(["located.ts", 12]);
  });

  it("answers nil for a body with no location", () => {
    expect(rbObjMethod(new Located(), "native").sourceLocation()).toBeNull();
  });

  it("answers the path and first line the engine compiled the body from", () => {
    const body = runInThisContext("\n\n(function () {})", { filename: "/app/compiled.js" });
    expect(rbProcLocation(body)).toEqual(["/app/compiled.js", 3]);
  });

  it("reads the path and first line back through the source map", () => {
    const map = btoa(JSON.stringify({ version: 3, sources: ["../lib/a.ts"], mappings: "AAIA" }));
    const body = runInThisContext(
      `(function () {})\n//# sourceMappingURL=data:application/json;base64,${map}`,
      { filename: "/app/dist/a.js" },
    );
    expect(rbProcLocation(body)).toEqual(["/app/lib/a.ts", 5]);
  });

  it("answers nil for one of ruby-compat's own methods", () => {
    expect(rbObjMethod(new Method(null, "x", () => 1), "arity").sourceLocation()).toBeNull();
  });

  it("answers the location of a body in another directory named ruby-compat/lib", () => {
    const body = runInThisContext("(function () {})", { filename: "/app/ruby-compat/lib/a.js" });
    expect(rbProcLocation(body)).toEqual(["/app/ruby-compat/lib/a.js", 1]);
  });

  it("reads each closure of one script at its own line", () => {
    const make = runInThisContext("(function (a) {\n  return a ? () => 1 :\n    () => 2;\n})", {
      filename: "/app/closures.js",
    });
    expect([make(true), make(false), make(true)].map((body) => rbProcLocation(body))).toEqual([
      ["/app/closures.js", 2],
      ["/app/closures.js", 3],
      ["/app/closures.js", 2],
    ]);
  });

  it.each(["Runtime.evaluate", "Runtime.getProperties"])(
    "answers nil when the inspector has no %s command",
    (missing) => {
      const post = Session.prototype.post as (...args: unknown[]) => void;
      const raised: unknown[] = [];
      const spy = vi.spyOn(Session.prototype, "post").mockImplementation(function (
        this: Session,
        ...args: unknown[]
      ) {
        if (args[0] !== missing) return post.apply(this, args);
        try {
          (args.at(-1) as (error: Error) => void)(new Error(`'${missing}' wasn't found`));
        } catch (e) {
          raised.push(e);
        }
      });
      try {
        expect(rbProcLocation(() => 1)).toBeNull();
        expect(spy).toHaveBeenCalledWith(missing, expect.anything(), expect.any(Function));
        expect(raised).toEqual([]);
      } finally {
        spy.mockRestore();
      }
    },
  );

  it("answers a Proc's path and first line", () => {
    expect(rbProcLocation(() => 1)![0]).toMatch(/method\.trails\.test\.ts$/);
  });
});

describe("rbObjMethods", () => {
  class Parent {
    inherited(): void {}
  }
  class Child extends Parent {
    title = "ivar";
    own(): void {}
  }

  it("lists singleton, class and ancestor methods, or the receiver's own class alone", () => {
    const child = Object.assign(new Child(), { singleton: () => 1 });
    expect(rbObjMethods(child)).toEqual(
      expect.arrayContaining(["singleton", "own", "inherited", "toString"]),
    );
    expect(rbObjMethods(child)).not.toContain("constructor");
    expect(rbObjMethods(child)).not.toContain("title");
    expect(rbObjMethods(child, false)).toEqual(["singleton", "own"]);
  });

  it("lists an attr_reader as the name and an attr_writer as the name with =", () => {
    const attrs = Object.defineProperties({}, { reader: { get: () => 1 }, writer: { set() {} } });
    expect(rbObjMethods(attrs)).toEqual(expect.arrayContaining(["reader", "writer="]));
    expect(rbObjMethods(attrs)).not.toContain("reader=");
    expect(rbObjMethods(attrs)).not.toContain("__proto__");
  });
});

describe("rbFCaller", () => {
  it("lists the frames above the method calling it", () => {
    const inner = (): string[] => rbFCaller();
    const caller = (function outer() {
      return inner();
    })();
    expect(caller[0]).toMatch(/:in `outer'$/);
    expect(caller.some((frame) => /:in `inner'$/.test(frame))).toBe(false);
  });
});

describe("Method#owner", () => {
  const M = {
    ds(): string {
      return "M";
    },
  };
  class B {
    declare static ds: () => string;
  }
  extend(B, M);
  class P extends B {
    static ds(): string {
      return "P";
    }
  }
  class Q extends B {}

  it("is the module an extended method came from", () => {
    expect(rbObjMethod(B, "ds").owner()).toBe(M);
    expect(rbObjMethod(Q, "ds").owner()).toBe(M);
  });

  it("is the class for a method of its singleton class", () => {
    expect(rbObjMethod(P, "ds").owner()).toBe(P);
  });

  it("is the class an instance method is defined in", () => {
    class Named {
      check(): void {}
    }
    expect(rbObjMethod(new Named(), "check").owner()).toBe(Named);
  });

  it("answers kind_of? for the modules a class was extended with", () => {
    expect(rbObjIsKindOf(B, rbObjMethod(Q, "ds").owner())).toBe(true);
    expect(rbObjIsKindOf(B, rbObjMethod(P, "ds").owner())).toBe(false);
    expect(rbObjIsKindOf(Q, M)).toBe(true);
    expect(rbObjIsKindOf(new B(), M)).toBe(false);
  });

  it("is the parent module for a member an extended module inherits", () => {
    const Parent = {
      inherited(): string {
        return "Parent";
      },
    };
    const Child = Object.create(Parent) as typeof Parent & { own(): string };
    Child.own = () => "Child";
    class Host {}
    extend(Host, Child);

    expect(rbObjMethod(Host, "inherited").owner()).toBe(Parent);
    expect(rbObjMethod(Host, "own").owner()).toBe(Child);
    expect(rbObjIsKindOf(Host, Parent)).toBe(true);
    expect(rbObjIsKindOf(Host, Child)).toBe(true);
    expect(rbObjIsKindOf(Host, {})).toBe(false);
  });

  it("is carried to a clone, which keeps its singleton class", () => {
    const host = extend({}, M);
    const clone = rbObjClone(host);

    expect(rbObjMethod(clone, "ds").owner()).toBe(M);
    expect(rbObjIsKindOf(clone, M)).toBe(true);
  });
});

describe("Method#parameters", () => {
  class Parsers {
    sp(i: unknown): unknown {
      return i;
    }
    to_a(opts: unknown = {}, ...rest: unknown[]): unknown {
      return [opts, rest];
    }
  }

  it("answers a [type, name] pair per parameter, each a Symbol", () => {
    expect(rbObjMethod(new Parsers(), "sp").parameters()).toEqual([[":req", ":i"]]);
    expect(rbObjMethod(new Parsers(), "to_a").parameters()).toEqual([
      [":opt", ":opts"],
      [":rest", ":rest"],
    ]);
  });
  it("answers a trailing destructured object's keys as keywords", () => {
    const fn = (
      salt: string,
      { secretKeyBase = "x", other }: { secretKeyBase?: string; other?: number } = {},
    ) => [salt, secretKeyBase, other];
    expect(rbIseqParameters(fn)).toEqual([
      [":req", ":salt"],
      [":key", ":secretKeyBase"],
      [":keyreq", ":other"],
    ]);
  });

  it("reads a destructured object without a default as keywords unless every key has one", () => {
    expect(
      rbIseqParameters((s: string, { foo, bar = null }: Record<string, unknown>) => [s, foo, bar]),
    ).toEqual([
      [":req", ":s"],
      [":keyreq", ":foo"],
      [":key", ":bar"],
    ]);
    expect(rbIseqParameters(({ a = 1 }: { a?: number }) => a)).toEqual([[":req"]]);
  });

  it("names a renamed key by its key, answers a rest member as keyrest, and skips strings", () => {
    const fn = ({ a: b = 1, sep = ",}", ...rest }: Record<string, unknown> = {}) => [b, sep, rest];
    expect(rbIseqParameters(fn)).toEqual([
      [":key", ":a"],
      [":key", ":sep"],
      [":keyrest", ":rest"],
    ]);
  });

  it("counts keywords as rb_iseq_min_max_arity does", () => {
    expect(rbIseqMinMaxArity((s: string, { foo }: { foo?: string } = {}) => [s, foo])).toEqual([
      2, 2,
    ]);
    expect(rbIseqMinMaxArity((s: string, { foo = "" }: { foo?: string } = {}) => [s, foo])).toEqual(
      [1, 2],
    );
    expect(rbIseqMinMaxArity((s: string, { foo = "" }: { foo?: string }) => [s, foo])).toEqual([
      2, 2,
    ]);
  });
});

describe("rbIseqParameters of a class", () => {
  it("answers its constructor's parameters, past a method that names one", () => {
    class Guard {
      pattern = /[/(]constructor(x)/;
      call(constructor: unknown): unknown {
        return [constructor, "constructor(", `}`];
      }
      constructor(
        readonly record: unknown,
        readonly rest: unknown = null,
      ) {}
    }
    expect(rbIseqParameters(Guard)).toEqual([
      [":req", ":record"],
      [":opt", ":rest"],
    ]);
    expect(rbProcArity(Guard)).toBe(-2);
  });

  it("answers its superclass's where it declares no constructor", () => {
    class Guard {
      constructor(readonly record: unknown) {}
    }
    class Sub extends Guard {
      call(a: unknown, b: unknown): unknown {
        return [a, b];
      }
    }
    expect(rbIseqParameters(Sub)).toEqual([[":req", ":record"]]);
    expect(rbProcArity(Sub)).toBe(1);
  });

  it("answers none where no class in the chain declares a constructor", () => {
    class Guard {
      call(a: unknown): unknown {
        return a;
      }
    }
    expect(rbIseqParameters(Guard)).toEqual([]);
    expect(rbProcArity(Guard)).toBe(0);
  });
});

describe("rbProcArity", () => {
  it("answers the required count for a required-only lambda", () => {
    expect(rbProcArity((a: unknown, b: unknown) => [a, b])).toBe(2);
  });

  it("answers -min-1 for a lambda with an optional parameter", () => {
    expect(rbProcArity((a: unknown, b: unknown = null) => [a, b])).toBe(-2);
  });

  it("answers -min-1 for a lambda with a rest parameter", () => {
    expect(rbProcArity((a: unknown, ...rest: unknown[]) => [a, rest])).toBe(-2);
  });
});

describe("rbFCallerLocations", () => {
  it("takes a start and a length", () => {
    const all = rbFCallerLocations(0);
    expect(rbFCallerLocations(0, 1).map((l) => l.path)).toEqual([all[0].path]);
    expect(rbFCallerLocations(1, 2)).toHaveLength(2);
  });

  const recurse = <T>(depth: number, block: () => T): T =>
    depth === 0 ? block() : recurse(depth - 1, block);

  it("answers the frames rbFCaller answers, each a Location", () => {
    const inner = (): [Location[], string[]] => [rbFCallerLocations(), rbFCaller()];
    const [locations, frames] = inner();
    expect(locations[0]).toBeInstanceOf(Location);
    expect(locations.map(String).slice(1)).toEqual(frames.slice(1));
  });

  it("answers every frame of a stack deeper than the engine's default limit", () => {
    expect(recurse(40, rbFCallerLocations).length).toBeGreaterThan(40);
    expect(recurse(40, rbFCaller).length).toBeGreaterThan(40);
  });
});
