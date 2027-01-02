import { afterEach, describe, it, expect, vi } from "vitest";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";
import { Deprecation } from "../lib/deprecation.js";
import { DEFAULT_BEHAVIORS } from "../lib/deprecation/behaviors.js";
import { ActiveSupport } from "../lib/index.js";
import { ExecutionWrapper } from "../lib/execution-wrapper.js";
import { ErrorReporter, type ErrorSubscriber as Subscriber } from "../lib/error-reporter.js";
import { ErrorSubscriber } from "../lib/error-reporter/test-helper.js";

describe("ErrorReporter constructor binding", () => {
  it("keeps a plain object subscriber rather than reading it as logger kwargs", async () => {
    const events: unknown[] = [];
    const reporter = new ErrorReporter({
      report: (error) => {
        events.push(error);
      },
    });

    const error = new Error("Oops");
    await reporter.report(error, { handled: true });

    expect(events).toEqual([error]);
    expect(reporter.logger).toBeNull();
  });

  it("reads a trailing object with no #report as the logger kwargs", async () => {
    const logger = { fatal: () => true };
    const subscriber = new ErrorSubscriber();
    const reporter = new ErrorReporter(subscriber, { logger });

    await reporter.report(new Error("Oops"), { handled: true });

    expect(reporter.logger).toBe(logger);
    expect(subscriber.events.length).toBe(1);
  });

  it("flattens the subscriber splat", async () => {
    const first = new ErrorSubscriber();
    const second = new ErrorSubscriber();
    const reporter = new ErrorReporter(first, [second]);

    await reporter.report(new Error("Oops"), { handled: true });

    expect(first.events.length).toBe(1);
    expect(second.events.length).toBe(1);
  });
});

describe("UnexpectedError is above the default rescue", () => {
  it("surfaces out of an enclosing handle under debugMode", () => {
    const subscriber = new ErrorSubscriber();
    const reporter = new ErrorReporter(subscriber);
    reporter.debugMode = true;

    expect(() => reporter.handle(() => reporter.unexpected("boom"))).toThrow(
      ErrorReporter.UnexpectedError,
    );
    expect(subscriber.events.length).toBe(0);
  });

  it("surfaces out of an enclosing record under debugMode", () => {
    const subscriber = new ErrorSubscriber();
    const reporter = new ErrorReporter(subscriber);
    reporter.debugMode = true;

    expect(() => reporter.record(() => reporter.unexpected("boom"))).toThrow(
      ErrorReporter.UnexpectedError,
    );
    expect(subscriber.events.length).toBe(0);
  });

  it("is still rescued when passed explicitly", async () => {
    const subscriber = new ErrorSubscriber();
    const reporter = new ErrorReporter(subscriber);
    reporter.debugMode = true;

    await reporter.handle(ErrorReporter.UnexpectedError, () => reporter.unexpected("boom"));

    expect(subscriber.events.length).toBe(1);
  });
});

