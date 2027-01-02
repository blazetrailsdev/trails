import { Thread } from "@blazetrails/ruby-compat/thread";
import { isNone } from "@blazetrails/ruby-compat/enumerable";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { ActiveSupport } from "./active-support.js";
import { classAttribute } from "./class-attribute.js";
import type { NotifyOptions } from "./event-reporter.js";
import type { Event } from "./notifications/instrumenter.js";
import { Subscriber } from "./subscriber.js";

export class StructuredEventSubscriber extends Subscriber {
  declare static debugMethods: string[];

  static {
    classAttribute.call(this, "debugMethods", { instanceAccessor: false, default: [] });
  }

  static readonly DEBUG_CHECK = (): boolean => !ActiveSupport.eventReporter.isDebugMode();

  static override attachTo(...args: Parameters<typeof Subscriber.attachTo>): string[] {
    const result = super.attachTo(...args);
    this.setSilencedEvents();
    return result;
  }

  private static setSilencedEvents(): void {
    const subscriber = this.subscriber as StructuredEventSubscriber | undefined;
    if (subscriber) {
      subscriber.silencedEvents = Object.fromEntries(
        this.debugMethods.map((method) => [`${method}.${this.namespace}`, this.DEBUG_CHECK]),
      );
    }
  }

  protected static debugOnly(method: string): void {
    this.debugMethods = [...this.debugMethods, method];
    this.setSilencedEvents();
  }

  private _silencedEvents: Record<string, () => boolean>;

  constructor() {
    super();
    this._silencedEvents = {};
  }

  isSilenced(event: string): boolean {
    if (isNone(ActiveSupport.eventReporter.subscribers)) return true;
    const silenced = this._silencedEvents[event];
    return silenced != null && (rbProcCall(silenced) as boolean);
  }

  set silencedEvents(value: Record<string, () => boolean>) {
    this._silencedEvents = value;
  }

  emitEvent(
    name: unknown,
    payload: unknown = null,
    { callerDepth = 1, ...kwargs }: NotifyOptions = {},
  ): unknown {
    try {
      return ActiveSupport.eventReporter.notify(name, payload, {
        ...kwargs,
        callerDepth: callerDepth + 1,
      });
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      return this.handleEventError(name, e);
    }
  }

  emitDebugEvent(
    name: unknown,
    payload: unknown = null,
    { callerDepth = 1, ...kwargs }: NotifyOptions = {},
  ): unknown {
    try {
      return ActiveSupport.eventReporter.debug(name, payload, {
        ...kwargs,
        callerDepth: callerDepth + 1,
      });
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      return this.handleEventError(name, e);
    }
  }

  override call(event: Event): unknown {
    try {
      return super.call(event);
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      return this.handleEventError(event.name, e);
    }
  }

  private handleEventError(name: unknown, error: Error): unknown {
    const reported = ActiveSupport.errorReporter.report(error, { source: name as string });
    if (reported instanceof Promise) new Thread(() => reported);
    return null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => StructuredEventSubscriber, null, "ActiveSupport::StructuredEventSubscriber"],
]);
