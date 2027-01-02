import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { aryDeleteIf } from "@blazetrails/ruby-compat/array";
import { rbFCallerLocations } from "@blazetrails/ruby-compat/backtrace-location";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbModName, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { rbEqq } from "@blazetrails/ruby-compat/rb-equal";
import { extractOptionsBang, isExtractableOptions } from "./core-ext/array/extract-options.js";
import { currentErrorReporter } from "./error-reporter.js";
import type { TestHelper } from "./event-reporter/test-helper.js";
import { transformKeys } from "./hash-utils.js";
import { ActiveSupport } from "./namespaces.js";
import { ParameterFilter } from "./parameter-filter.js";

type Tags = Readonly<Record<string, unknown>>;

type Context = Readonly<Record<string, unknown>>;

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    value != null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as PromiseLike<unknown>).then === "function"
  );
}

function isKeywordOptions(value: unknown): value is { raiseOnError?: unknown } {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  return keys.length > 0 && keys.every((key) => key === "raiseOnError");
}

/** @internal */
export class TagStack {
  static readonly EMPTY_TAGS: Tags = Object.freeze({});
  static readonly FIBER_KEY = "event_reporter_tags";

  static tags(): Tags {
    return Fiber.get<Tags>(this.FIBER_KEY) ?? this.EMPTY_TAGS;
  }

  /** @inventedArm fork — PERMANENT */
  static withTags<T>(...args: [...args: unknown[], block: () => T]): T {
    const block = args.pop() as () => T;
    const kwargs = extractOptionsBang(args);
    const existingTags = this.tags();
    const tags = rbObjDup(existingTags) as Record<string, unknown>;
    Object.assign(tags, this.resolveTags(args, kwargs));
    const newTags = Object.freeze(tags);

    return Fiber.fork(this.FIBER_KEY, () => {
      Fiber.set(this.FIBER_KEY, newTags);
      return rbEnsure(block, () => Fiber.set(this.FIBER_KEY, existingTags));
    });
  }

  private static resolveTags(
    args: unknown[],
    kwargs: Record<string, unknown>,
  ): Record<string, unknown> {
    const tags: Record<string, unknown> = {};
    for (const arg of args) {
      if (typeof arg === "string") {
        tags[arg] = true;
      } else if (isExtractableOptions(arg)) {
        for (const [key, value] of Object.entries(arg as object)) tags[key] = value;
      } else {
        tags[rbModName((arg as object).constructor)!] = arg;
      }
    }
    for (const [key, value] of Object.entries(kwargs)) tags[key] = value;
    return tags;
  }
}

/** @internal */
export class EventContext {
  static readonly EMPTY_CONTEXT: Context = Object.freeze({});
  static readonly FIBER_KEY = "event_reporter_context";

  static context(): Context {
    return Fiber.get<Context>(this.FIBER_KEY) ?? this.EMPTY_CONTEXT;
  }

  static setContext(contextHash: Context): void {
    const newContext = rbObjDup(this.context()) as Record<string, unknown>;
    for (const [key, value] of Object.entries(contextHash)) newContext[key] = value;

    Fiber.set(this.FIBER_KEY, Object.freeze(newContext));
  }

  static clear(): void {
    Fiber.set(this.FIBER_KEY, this.EMPTY_CONTEXT);
  }
}

/** @noRailsEquivalent PERMANENT */
export interface EventContextStore {
  context(): Context;
  setContext(contextHash: Context): void;
  clear(): void;
}

/** @noRailsEquivalent PERMANENT */
export interface ReportedEvent {
  name: string;
  payload: unknown;
  tags: Tags;
  context: Context;
  timestamp: number;
  sourceLocation?: { filepath: string; lineno: number; label: string | null };
}

/** @noRailsEquivalent PERMANENT */
export interface EventSubscriber {
  emit(event: ReportedEvent): unknown;
}

type EventSubscriberClass = abstract new (...args: never[]) => EventSubscriber;

type Filter = (event: ReportedEvent) => unknown;

