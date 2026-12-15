import { beforeEach, describe, expect, it } from "vitest";
import { ActiveSupport } from "../../lib/active-support.js";
import type { EventReporter } from "../../lib/event-reporter.js";
import { Assertion, assertRaises } from "../../lib/testing/assertions.js";
import {
  assertEventReported,
  assertEventsReported,
  assertNoEventReported,
} from "../../lib/testing/event-reporter-assertions.js";

describe("EventReporterAssertionsTest", () => {
  let reporter: EventReporter;

  beforeEach(() => {
    reporter = ActiveSupport.eventReporter;
  });

  it("#assert_event_reported", async () => {
    await assertEventReported("user.created", () => {
      reporter.notify("user.created", { id: 123, name: "John Doe" });
    });
  });

  it("#assert_event_reported with payload", async () => {
    await assertEventReported("user.created", { payload: { id: 123, name: "John Doe" } }, () => {
      reporter.notify("user.created", { id: 123, name: "John Doe" });
    });
  });

  it("#assert_event_reported with tags", async () => {
    await assertEventReported("user.created", { tags: { graphql: true } }, () => {
      reporter.tagged("graphql", () => {
        reporter.notify("user.created", { id: 123, name: "John Doe" });
      });
    });
  });

  it("#assert_event_reported partial matching", async () => {
    await assertEventReported(
      "user.created",
      { payload: { id: 123 }, tags: { foo: "bar" } },
      () => {
        reporter.tagged({ foo: "bar", baz: "qux" }, () => {
          reporter.notify("user.created", { id: 123, name: "John Doe" });
        });
      },
    );
  });

  it("#assert_event_reported with regex payload", async () => {
    await assertEventReported("user.created", { payload: { id: /[0-9]+/ } }, () => {
      reporter.notify("user.created", { id: 123, name: "John Doe" });
    });
  });

  it("#assert_event_reported with regex tags", async () => {
    await assertEventReported("user.created", { tags: { foo: /bar/ } }, () => {
      reporter.tagged({ foo: "bar", baz: "qux" }, () => {
        reporter.notify("user.created");
      });
    });
  });

  it("#assert_no_event_reported", async () => {
    await assertNoEventReported(() => {});
  });

  it("#assert_no_event_reported with provided name", async () => {
    await assertNoEventReported("user.created", () => {
      reporter.notify("another.event");
    });
  });

  it("#assert_no_event_reported with payload", async () => {
    await assertNoEventReported(
      "user.created",
      { payload: { id: 123, name: "Sazz Pataki" } },
      () => {
        reporter.notify("user.created", { id: 123, name: "Mabel Mora" });
      },
    );

    await assertNoEventReported("user.created", { payload: { name: "Sazz Pataki" } }, () => {
      reporter.notify("user.created");
    });
  });

  it("#assert_no_event_reported with tags", async () => {
    await assertNoEventReported("user.created", { tags: { api: true, zipCode: 10003 } }, () => {
      reporter.tagged({ api: false, zipCode: 10003 }, () => {
        reporter.notify("user.created");
      });
    });

    await assertNoEventReported("user.created", { tags: { api: true } }, () => {
      reporter.notify("user.created");
    });
  });

  it("#assert_event_reported fails when event is not reported", async () => {
    const e = await assertRaises([Assertion], {}, async () => {
      await assertEventReported("user.created", () => {});
    });

    expect(e.message).toBe("Expected an event to be reported, but there were no events reported.");
  });

  it("#assert_event_reported fails when different event is reported", async () => {
    const e = await assertRaises([Assertion], {}, async () => {
      await assertEventReported("user.created", { payload: { id: 123 } }, () => {
        reporter.notify("another.event", { id: 123, name: "John Doe" });
      });
    });

    expect(e.message).toMatch(/Expected an event to be reported matching:/);
    expect(e.message).toMatch(/name: "user\.created"/);
    expect(e.message).toMatch(/but none of the 1 reported events matched:/);
    expect(e.message).toMatch(/another\.event/);
  });

  it("#assert_no_event_reported fails when event is reported", async () => {
    const payload = { id: 123, name: "John Doe" };
    const e = await assertRaises([Assertion], {}, async () => {
      await assertNoEventReported("user.created", () => {
        reporter.notify("user.created", payload);
      });
    });

    expect(e.message).toMatch(/Expected no 'user\.created' event to be reported, but found:/);
    expect(e.message).toMatch(/user\.created/);
  });

  it("assert_events_reported", async () => {
    await assertEventsReported([{ name: "user.created" }, { name: "email.sent" }], () => {
      reporter.notify("user.created", { id: 123 });
      reporter.notify("email.sent", { to: "user@example.com" });
    });
  });

  it("assert_events_reported is order agnostic", async () => {
    await assertEventsReported(
      [{ name: "user.created", payload: { id: 123 } }, { name: "email.sent" }],
      () => {
        reporter.notify("email.sent", { to: "user@example.com" });
        reporter.notify("user.created", { id: 123, name: "John" });
      },
    );
  });

  it("assert_events_reported ignores extra events", async () => {
    await assertEventsReported([{ name: "user.created", payload: { id: 123 } }], () => {
      reporter.notify("extra_event_1");
      reporter.notify("user.created", { id: 123, name: "John" });
      reporter.notify("extra_event_2");
      reporter.notify("extra_event_3");
    });
  });

  it("assert_events_reported works with empty expected array", async () => {
    await assertEventsReported([], () => {
      reporter.notify("some.event");
    });
  });

  it("assert_events_reported fails when one event missing", async () => {
    const e = await assertRaises([Assertion], {}, async () => {
      await assertEventsReported([{ name: "user.created" }, { name: "email.sent" }], () => {
        reporter.notify("user.created", { id: 123 });
        reporter.notify("other.event");
      });
    });

    expect(e.message).toMatch(/Expected an event to be reported matching:/);
    expect(e.message).toMatch(/name: "email.sent"/);
    expect(e.message).toMatch(/but none of the .* reported events matched:/);
  });

  it("assert_events_reported fails when no events reported", async () => {
    const e = await assertRaises([Assertion], {}, async () => {
      await assertEventsReported([{ name: "user.created" }, { name: "email.sent" }], () => {});
    });

    expect(e.message).toBe("Expected 2 events to be reported, but there were no events reported.");
  });

  it("assert_events_reported fails when expecting duplicate events but only one reported", async () => {
    const e = await assertRaises([Assertion], {}, async () => {
      await assertEventsReported([{ name: "user.created" }, { name: "user.created" }], () => {
        reporter.notify("user.created");
      });
    });

    expect(e.message).toMatch(/Expected an event to be reported matching:/);
    expect(e.message).toMatch(/name: "user.created"/);
    expect(e.message).toMatch(/but none of the 1 reported events matched:/);
  });

  it("assert_events_reported passes when expecting duplicate events and both are reported", async () => {
    await assertEventsReported(
      [
        { name: "user.created", payload: { id: 123 } },
        { name: "user.created", payload: { id: 123 } },
      ],
      () => {
        reporter.notify("user.created", { id: 123 });
        reporter.notify("user.created", { id: 123 });
      },
    );
  });
});
