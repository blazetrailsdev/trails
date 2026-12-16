import {
  NotificationEvent as Event,
  StructuredEventSubscriber as BaseStructuredEventSubscriber,
} from "@blazetrails/activesupport";
import { round } from "@blazetrails/ruby-compat/numeric";
import { rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";

export class StructuredEventSubscriber extends BaseStructuredEventSubscriber {
  deliver(event: Event): void {
    const exception = event.payload.exception_object as Error | null | undefined;
    const payload: Record<string, unknown> = {
      messageId: event.payload.messageId,
      durationMs: round(event.duration, 2),
      mail: event.payload.mail,
      performDeliveries: event.payload.performDeliveries,
    };

    if (exception != null) {
      payload.exceptionClass = rbModName(rbObjClass(exception));
      payload.exceptionMessage = exception.message;
    }

    this.emitDebugEvent("action_mailer.delivered", payload);
  }

  process(event: Event): void {
    this.emitDebugEvent("action_mailer.processed", {
      mailer: event.payload.mailer,
      action: event.payload.action,
      durationMs: round(event.duration, 2),
    });
  }

  static {
    this.debugOnly("deliver");
    this.debugOnly("process");
  }
}

StructuredEventSubscriber.attachTo("action_mailer");
