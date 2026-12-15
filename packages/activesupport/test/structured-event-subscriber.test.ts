import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActiveSupport } from "../lib/active-support.js";
import type { EventSubscriber } from "../lib/event-reporter.js";
import { Notifications } from "../lib/notifications.js";
import { Event } from "../lib/notifications/instrumenter.js";
import { StructuredEventSubscriber } from "../lib/structured-event-subscriber.js";
import {
  assertErrorReported,
  assertNoErrorReported,
} from "../lib/testing/error-reporter-assertions.js";
import {
  assertEventReported,
  withDebugEventReporting,
} from "../lib/testing/event-reporter-assertions.js";
import { assertNotCalled, stub } from "../lib/testing/method-call-assertions.js";

class TestEventReporterSubscriber implements EventSubscriber {
  emit(_payload: unknown): void {}
}

class DebugOnlyError extends Error {}

class TestSubscriber extends StructuredEventSubscriber {
  event(event: Event): void {
    this.emitEvent("test.event", undefined, { ...event.payload });
  }

  debugOnlyEvent(_event: Event): void {
    throw new DebugOnlyError();
  }

  static {
    this.debugOnly("debug_only_event");
  }
}

describe("StructuredEventSubscriberTest", () => {
  let subscriber: TestSubscriber;

  beforeEach(() => {
    subscriber = new TestSubscriber();
  });

  afterEach(() => {
    TestSubscriber.detachFrom("test");
    StructuredEventSubscriber.detachFrom("test");
  });

  it("emit event calls event reporter notify", async () => {
    const event = await assertEventReported("test.event", { payload: { key: "value" } }, () => {
      subscriber.emitEvent("test.event", { key: "value" });
    });

    expect(event!.name).toBe("test.event");
    expect(event!.payload).toEqual({ key: "value" });
  });

  it("emit debug event calls event reporter debug", async () => {
    await withDebugEventReporting(() =>
      assertEventReported("test.debug", { payload: { debug: "info" } }, () => {
        subscriber.emitDebugEvent("test.debug", { debug: "info" });
      }),
    );
  });

  it("emit event handles errors", async () => {
    const raise = () => {
      throw new Error("event error");
    };
    await stub(ActiveSupport.eventReporter, "notify", raise, [], async () => {
      const errorReport = await assertErrorReported(Error, () => {
        subscriber.emitEvent("test.error");
      });
      expect(errorReport!.source).toBe("test.error");
      expect(errorReport!.error.message).toBe("event error");
    });
  });

  it("emit debug event handles errors", async () => {
    const raise = () => {
      throw new Error("debug error");
    };
    await stub(ActiveSupport.eventReporter, "debug", raise, [], async () => {
      const errorReport = await assertErrorReported(Error, () => {
        subscriber.emitDebugEvent("test.debug_error");
      });
      expect(errorReport!.source).toBe("test.debug_error");
      expect(errorReport!.error.message).toBe("debug error");
    });
  });

  it("call handles errors", async () => {
    StructuredEventSubscriber.attachTo("test", subscriber);

    const event = new Event("error_event.test", null, null, "123", {});

    const errorReport = await assertErrorReported(NoMethodError, () => {
      subscriber.call(event);
    });
    expect(errorReport!.error.message).toMatch(/undefined method [`']errorEvent'/);
    expect(errorReport!.source).toBe("error_event.test");
  });

  it("debug only methods", async () => {
    const eventReporterSubscriber = new TestEventReporterSubscriber();
    try {
      TestSubscriber.attachTo("test", subscriber);

      ActiveSupport.eventReporter.subscribe(eventReporterSubscriber);

      await assertNoErrorReported(() => {
        Notifications.instrument("debug_only_event.test");
      });

      await assertErrorReported(DebugOnlyError, () =>
        withDebugEventReporting(() => {
          Notifications.instrument("debug_only_event.test");
        }),
      );
    } finally {
      ActiveSupport.eventReporter.unsubscribe(eventReporterSubscriber);
    }
  });

  it("debug only does not leak across subclasses", () => {
    const baseMethods = [...StructuredEventSubscriber.debugMethods];

    const subscriberA = class extends StructuredEventSubscriber {
      foo(_event: Event): void {}
      static {
        this.debugOnly("foo");
      }
    };

    const subscriberB = class extends StructuredEventSubscriber {
      bar(_event: Event): void {}
      static {
        this.debugOnly("bar");
      }
    };

    expect(subscriberA.debugMethods).toEqual(["foo"]);
    expect(subscriberB.debugMethods).toEqual(["bar"]);
    expect(StructuredEventSubscriber.debugMethods).toEqual(baseMethods);
  });

  it("no event reporter subscribers", () => {
    const oldSubscribers = [...ActiveSupport.eventReporter.subscribers];
    try {
      StructuredEventSubscriber.attachTo("test", subscriber);

      ActiveSupport.eventReporter.subscribers.length = 0;

      assertNotCalled(subscriber, "emitEvent", null, () => {
        Notifications.instrument("event.test");
      });
    } finally {
      ActiveSupport.eventReporter.subscribers.push(...oldSubscribers);
    }
  });
});