interface SubscriberEntry {
  subscriber: EventSubscriber;
  filter: Filter | null;
}

/** @noRailsEquivalent PERMANENT */
export interface NotifyOptions {
  callerDepth?: number;
  [kwarg: string]: unknown;
}

export class EventReporter {
  declare static TestHelper: typeof TestHelper;

  static contextStore: EventContextStore = EventContext;

  private _raiseOnError: unknown;

  private _debugMode: unknown;

  private _payloadFilter: ParameterFilter | null = null;

  readonly subscribers: SubscriberEntry[];

  constructor(...args: [...EventSubscriber[], { raiseOnError?: boolean }] | EventSubscriber[]) {
    const { raiseOnError = false } = (
      isKeywordOptions(args.at(-1)) ? extractOptionsBang(args as unknown[]) : {}
    ) as { raiseOnError?: boolean };
    const subscribers = args as EventSubscriber[];
    this.subscribers = [];
    subscribers.forEach((subscriber) => this.subscribe(subscriber));
    this._debugMode = false;
    this._raiseOnError = raiseOnError;
  }

  set raiseOnError(value: unknown) {
    this._raiseOnError = value;
  }

  set debugMode(value: unknown) {
    this._debugMode = value;
  }

  subscribe(subscriber: EventSubscriber, filter: Filter | null = null): SubscriberEntry[] {
    if (!rbObjRespondTo(subscriber, "emit")) {
      throw new ArgumentError(
        `Event subscriber ${rbModName((subscriber as object).constructor)} must respond to #emit`,
      );
    }
    this.subscribers.push({ subscriber, filter });
    return this.subscribers;
  }

  unsubscribe(subscriber: EventSubscriber | EventSubscriberClass): SubscriberEntry[] {
    aryDeleteIf(this.subscribers, (s) => rbEqq(subscriber, s.subscriber));
    return this.subscribers;
  }

  /** @inventedArm if — PERMANENT */
  notify(
    nameOrObject: unknown,
    payload: unknown = null,
    { callerDepth = 1, ...kwargs }: NotifyOptions = {},
  ): null {
    const name = this.resolveName(nameOrObject);
    payload = this.resolvePayload(nameOrObject, payload, kwargs);

    const event: ReportedEvent = {
      name,
      payload,
      tags: TagStack.tags(),
      context: this.contextStore().context(),
      timestamp: Process.clockGettime(Process.CLOCK_REALTIME, ":nanosecond"),
    };

    const callerLocation = rbFCallerLocations(callerDepth, 1)[0] ?? null;

    if (callerLocation) {
      const sourceLocation = {
        filepath: callerLocation.path,
        lineno: callerLocation.lineno,
        label: callerLocation.label,
      };
      event.sourceLocation = sourceLocation;
    }

    for (const subscriberEntry of this.subscribers) {
      try {
        const subscriber = subscriberEntry.subscriber;
        const filter = subscriberEntry.filter;

        if (filter) {
          const matched = filter(event);
          if (isThenable(matched)) {
            new Thread(async () => {
              try {
                await matched;
              } catch (error) {
                await currentErrorReporter.report(error as Error, { handled: true });
              }
            });
            throw new ArgumentError("an event filter must answer synchronously");
          }
          if (matched == null || matched === false) continue;
        }

        const emitted = subscriber.emit(event);
        if (isThenable(emitted)) {
          new Thread(async () => {
            try {
              await emitted;
            } catch (error) {
              await currentErrorReporter.report(error as Error, { handled: true });
            }
          });
          throw new ArgumentError("an event subscriber's emit must answer synchronously");
        }
      } catch (subscriberError) {
        if (!(subscriberError instanceof Error)) throw subscriberError;
        if (this.isRaiseOnError()) {
          throw subscriberError;
        } else {
          const reported = currentErrorReporter.report(subscriberError, { handled: true });
          if (reported instanceof Promise) new Thread(() => reported);
        }
      }
    }

    return null;
  }