describe("an async subscriber", () => {
  const nextTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  function recording(name: string, log: string[], { async = false } = {}): Subscriber {
    return {
      report() {
        log.push(`${name} starts`);
        if (!async) return;
        return nextTurn().then(() => {
          log.push(`${name} ends`);
        });
      },
    };
  }

  function rejecting(message = "subscriber failed"): Subscriber {
    return {
      async report() {
        await nextTurn();
        throw new TypeError(message);
      },
    };
  }

  it("answers null and not a promise when every subscriber is synchronous", () => {
    const reporter = new ErrorReporter(new ErrorSubscriber(), new ErrorSubscriber());

    expect(reporter.report(new Error("Oops"))).toBeNull();
    expect(reporter.unexpected("Oops")).toBeNull();
  });

  it("is awaited before the next subscriber is called", async () => {
    const log: string[] = [];
    const reporter = new ErrorReporter(
      recording("a", log),
      recording("b", log, { async: true }),
      recording("c", log),
      recording("d", log, { async: true }),
    );

    const reported = reporter.report(new Error("Oops"));
    expect(reported).toBeInstanceOf(Promise);
    expect(log).toEqual(["a starts", "b starts"]);
    expect(await reported).toBeNull();
    expect(log).toEqual(["a starts", "b starts", "b ends", "c starts", "d starts", "d ends"]);
  });

  it("is awaited through unexpected", async () => {
    const log: string[] = [];
    const reporter = new ErrorReporter(recording("a", log, { async: true }));

    expect(await reporter.unexpected("Oops")).toBeNull();
    expect(log).toEqual(["a starts", "a ends"]);
  });

  it("is logged when it rejects and the next subscriber still runs", async () => {
    const messages: string[] = [];
    const logger = { fatal: (message?: unknown) => messages.push(String(message)) };
    const subscriber = new ErrorSubscriber();
    const reporter = new ErrorReporter(rejecting(), subscriber, { logger });

    const error = new Error("Oops");
    expect(await reporter.report(error)).toBeNull();

    expect(messages.length).toBe(1);
    expect(messages[0]).toMatch(
      /^Error subscriber raised an error: subscriber failed \(TypeError\)\n/,
    );
    expect(subscriber.events.length).toBe(1);
    expect(reporter.report(error)).toBeNull();
    expect(subscriber.events.length).toBe(1);
  });

  it("rejects the report without a logger and leaves the error unreported", async () => {
    const subscriber = new ErrorSubscriber();
    const failing = rejecting();
    const reporter = new ErrorReporter(failing, subscriber);

    const error = new Error("Oops");
    await expect(reporter.report(error)).rejects.toThrow("subscriber failed");
    expect(subscriber.events.length).toBe(0);

    reporter.unsubscribe(failing);
    await reporter.report(error);
    expect(subscriber.events.length).toBe(1);
  });

  it("suppresses a second report of the error or its cause while the first is pending", async () => {
    const log: string[] = [];
    const reporter = new ErrorReporter(recording("a", log, { async: true }));
    const cause = new Error("cause");
    const error = new Error("Oops", { cause });

    const first = reporter.report(error);
    expect(reporter.report(error)).toBeNull();
    expect(reporter.report(cause)).toBeNull();
    await first;
    expect(reporter.report(error)).toBeNull();
    expect(reporter.report(cause)).toBeNull();
    expect(log).toEqual(["a starts", "a ends"]);
  });

  it("forgets a pending error that is frozen, or whose cause changes, before a rejection", async () => {
    const subscriber = new ErrorSubscriber();
    const failing = rejecting();
    const reporter = new ErrorReporter(failing);
    const cause = new Error("cause");
    const frozen = new Error("frozen");
    const error = new Error("Oops", { cause });

    const reports = [reporter.report(frozen), reporter.report(error)];
    Object.freeze(frozen);
    error.cause = undefined;
    for (const reported of reports) await expect(reported).rejects.toThrow("subscriber failed");

    reporter.unsubscribe(failing);
    reporter.subscribe(subscriber);
    await reporter.report(frozen);
    await reporter.report(cause);
    expect(subscriber.events.map(([reported]) => reported)).toEqual([frozen, cause]);
  });

  it("raises an invalid severity at once", () => {
    const reporter = new ErrorReporter(recording("a", [], { async: true }));

    expect(() => reporter.report(new Error("Oops"), { severity: "nope" as "error" })).toThrow(
      "severity must be one of",
    );
  });

  it("does not skip a subscriber when a pending one is unsubscribed", async () => {
    const pending = recording("a", [], { async: true });
    const subscriber = new ErrorSubscriber();
    const reporter = new ErrorReporter(pending, subscriber);

    const reported = reporter.report(new Error("Oops"));
    reporter.unsubscribe(pending);
    await reported;
    expect(subscriber.events.length).toBe(1);
  });

  it("keeps a later subscriber disabled after the disable block returns", async () => {
    const subscriber = new ErrorSubscriber();
    const reporter = new ErrorReporter(recording("a", [], { async: true }), subscriber);

    await reporter.disable(subscriber, () => reporter.report(new Error("Oops")));
    expect(subscriber.events.length).toBe(0);
  });

  it("is awaited by handle before the fallback and by record before the re-raise", async () => {
    const log: string[] = [];
    const reporter = new ErrorReporter(recording("a", log, { async: true }));
    const fail = (): string => {
      throw new Error("Oops");
    };

    const handled = reporter.handle({ fallback: () => log.push("fallback") }, fail);
    await handled;
    expect(log).toEqual(["a starts", "a ends", "fallback"]);

    await expect(reporter.record(fail)).rejects.toThrow("Oops");
    expect(log.slice(3)).toEqual(["a starts", "a ends"]);
  });

  it("is awaited by a synchronous ExecutionWrapper.wrap before it completes", async () => {
    const log: string[] = [];
    const reporter = new ErrorReporter(recording("a", log, { async: true }));
    class Wrapper extends ExecutionWrapper {
      static override errorReporter() {
        return reporter;
      }
    }
    Wrapper.toComplete(() => {
      log.push("complete");
    });

    await expect(
      Wrapper.wrap(() => {
        throw new Error("Oops");
      }),
    ).rejects.toThrow("Oops");
    expect(log).toEqual(["a starts", "a ends", "complete"]);
  });
});

describe("a synchronous ExecutionWrapper.wrap whose report rejects", () => {
  it("still completes, then raises the subscriber's error", async () => {
    const log: string[] = [];
    const reporter = new ErrorReporter({
      async report() {
        log.push("report");
        throw new TypeError("subscriber failed");
      },
    });
    class Wrapper extends ExecutionWrapper {
      static override errorReporter() {
        return reporter;
      }
    }
    Wrapper.toComplete(() => {
      log.push("complete");
    });

    await expect(
      Wrapper.wrap(() => {
        throw new Error("Oops");
      }),
    ).rejects.toThrow("subscriber failed");
    expect(log).toEqual(["report", "complete"]);
  });
});

describe("a synchronous caller with an async subscriber", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns at once and its Thread reports the rejection", async () => {
    const write = vi.spyOn(stderr, "write").mockImplementation(() => true);
    const subscriber: Subscriber = {
      async report() {
        throw new TypeError("subscriber failed");
      },
    };
    const { logger } = ActiveSupport.errorReporter;
    ActiveSupport.errorReporter.logger = null;
    ActiveSupport.errorReporter.subscribe(subscriber);
    try {
      expect(DEFAULT_BEHAVIORS.report("old", [], new Deprecation())).toBeUndefined();
      await vi.waitFor(() =>
        expect(write.mock.calls.map(String).join("")).toContain("subscriber failed"),
      );
    } finally {
      ActiveSupport.errorReporter.unsubscribe(subscriber);
      ActiveSupport.errorReporter.logger = logger;
    }
  });
});
