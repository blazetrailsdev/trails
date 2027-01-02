import { describe, it, expect, beforeEach } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { excBacktrace, excBacktraceLocations } from "@blazetrails/ruby-compat/backtrace-location";
import { getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ErrorReporter, type ErrorContext, type ErrorSeverity } from "../lib/error-reporter.js";
import { ErrorSubscriber } from "../lib/error-reporter/test-helper.js";
import { ExecutionContext } from "../lib/execution-context.js";
import {
  assertDifference,
  assertNoDifference,
  assertRaises,
  assertSame,
  assertNotNil,
  assertNil,
} from "../lib/testing/assertions.js";

class FailingErrorSubscriber {
  static Error = class extends globalThis.Error {
    constructor(message: string) {
      super(message);
      this.name = "FailingErrorSubscriber::Error";
    }
  };

  private error: Error;

  constructor(error: Error) {
    this.error = error;
  }

  report(): void {
    throw this.error;
  }
}

describe("ErrorReporterTest", () => {
  let reporter: ErrorReporter;
  let subscriber: ErrorSubscriber;
  let error: Error;

  beforeEach(() => {
    ExecutionContext.clear();
    reporter = new ErrorReporter();
    subscriber = new ErrorSubscriber();
    reporter.subscribe(subscriber);
    error = new Error("Oops");
  });

  it("receives the execution context", async () => {
    reporter.setContext({ section: "admin" });
    const error = new Error("Oops");
    await reporter.report(error, { handled: true });
    expect(subscriber.events).toEqual([
      [error, true, "warning", "application", { section: "admin" }],
    ]);
  });

  it("passed context has priority over the execution context", async () => {
    reporter.setContext({ section: "admin" });
    const error = new Error("Oops");
    await reporter.report(error, { handled: true, context: { section: "public" } });
    expect(subscriber.events).toEqual([
      [error, true, "warning", "application", { section: "public" }],
    ]);
  });

  it("passed source is forwarded", async () => {
    const error = new Error("Oops");
    await reporter.report(error, { handled: true, source: "my_gem" });
    expect(subscriber.events).toEqual([[error, true, "warning", "my_gem", {}]]);
  });

  it("#disable allow to skip a subscriber", async () => {
    await reporter.disable(subscriber, async () => {
      await reporter.report(new Error("Oops"), { handled: true });
    });
    expect(subscriber.events).toEqual([]);
  });

  it("#disable allow to skip a subscribers per class", async () => {
    await reporter.disable(ErrorSubscriber, async () => {
      await reporter.report(new Error("Oops"), { handled: true });
    });
    expect(subscriber.events).toEqual([]);
  });

  it("#handle swallow and report any unhandled error", async () => {
    const error = new Error("Oops");
    await reporter.handle(() => {
      throw error;
    });
    expect(subscriber.events).toEqual([[error, true, "warning", "application", {}]]);
  });

  it("#handle can be scoped to an exception class", () => {
    expect(() =>
      reporter.handle(TypeError, () => {
        throw new RangeError();
      }),
    ).toThrow(RangeError);
    expect(subscriber.events).toEqual([]);
  });

  it("#handle can be scoped to several exception classes", () => {
    expect(() =>
      reporter.handle(TypeError, SyntaxError, () => {
        throw new RangeError();
      }),
    ).toThrow(RangeError);
    expect(subscriber.events).toEqual([]);
  });

  it("#handle swallows and reports matching errors", async () => {
    const error = new RangeError("Oops");
    await reporter.handle(TypeError, RangeError, () => {
      throw error;
    });
    expect(subscriber.events).toEqual([[error, true, "warning", "application", {}]]);
  });

  it("#handle passes through the return value", () => {
    const result = reporter.handle(() => 2 + 2);
    expect(result).toBe(4);
  });

  it("#handle returns nil on handled raise", () => {
    const result = reporter.handle(() => {
      throw new Error();
      return 2 + 2;
    });
    assertNil(result);
  });

  it("#handle returns the value of the fallback as a proc on handled raise", () => {
    const result = reporter.handle({ fallback: () => 2 + 2 }, () => {
      throw new Error();
    });
    expect(result).toBe(4);
  });

  it("#handle raises if the fallback is not a callable", () => {
    expect(() =>
      reporter.handle({ fallback: "four" }, () => {
        throw new Error();
      }),
    ).toThrow(TypeError);
  });

  it("#handle raises the error up if fallback is a proc that then also raises", () => {
    expect(() =>
      reporter.handle(
        {
          fallback: () => {
            throw new RangeError();
          },
        },
        () => {
          throw new Error();
        },
      ),
    ).toThrow(RangeError);
  });

  it("#record report any unhandled error and re-raise them", () => {
    const error = new RangeError("Oops");
    expect(() =>
      reporter.record(() => {
        throw error;
      }),
    ).toThrow(RangeError);
    expect(subscriber.events).toEqual([[error, false, "error", "application", {}]]);
  });

  it("#record can be scoped to an exception class", () => {
    expect(() =>
      reporter.record(TypeError, () => {
        throw new RangeError();
      }),
    ).toThrow(RangeError);
    expect(subscriber.events).toEqual([]);
  });

  it("#record can be scoped to several exception classes", () => {
    expect(() =>
      reporter.record(TypeError, SyntaxError, () => {
        throw new RangeError();
      }),
    ).toThrow(RangeError);
    expect(subscriber.events).toEqual([]);
  });

  it("#record report any matching, unhandled error and re-raise them", () => {
    const error = new RangeError("Oops");
    expect(() =>
      reporter.record(TypeError, RangeError, () => {
        throw error;
      }),
    ).toThrow(RangeError);
    expect(subscriber.events).toEqual([[error, false, "error", "application", {}]]);
  });

  it("#report assigns a backtrace if it's missing", async () => {
    const error = new Error("Oops");
    delete (error as { stack?: string }).stack;
    expect(error.stack).toBeUndefined();
    expect(error.stack?.split("\n").slice(1)).toBeUndefined();

    await reporter.report(error);

    const __FILE__ = getPath().fileURLToPath!(import.meta.url);
    expect(excBacktrace(error)![0].startsWith(__FILE__)).toBeTruthy();
    expect(excBacktraceLocations(error)![0].path).toBe(__FILE__);
  });

  // PERMANENT-SKIP: JS has no `$!`, so a raise inside `report` cannot read the exception its caller is rescuing (packages/actionpack/CLAUDE.md, "`$!` is passed explicitly").
  it.skip("#report assigns a cause if it's missing", async () => {
    try {
      throw new RuntimeError("the original cause");
    } catch (cause) {
      const newError = new Error("A new error that should wrap the StandardError");
      assertNil(newError.cause);

      await reporter.report(newError);

      assertSame(cause, newError.cause);
    }
  });

  it("#record passes through the return value", () => {
    const result = reporter.record(() => 2 + 2);
    expect(result).toBe(4);
  });

  it("#unexpected swallows errors by default", () => {
    const error = new Error("Oops");
    assertNil(reporter.unexpected(error));
    expect(subscriber.events).toEqual([[error, true, "warning", "application", {}]]);
    expect(error.stack!.length === 0).toBeFalsy();
    expect(error.stack!.split("\n").slice(1).length === 0).toBeFalsy();
  });

  it("#unexpected accepts an error message", () => {
    assertNil(reporter.unexpected("Oops"));
    expect(subscriber.events.length).toBe(1);

    const [error, ...eventDetails] = subscriber.events[0];
    expect(eventDetails).toEqual([true, "warning", "application", {}]);

    expect((error as Error).message).toBe("Oops");
    expect((error as Error).name).toBe("RuntimeError");
    expect((error as Error).stack!.length === 0).toBeFalsy();
  });

  it("#unexpected re-raise errors in development and test", async () => {
    reporter.debugMode = true;
    const error = new RuntimeError("Oops");
    const raisedError = await assertRaises([ErrorReporter.UnexpectedError], {}, async () => {
      await reporter.unexpected(error);
    });
    expect(raisedError.message).toContain("RuntimeError: Oops");
    assertNotNil(raisedError.cause);
    assertSame(error, raisedError.cause);
    expect(raisedError.stack!.split("\n")[1]).toContain(`${import.meta.url.split("/").pop()}`);
  });

  it("can have multiple subscribers", async () => {
    const secondSubscriber = new ErrorSubscriber();
    reporter.subscribe(secondSubscriber);

    const error = new Error("Oops");
    await reporter.report(error, { handled: true });

    expect(subscriber.events.length).toBe(1);
    expect(secondSubscriber.events.length).toBe(1);
  });

  it("can unsubscribe", async () => {
    const secondSubscriber = new ErrorSubscriber();
    reporter.subscribe(secondSubscriber);

    await reporter.report(new Error("Oops"), { handled: true });

    reporter.unsubscribe(secondSubscriber);

    await reporter.report(new Error("Oops 2"), { handled: true });

    expect(subscriber.events.length).toBe(2);
    expect(secondSubscriber.events.length).toBe(1);

    reporter.subscribe(secondSubscriber);
    reporter.unsubscribe(ErrorSubscriber);

    await reporter.report(new Error("Oops 3"), { handled: true });

    expect(subscriber.events.length).toBe(2);
    expect(secondSubscriber.events.length).toBe(1);
  });

  it("handled errors default to :warning severity", async () => {
    await reporter.report(error, { handled: true });
    expect(subscriber.events[0][2]).toBe("warning");
  });

  it("unhandled errors default to :error severity", async () => {
    await reporter.report(error, { handled: false });
    expect(subscriber.events[0][2]).toBe("error");
  });

  it("errors be reported with valid severity", async () => {
    for (const severity of ErrorReporter.SEVERITIES) {
      await reporter.report(new Error(), { severity });
      expect(subscriber.events.at(-1)![2]).toBe(severity);
    }
  });

  it("errors with invalid severity raise", () => {
    expect(() => reporter.report(error, { severity: "invalid" as ErrorSeverity })).toThrow(
      ArgumentError,
    );
  });

  it("report raises if passed an argument that is not an Exception", async () => {
    const error = await assertRaises([ArgumentError], {}, async () => {
      await reporter.report(new Object() as Error);
    });
    expect(error.message).toContain("Reported error must be an Exception");
  });

  it("report raises if passed a String", async () => {
    const error = await assertRaises([ArgumentError], {}, async () => {
      await reporter.report("An error message" as unknown as Error);
    });
    expect(error.message).toContain("Reported error must be an Exception");
  });

  it("report accepts context as nil", async () => {
    await reporter.report(error, { context: null });
    expect(subscriber.events.at(-1)![4]).toEqual({});
  });

  it("report errors only once", async () => {
    await assertDifference(
      () => subscriber.events.length,
      +1,
      null,
      async () => {
        await reporter.report(error, { handled: false });
      },
    );

    await assertNoDifference(
      () => subscriber.events.length,
      null,
      async () => {
        for (let i = 0; i < 3; i++) {
          await reporter.report(error, { handled: false });
        }
      },
    );
  });

  it("causes can't be reported again either", async () => {
    const original = new Error("Original");
    const another = new Error("Another", { cause: original });
    error = new Error("Yet Another", { cause: another });

    await assertDifference(
      () => subscriber.events.length,
      +1,
      null,
      async () => {
        await reporter.report(error, { handled: false });
      },
    );

    await assertNoDifference(
      () => subscriber.events.length,
      null,
      async () => {
        for (let i = 0; i < 3; i++) {
          await reporter.report((error.cause as Error).cause as Error, { handled: false });
        }
      },
    );
  });

  it("can report frozen exceptions", async () => {
    await assertDifference(
      () => subscriber.events.length,
      +1,
      null,
      async () => {
        await reporter.report(Object.freeze(error), { handled: false });
      },
    );
  });

  it("subscriber errors are re-raised if no logger is set", () => {
    const subscriberError = new FailingErrorSubscriber.Error("Big Oopsie");
    reporter.subscribe(new FailingErrorSubscriber(subscriberError));
    expect(() => reporter.report(error, { handled: true })).toThrow(FailingErrorSubscriber.Error);
  });

  it("subscriber errors are logged if a logger is set", async () => {
    const subscriberError = new FailingErrorSubscriber.Error("Big Oopsie");
    reporter.subscribe(new FailingErrorSubscriber(subscriberError));
    const log: string[] = [];
    reporter.logger = { fatal: (message) => log.push(String(message)) };
    await reporter.report(error, { handled: true });

    const expected = "Error subscriber raised an error: Big Oopsie (FailingErrorSubscriber::Error)";
    expect(log[0].split("\n")[0]).toBe(expected);
  });

  it("error context middleware can mutate context hash", async () => {
    const middleware = (_: Error, { context }: { context: ErrorContext }) => ({
      ...context,
      foo: "bar",
    });

    const error = new ArgumentError("Oops");

    reporter.addMiddleware(middleware);
    await reporter.report(error);

    expect(subscriber.events).toEqual([[error, true, "warning", "application", { foo: "bar" }]]);
  });

  class MyErrorContextMiddleware {
    call(_: Error, { context }: { context: ErrorContext }): ErrorContext {
      return { ...context, bar: "baz" };
    }
  }

  it("can have multiple error context middlewares", async () => {
    reporter.addMiddleware((_, { context }) => ({ ...context, foo: "bar" }));
    reporter.addMiddleware(new MyErrorContextMiddleware());

    const error = new ArgumentError("Oops");
    await reporter.report(error);

    expect(subscriber.events).toEqual([
      [error, true, "warning", "application", { foo: "bar", bar: "baz" }],
    ]);
  });

  it("last error context middleware to update a key wins", async () => {
    reporter.addMiddleware((_, { context }) => ({ ...context, foo: "bar" }));
    reporter.addMiddleware((_, { context }) => ({ ...context, foo: "baz" }));
    const error = new ArgumentError("Oops");
    await reporter.report(error);

    expect(subscriber.events).toEqual([[error, true, "warning", "application", { foo: "baz" }]]);
  });

  it("error context middleware receives same parameters as #report", async () => {
    const reportedError = new ArgumentError("Oops");
    reporter.addMiddleware((error, { context, handled, severity, source }) => {
      expect(error).toBe(reportedError);
      expect(context).toEqual({});
      expect(handled).toBe(true);
      expect(severity).toBe("warning");
      expect(source).toBe(ErrorReporter.DEFAULT_SOURCE);

      return { ...context, foo: "bar" };
    });

    await reporter.report(reportedError);

    expect(subscriber.events).toEqual([
      [reportedError, true, "warning", "application", { foo: "bar" }],
    ]);
  });
});
