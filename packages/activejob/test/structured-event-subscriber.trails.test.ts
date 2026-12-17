import { describe, expect, it, vi } from "vitest";
import { NotificationEvent as Event } from "@blazetrails/activesupport";
import { Base } from "../lib/base.js";
import { StructuredEventSubscriber } from "../lib/structured-event-subscriber.js";

describe("ActiveJob::StructuredEventSubscriber", () => {
  it("leaves a job of an anonymous class out of enqueued_classes", () => {
    const subscriber = new StructuredEventSubscriber();
    const emitEvent = vi
      .spyOn(subscriber, "emitEvent")
      .mockImplementation(() => undefined as never);
    const jobs = [new (class extends Base {})()];

    subscriber.enqueueAll(
      new Event("enqueue_all.active_job", null, null, "1", {
        jobs,
        adapter: Base.queueAdapter,
        enqueued_count: 1,
      }),
    );

    expect(emitEvent.mock.calls[0][1]).toMatchObject({ jobCount: 1, enqueuedClasses: {} });
  });
});
