import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbFCallerLocations } from "@blazetrails/ruby-compat/backtrace-location";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActiveSupport } from "../lib/active-support.js";
import {
  EventContext,
  EventReporter,
  type EventSubscriber as EventSubscriberInterface,
  type ReportedEvent,
} from "../lib/event-reporter.js";
import { EventSubscriber, eventMatcher } from "../lib/event-reporter/test-helper.js";
import { ParameterFilter } from "../lib/parameter-filter.js";
import { assertEmpty, assertRaises } from "../lib/testing/assertions.js";
import { assertErrorReported } from "../lib/testing/error-reporter-assertions.js";
import { assertCalledWith, assertNotCalled, stub } from "../lib/testing/method-call-assertions.js";

class TestEvent {
  constructor(readonly data: unknown) {}
}

class HttpRequestTag {
  constructor(
    readonly httpMethod: string,
    readonly httpStatus: number,
  ) {}
}

class LoggingAbstraction {
  constructor(private reporter: EventReporter) {}

  aLogMethod(message: string): void {
    this.reporter.notify("custom_event", undefined, { callerDepth: 2, message });
  }

  aDebugMethod(message: string): void {
    this.reporter.debug("custom_event", undefined, { callerDepth: 2, message });
  }
}

class ErrorSubscriber implements EventSubscriberInterface {
  emit(_event: ReportedEvent): void {
    throw new Error("Uh oh!");
  }
}

const NOTIFY_ARGUMENTS =
  /Rails.event.notify accepts either an event object, a payload hash, or keyword arguments/;

