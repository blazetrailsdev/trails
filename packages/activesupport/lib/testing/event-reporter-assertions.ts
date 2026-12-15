import { aryDeleteIf } from "@blazetrails/ruby-compat/array";
import { rbInspect, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { ActiveSupport } from "../active-support.js";
import type { ReportedEvent } from "../event-reporter.js";
import { IsolatedExecutionState } from "../isolated-execution-state.js";
import { assert, assertPredicate, Assertion, flunk } from "./assertions.js";

type Matchers = Record<string, unknown>;
type Block = () => unknown;

const RECORDERS = "active_support_event_reporter_assertions";

/** @internal */
export class Event {
  readonly eventData: ReportedEvent;

  constructor(eventData: ReportedEvent) {
    this.eventData = eventData;
  }

  inspect(): string {
    return `${this.eventData.name} (payload: ${rbInspect(this.eventData.payload)}, tags: ${rbInspect(this.eventData.tags)})`;
  }

  isMatches(name: string, payload: unknown, tags: Matchers): boolean {
    if (name !== this.eventData.name) return false;

    if (payload instanceof Map) {
      if (!this.isMatchesHash(Object.fromEntries(payload) as Matchers, "payload")) return false;
    } else if (
      payload != null &&
      typeof payload === "object" &&
      [Object.prototype, null].includes(Object.getPrototypeOf(payload))
    ) {
      if (!this.isMatchesHash(payload as Matchers, "payload")) return false;
    }

    if (!this.isMatchesHash(tags, "tags")) return false;
    return true;
  }

  /** @missingRailsCall dig — PERMANENT */
  private isMatchesHash(expectedHash: Matchers, eventKey: "payload" | "tags"): boolean {
    const eventHash = this.eventData[eventKey] as Matchers | null;
    return Object.entries(expectedHash).every(([k, v]) => {
      const actual = eventHash?.[k] ?? null;
      if (v instanceof RegExp) {
        return new RegExp(v.source, v.flags.replace(/[gy]/g, "")).test(rbObjAsString(actual));
      } else {
        return rbEqual(actual, v);
      }
    });
  }
}

/** @internal */
export const EventCollector = {
  subscribed: false,

  emit(event: ReportedEvent): boolean {
    this.eventRecorders().forEach((events) => {
      events.push(new Event(event));
    });
    return true;
  },

  async record(block: Block): Promise<Event[]> {
    this.subscribe();
    const events: Event[] = [];
    const eventRecorders = this.eventRecorders();
    eventRecorders.push(events);
    try {
      await block();
      return events;
    } finally {
      aryDeleteIf(eventRecorders, (r) => events === r);
    }
  },

  /** @internal */
  subscribe(): void {
    if (this.subscribed) return;

    if (ActiveSupport.eventReporter) {
      ActiveSupport.eventReporter.subscribe(this);
      this.subscribed = true;
    } else {
      throw new Assertion("No event reporter is configured");
    }
  },

  /** @internal */
  eventRecorders(): Event[][] {
    return (
      IsolatedExecutionState.get<Event[][]>(RECORDERS) ??
      IsolatedExecutionState.set(RECORDERS, [] as Event[][])
    );
  },
};

/** @missingRailsArgs assert_predicate — CONVERGEABLE ported-rails-assertion-bodies-call-expect */
export async function assertNoEventReported(
  name: string | Block | null = null,
  options: { payload?: unknown; tags?: Matchers } | Block = {},
  block?: Block,
): Promise<void> {
  if (typeof name === "function") {
    block = name;
    name = null;
  }
  if (typeof options === "function") {
    block = options;
    options = {};
  }
  const { payload = {}, tags = {} } = options;
  const events = await EventCollector.record(block!);

  if (name == null) {
    assertPredicate(events, (e) => e.length === 0);
  } else {
    const matchingEvent = events.find((event) => event.isMatches(name, payload, tags));
    if (matchingEvent) {
      const message =
        `Expected no '${name}' event to be reported, but found:\n  ` + matchingEvent.inspect();
      flunk(message);
    }
    assert(true);
  }
}

export async function assertEventReported(
  name: string,
  options: { payload?: unknown; tags?: Matchers } | Block = {},
  block?: Block,
): Promise<ReportedEvent | undefined> {
  if (typeof options === "function") {
    block = options;
    options = {};
  }
  const { payload = null, tags = {} } = options;
  const events = await EventCollector.record(block!);

  let event: Event | undefined;
  if (events.length === 0) {
    flunk("Expected an event to be reported, but there were no events reported.");
  } else if ((event = events.find((event) => event.isMatches(name, payload, tags)))) {
    assert(true);
    return event.eventData;
  } else {
    const message =
      "Expected an event to be reported matching:\n  " +
      `name: ${rbInspect(name)}\n  ` +
      `payload: ${rbInspect(payload)}\n  ` +
      `tags: ${rbInspect(tags)}\n` +
      `but none of the ${events.length} reported events matched:\n  ` +
      events.map((e) => e.inspect()).join("\n  ");
    flunk(message);
  }
  return undefined;
}

export async function assertEventsReported(
  expectedEvents: { name: string; payload?: unknown; tags?: Matchers }[],
  block: Block,
): Promise<void> {
  const events = await EventCollector.record(block);

  if (events.length === 0 && expectedEvents.length > 0) {
    flunk(
      `Expected ${expectedEvents.length} events to be reported, but there were no events reported.`,
    );
  }

  const eventsCopy = [...events];

  for (const expectedEvent of expectedEvents) {
    const name = expectedEvent.name;
    const payload = expectedEvent.payload ?? {};
    const tags = expectedEvent.tags ?? {};

    const matchingEventIndex = eventsCopy.findIndex((event) =>
      event.isMatches(name, payload, tags),
    );

    if (matchingEventIndex !== -1) {
      eventsCopy.splice(matchingEventIndex, 1);
    } else {
      const message =
        "Expected an event to be reported matching:\n  " +
        `name: ${rbInspect(name)}\n  ` +
        `payload: ${rbInspect(payload)}\n  ` +
        `tags: ${rbInspect(tags)}\n` +
        `but none of the ${events.length} reported events matched:\n  ` +
        events.map((e) => e.inspect()).join("\n  ");
      flunk(message);
    }
  }

  assert(true);
}

export function withDebugEventReporting<T>(block: () => T): T {
  return ActiveSupport.eventReporter.withDebug(block);
}

export const EventReporterAssertions = {
  assertNoEventReported,
  assertEventReported,
  assertEventsReported,
  withDebugEventReporting,
};