  /** @inventedArm fork — PERMANENT */
  withDebug<T>(block: () => T): T {
    const prior = Fiber.get("event_reporter_debug_mode");
    return Fiber.fork("event_reporter_debug_mode", () => {
      Fiber.set("event_reporter_debug_mode", true);
      return rbEnsure(block, () => Fiber.set("event_reporter_debug_mode", prior));
    });
  }

  isDebugMode(): boolean {
    const debugMode = this._debugMode;
    return (
      (debugMode != null && debugMode !== false) || Fiber.get("event_reporter_debug_mode") === true
    );
  }

  debug(
    nameOrObject: unknown,
    payload: unknown = null,
    { callerDepth = 1, ...kwargs }: NotifyOptions = {},
    block?: () => Record<string, unknown>,
  ): null {
    if (this.isDebugMode()) {
      if (block) {
        this.notify(nameOrObject, payload, {
          ...kwargs,
          ...block(),
          callerDepth: callerDepth + 1,
        });
      } else {
        this.notify(nameOrObject, payload, { ...kwargs, callerDepth: callerDepth + 1 });
      }
    }
    return null;
  }

  tagged<T>(...args: [...args: unknown[], block: () => T]): T {
    return TagStack.withTags<T>(...args);
  }

  setContext(context: Context): void {
    this.contextStore().setContext(context);
  }

  clearContext(): void {
    this.contextStore().clear();
  }

  context(): Context {
    return this.contextStore().context();
  }

  reloadPayloadFilter(): ParameterFilter {
    this._payloadFilter = null;
    return this.payloadFilter();
  }

  private isRaiseOnError(): boolean {
    return this._raiseOnError != null && this._raiseOnError !== false;
  }

  private contextStore(): EventContextStore {
    return (this.constructor as typeof EventReporter).contextStore;
  }

  private payloadFilter(): ParameterFilter {
    return (this._payloadFilter ??= (() => {
      const mask = ParameterFilter.FILTERED;
      return new ParameterFilter(ActiveSupport.filterParameters, { mask });
    })());
  }

  private resolveName(nameOrObject: unknown): string {
    if (typeof nameOrObject === "string") {
      return nameOrObject;
    } else {
      return rbModName((nameOrObject as object).constructor)!;
    }
  }

  private resolvePayload(
    nameOrObject: unknown,
    payload: unknown,
    kwargs: Record<string, unknown>,
  ): unknown {
    const anyKwargs = Object.keys(kwargs).length > 0;
    if (typeof nameOrObject === "string") {
      if (payload != null && payload !== false && anyKwargs)
        this.handleUnexpectedArgs(nameOrObject, payload, kwargs);
      if (anyKwargs) {
        return this.payloadFilter().filter(transformKeys(kwargs, (key) => key));
      } else if (payload != null && payload !== false) {
        return this.payloadFilter().filter(
          transformKeys(payload as Record<string, unknown>, (key) => key),
        );
      }
      return null;
    } else {
      if ((payload != null && payload !== false) || anyKwargs)
        this.handleUnexpectedArgs(nameOrObject, payload, kwargs);
      return nameOrObject;
    }
  }

  private handleUnexpectedArgs(
    nameOrObject: unknown,
    payload: unknown,
    kwargs: Record<string, unknown>,
  ): void {
    const message =
      "Rails.event.notify accepts either an event object, a payload hash, or keyword arguments.\n" +
      `Received: ${rbInspect(nameOrObject)}, ${rbInspect(payload)}, ${rbInspect(kwargs)}\n`;

    if (this.isRaiseOnError()) {
      throw new ArgumentError(message);
    } else {
      const reported = currentErrorReporter.report(new ArgumentError(message), { handled: true });
      if (reported instanceof Promise) new Thread(() => reported);
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => EventContext, null, "ActiveSupport::EventContext"],
  [() => EventReporter, null, "ActiveSupport::EventReporter"],
  [() => TagStack, null, "ActiveSupport::TagStack"],
]);