describe("EventReporterTest", () => {
  let subscriber: EventSubscriber;
  let reporter: EventReporter;

  beforeEach(() => {
    subscriber = new EventSubscriber();
    reporter = new EventReporter(subscriber, { raiseOnError: true });
  });

  it("#subscribe", () => {
    const reporter = new EventReporter();
    const subscribers = reporter.subscribe(subscriber);
    expect(subscribers).toEqual([{ subscriber, filter: null }]);
  });

  it("#subscribe with filter", () => {
    const reporter = new EventReporter();

    const filter = (event: ReportedEvent) => event.name.startsWith("user.");
    const subscribers = reporter.subscribe(subscriber, filter);

    expect(subscribers).toEqual([{ subscriber, filter }]);
  });

  it("#subscribe raises ArgumentError when sink doesn't respond to emit", async () => {
    const invalidSubscriber = new Object();

    const error = await assertRaises([ArgumentError], {}, () => {
      reporter.subscribe(invalidSubscriber as EventSubscriberInterface);
    });

    expect(error.message).toBe("Event subscriber Object must respond to #emit");
  });

  it("#unsubscribe", () => {
    const firstSubscriber = subscriber;
    const secondSubscriber = new EventSubscriber();

    reporter.subscribe(secondSubscriber);
    reporter.notify("test_event", undefined, { key: "value" });

    expect(
      eventMatcher({ name: "test_event", payload: { key: "value" } })(
        secondSubscriber.events.at(-1)!,
      ),
    ).toBeTruthy();

    reporter.unsubscribe(secondSubscriber);

    assertNotCalled(secondSubscriber, "emit", null, () => {
      reporter.notify("another_event", undefined, { key: "value" });
    });

    expect(
      eventMatcher({ name: "another_event", payload: { key: "value" } })(
        firstSubscriber.events.at(-1)!,
      ),
    ).toBeTruthy();

    reporter.unsubscribe(EventSubscriber);
    reporter.notify("last_event", undefined, { key: "value" });

    const lastEvent = eventMatcher({ name: "last_event", payload: { key: "value" } });
    assertEmpty(firstSubscriber.events.filter(lastEvent));
    assertEmpty(secondSubscriber.events.filter(lastEvent));
  });

  it("#notify with name", () => {
    assertCalledWith(subscriber, "emit", [eventMatcher({ name: "test_event" })], {}, () => {
      reporter.notify("test_event");
    });
  });

  it("#notify filters", () => {
    const reporter = new EventReporter();
    reporter.subscribe(subscriber, (event) => event.name.startsWith("user_"));

    assertNotCalled(subscriber, "emit", null, () => {
      reporter.notify("test_event");
    });

    assertCalledWith(subscriber, "emit", [eventMatcher({ name: "user_event" })], {}, () => {
      reporter.notify("user_event");
    });
  });

  it("#notify with name and hash payload", () => {
    assertCalledWith(
      subscriber,
      "emit",
      [eventMatcher({ name: "test_event", payload: { key: "value" } })],
      {},
      () => {
        reporter.notify("test_event", { key: "value" });
      },
    );
  });

  it("#notify with name and kwargs", () => {
    assertCalledWith(
      subscriber,
      "emit",
      [eventMatcher({ name: "test_event", payload: { key: "value" } })],
      {},
      () => {
        reporter.notify("test_event", undefined, { key: "value" });
      },
    );
  });

  it("#notify symbolizes keys in hash payload", () => {
    assertCalledWith(
      subscriber,
      "emit",
      [eventMatcher({ name: "test_event", payload: { key: "value" } })],
      {},
      () => {
        reporter.notify("test_event", { ["key"]: "value" });
      },
    );
  });

  it("#notify with hash payload and kwargs raises", async () => {
    const error = await assertRaises([ArgumentError], {}, () => {
      reporter.notify("test_event", { key: "value" }, { extra: "arg" });
    });

    expect(error.message).toMatch(NOTIFY_ARGUMENTS);
  });

  it("#notify includes source location in event payload", () => {
    const { path: filepath, lineno } = rbFCallerLocations(0, 1)[0];
    assertCalledWith(
      subscriber,
      "emit",
      [eventMatcher({ name: "test_event", sourceLocation: { filepath, lineno: lineno + 7 } })],
      {},
      () => {
        reporter.notify("test_event");
      },
    );
  });

  it("#notify with caller depth option", () => {
    const loggingAbstraction = new LoggingAbstraction(reporter);
    const { path: filepath, lineno } = rbFCallerLocations(0, 1)[0];
    const sourceLocation = { filepath, lineno: lineno + 8 };
    assertCalledWith(
      subscriber,
      "emit",
      [eventMatcher({ name: "custom_event", payload: { message: "hello" }, sourceLocation })],
      {},
      () => {
        loggingAbstraction.aLogMethod("hello");
      },
    );
  });

  it("#notify with event object", () => {
    const event = new TestEvent("value");

    assertCalledWith(
      subscriber,
      "emit",
      [eventMatcher({ name: rbModName(TestEvent)!, payload: event })],
      {},
      () => {
        reporter.notify(event);
      },
    );
  });

  it("#notify with event object and kwargs raises when raise_on_error is true", async () => {
    const event = new TestEvent("value");
    const error = await assertRaises([ArgumentError], {}, () => {
      reporter.notify(event, undefined, { extra: "arg" });
    });

    expect(error.message).toMatch(NOTIFY_ARGUMENTS);
  });

  it("#notify with event object and hash payload raises when raise_on_error is true", async () => {
    const event = new TestEvent("value");
    const error = await assertRaises([ArgumentError], {}, () => {
      reporter.notify(event, { extra: "arg" });
    });

    expect(error.message).toMatch(NOTIFY_ARGUMENTS);
  });

  it("#notify with event object and kwargs warns when raise_on_error is false", async () => {
    reporter = new EventReporter(subscriber, { raiseOnError: false });

    const event = new TestEvent("value");

    const errorReport = await assertErrorReported(Error, () => {
      assertCalledWith(
        subscriber,
        "emit",
        [eventMatcher({ name: rbModName(TestEvent)!, payload: event })],
        {},
        () => {
          reporter.notify(event, undefined, { extra: "arg" });
        },
      );
    });

    const err = errorReport!.error.message;
    expect(err).toMatch(NOTIFY_ARGUMENTS);
  });

  it("#notify warns about subscriber errors when raise_on_error is false", async () => {
    reporter = new EventReporter(subscriber, { raiseOnError: false });

    reporter.subscribe(new ErrorSubscriber());

    const errorReport = await assertErrorReported(Error, () => {
      reporter.notify("test_event");
    });
    expect(errorReport!.error.message).toBe("Uh oh!");
  });

  it("#notify raises subscriber errors when raise_on_error is true", async () => {
    reporter.subscribe(new ErrorSubscriber());

    const error = await assertRaises([Error], {}, () => {
      reporter.notify("test_event");
    });

    expect(error.message).toBe("Uh oh!");
  });

  it("#notify with filtered payloads", () => {
    const filter = new ParameterFilter(["zomg"], { mask: "[FILTERED]" });
    const reporterWithFilter = reporter as unknown as { payloadFilter(): ParameterFilter };
    stub(reporterWithFilter, "payloadFilter", filter, [], () => {
      assertCalledWith(
        subscriber,
        "emit",
        [eventMatcher({ name: "test_event", payload: { key: "value", zomg: "[FILTERED]" } })],
        {},
        () => {
          reporter.notify("test_event", { key: "value", zomg: "secret" });
        },
      );
    });
  });

  it("#with_debug", () => {
    reporter.withDebug(() => {
      expect(reporter.isDebugMode()).toBeTruthy();
    });
    expect(reporter.isDebugMode()).toBeFalsy();
  });

  it("#debug_mode? returns true when debug_mode=true is set", () => {
    reporter.debugMode = true;
    expect(reporter.isDebugMode()).toBeTruthy();
  });

  it("#with_debug works with nested calls", () => {
    reporter.withDebug(() => {
      expect(reporter.isDebugMode()).toBeTruthy();

      reporter.withDebug(() => {
        expect(reporter.isDebugMode()).toBeTruthy();
      });

      expect(reporter.isDebugMode()).toBeTruthy();
    });
  });

  it("#debug emits when in debug mode", () => {
    reporter.withDebug(() => {
      assertCalledWith(
        subscriber,
        "emit",
        [eventMatcher({ name: "test_event", payload: { key: "value" } })],
        {},
        () => {
          reporter.debug("test_event", undefined, { key: "value" });
        },
      );
    });
  });

  it("#debug with caller depth", () => {
    const loggingAbstraction = new LoggingAbstraction(reporter);
    const { path: filepath, lineno } = rbFCallerLocations(0, 1)[0];
    const sourceLocation = { filepath, lineno: lineno + 8 };
    assertCalledWith(
      subscriber,
      "emit",
      [eventMatcher({ name: "custom_event", payload: { message: "hello" }, sourceLocation })],
      {},
      () => {
        reporter.withDebug(() => loggingAbstraction.aDebugMethod("hello"));
      },
    );
  });

  it("#debug emits in debug mode with block", () => {
    reporter.withDebug(() => {
      assertCalledWith(
        subscriber,
        "emit",
        [eventMatcher({ name: "test_event", payload: { slowToCompute: "value" } })],
        {},
        () => {
          reporter.debug("test_event", undefined, undefined, () => ({ slowToCompute: "value" }));
        },
      );
    });
  });

  it("#debug does not emit when not in debug mode", () => {
    assertNotCalled(subscriber, "emit", null, () => {
      reporter.debug("test_event", undefined, { key: "value" });
    });
  });

  it("#debug with block merges kwargs", () => {
    reporter.withDebug(() => {
      const payload = { key: "value", slowToCompute: "another_value" };
      assertCalledWith(
        subscriber,
        "emit",
        [eventMatcher({ name: "test_event", payload })],
        {},
        () => {
          reporter.debug("test_event", undefined, { key: "value" }, () => ({
            slowToCompute: "another_value",
          }));
        },
      );
    });
  });

  function assertNotified(
    name: string,
    payload: Record<string, unknown>,
    tags: Record<string, unknown>,
  ): void {
    assertCalledWith(subscriber, "emit", [eventMatcher({ name, payload, tags })], {}, () => {
      reporter.notify(name, undefined, payload);
    });
  }

  it("#tagged adds tags to the emitted event", () => {
    assertCalledWith(
      subscriber,
      "emit",
      [
        eventMatcher({
          name: "test_event",
          payload: { key: "value" },
          tags: { section: "admin" },
        }),
      ],
      {},
      () => {
        reporter.tagged({ section: "admin" }, () => {
          reporter.notify("test_event", undefined, { key: "value" });
        });
      },
    );

    assertCalledWith(
      subscriber,
      "emit",
      [
        eventMatcher({
          name: "test_event",
          payload: { key: "value" },
          tags: { section: "checkouts" },
        }),
      ],
      {},
      () => {
        reporter.tagged({ section: "checkouts" }, () => {
          reporter.notify("test_event", undefined, { key: "value" });
        });
      },
    );
  });

  it("#tagged with nested tags", () => {
    reporter.tagged({ section: "admin" }, () => {
      reporter.tagged({ nested: "tag" }, () => {
        assertNotified("test_event", { key: "value" }, { section: "admin", nested: "tag" });
      });
      reporter.tagged({ hello: "world" }, () => {
        assertNotified("test_event", { key: "value" }, { section: "admin", hello: "world" });
      });
    });
  });

  it("#tagged with boolean tags", () => {
    assertCalledWith(
      subscriber,
      "emit",
      [
        eventMatcher({
          name: "test_event",
          payload: { key: "value" },
          tags: { isForTesting: true },
        }),
      ],
      {},
      () => {
        reporter.tagged("isForTesting", () => {
          reporter.notify("test_event", undefined, { key: "value" });
        });
      },
    );
  });

  it("#tagged can overwrite values on collision", () => {
    assertCalledWith(
      subscriber,
      "emit",
      [
        eventMatcher({
          name: "test_event",
          payload: { key: "value" },
          tags: { section: "checkouts" },
        }),
      ],
      {},
      () => {
        reporter.tagged({ section: "admin" }, () => {
          reporter.tagged({ section: "checkouts" }, () => {
            reporter.notify("test_event", undefined, { key: "value" });
          });
        });
      },
    );
  });

  it("#tagged with tag object", () => {
    const httpTag = new HttpRequestTag("GET", 200);

    reporter.tagged(httpTag, () => {
      assertNotified("test_event", { key: "value" }, { [rbModName(HttpRequestTag)!]: httpTag });
    });
  });

  it("#tagged with mixed tags", () => {
    const httpTag = new HttpRequestTag("GET", 200);
    reporter.tagged("foobar", httpTag, { shopId: 123 }, () => {
      assertNotified(
        "test_event",
        { key: "value" },
        { foobar: true, [rbModName(HttpRequestTag)!]: httpTag, shopId: 123 },
      );
    });
  });

  it("#tagged copies tag stack from parent fiber without mutating parent's tag stack", () => {
    reporter.tagged({ shopId: 999 }, () => {
      new Fiber(() => {
        reporter.tagged({ shopId: 123 }, () => {
          assertNotified("test_event", { key: "value" }, { shopId: 123 });
        });
      }).resume();

      assertNotified("parent_event", { key: "parent" }, { shopId: 999 });
    });
  });

  it("#tagged maintains isolation between concurrent fibers", () => {
    reporter.tagged({ shopId: 123 }, () => {
      const fiber = new Fiber(() => {
        assertNotified("child_event", { key: "value" }, { shopId: 123 });
      });

      reporter.tagged({ apiClientId: 456 }, () => {
        fiber.resume();

        assertNotified("parent_event", { key: "parent" }, { shopId: 123, apiClientId: 456 });
      });
    });
  });
});

