import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import {
  EventReporter,
  type EventSubscriber as EventSubscriberInterface,
  type ReportedEvent,
} from "../event-reporter.js";

/** @internal */
export class EventSubscriber implements EventSubscriberInterface {
  readonly events: ReportedEvent[];

  constructor() {
    this.events = [];
  }

  emit(event: ReportedEvent): void {
    this.events.push(event);
  }
}

export function eventMatcher({
  name,
  payload = null,
  tags = {},
  context = {},
  sourceLocation = null,
}: {
  name: string;
  payload?: unknown;
  tags?: Record<string, unknown>;
  context?: Record<string, unknown>;
  sourceLocation?: { filepath?: string; lineno?: number; label?: string } | null;
}): (event: ReportedEvent) => boolean {
  return (event) => {
    if (event.name !== name) return false;
    if (!rbEqual(event.payload, payload)) return false;
    if (!rbEqual(event.tags, tags)) return false;
    if (!rbEqual(event.context, context)) return false;

    for (const key of ["filepath", "lineno", "label"] as const) {
      if (sourceLocation && sourceLocation[key] != null) {
        if (event.sourceLocation![key] !== sourceLocation[key]) return false;
      }
    }

    return true;
  };
}

export const TestHelper = { EventSubscriber, eventMatcher };

EventReporter.TestHelper = TestHelper;
