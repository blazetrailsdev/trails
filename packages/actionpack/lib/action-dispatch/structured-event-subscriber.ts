import { HTTP_STATUS_CODES } from "@blazetrails/rack";
import {
  StructuredEventSubscriber as BaseStructuredEventSubscriber,
  NotificationEvent as Event,
} from "@blazetrails/activesupport";

/** @internal */
export class StructuredEventSubscriber extends BaseStructuredEventSubscriber {
  redirect(event: Event): void {
    const payload = event.payload;
    const status = payload.status as number;

    this.emitEvent("action_dispatch.redirect", {
      location: payload.location,
      status: status,
      statusName: HTTP_STATUS_CODES[status],
      durationMs: Math.round(event.duration * 100) / 100,
      sourceLocation: payload.sourceLocation,
    });
  }
}

StructuredEventSubscriber.attachTo("action_dispatch");