describe("ContextStoreTest", () => {
  let subscriber: EventSubscriber;
  let reporter: EventReporter;

  beforeEach(() => {
    subscriber = new EventSubscriber();
    reporter = new EventReporter(subscriber, { raiseOnError: true });
  });

  afterEach(() => {
    EventContext.clear();
  });

  it("#context returns empty hash by default", () => {
    expect(reporter.context()).toEqual({});
  });

  it("#set_context sets context data", () => {
    reporter.setContext({ shopId: 123 });
    expect(reporter.context()).toEqual({ shopId: 123 });
  });

  it("#set_context merges with existing context", () => {
    reporter.setContext({ shopId: 123 });
    reporter.setContext({ userId: 456 });
    expect(reporter.context()).toEqual({ shopId: 123, userId: 456 });
  });

  it("#set_context overwrites existing keys", () => {
    reporter.setContext({ shopId: 123 });
    reporter.setContext({ shopId: 456 });
    expect(reporter.context()).toEqual({ shopId: 456 });
  });

  it("#set_context with string keys converts them to symbols", () => {
    reporter.setContext({ ["shopId"]: 123 });
    expect(reporter.context()).toEqual({ shopId: 123 });
  });

  it("#clear_context removes all context data", () => {
    reporter.setContext({ shopId: 123, userId: 456 });
    reporter.clearContext();
    expect(reporter.context()).toEqual({});
  });

  it("#notify includes context in event", () => {
    reporter.setContext({ shopId: 123 });

    assertCalledWith(
      subscriber,
      "emit",
      [
        eventMatcher({
          name: "test_event",
          payload: { key: "value" },
          tags: {},
          context: { shopId: 123 },
        }),
      ],
      {},
      () => {
        reporter.notify("test_event", undefined, { key: "value" });
      },
    );
  });

  it("#context inherited by child fibers without mutating parent's context", () => {
    reporter.setContext({ shopId: 999 });
    new Fiber(() => {
      reporter.setContext({ shopId: 123 });
      assertCalledWith(
        subscriber,
        "emit",
        [eventMatcher({ name: "test_event", context: { shopId: 123 } })],
        {},
        () => {
          reporter.notify("test_event");
        },
      );
    }).resume();

    assertCalledWith(
      subscriber,
      "emit",
      [
        eventMatcher({
          name: "parent_event",
          payload: { key: "parent" },
          context: { shopId: 999 },
        }),
      ],
      {},
      () => {
        reporter.notify("parent_event", undefined, { key: "parent" });
      },
    );
  });

  it("#context isolated between concurrent fibers", () => {
    reporter.setContext({ shopId: 123 });
    const fiber = new Fiber(() => {
      assertCalledWith(
        subscriber,
        "emit",
        [eventMatcher({ name: "child_event", context: { shopId: 123 } })],
        {},
        () => {
          reporter.notify("child_event");
        },
      );
    });

    reporter.setContext({ apiClientId: 456 });
    fiber.resume();

    assertCalledWith(
      subscriber,
      "emit",
      [eventMatcher({ name: "parent_event", context: { shopId: 123, apiClientId: 456 } })],
      {},
      () => {
        reporter.notify("parent_event");
      },
    );
  });

  it("context is preserved when using #tagged", () => {
    reporter.setContext({ shopId: 123 });

    reporter.tagged({ requestId: "abc" }, () => {
      expect(reporter.context()).toEqual({ shopId: 123 });

      assertCalledWith(
        subscriber,
        "emit",
        [
          eventMatcher({
            name: "test_event",
            payload: { key: "value" },
            tags: { requestId: "abc" },
            context: { shopId: 123 },
          }),
        ],
        {},
        () => {
          reporter.notify("test_event", undefined, { key: "value" });
        },
      );
    });
  });

  it("payload filter reloading", () => {
    try {
      reporter.notify("some_event", undefined, { test: true });
      ActiveSupport.filterParameters.push("paramToBeFiltered");

      assertCalledWith(
        subscriber,
        "emit",
        [eventMatcher({ name: "some_event", payload: { paramToBeFiltered: "test" } })],
        {},
        () => {
          reporter.notify("some_event", undefined, { paramToBeFiltered: "test" });
        },
      );

      reporter.reloadPayloadFilter();

      assertCalledWith(
        subscriber,
        "emit",
        [eventMatcher({ name: "some_event", payload: { paramToBeFiltered: "[FILTERED]" } })],
        {},
        () => {
          reporter.notify("some_event", undefined, { paramToBeFiltered: "test" });
        },
      );
    } finally {
      ActiveSupport.filterParameters.pop();
    }
  });
});
