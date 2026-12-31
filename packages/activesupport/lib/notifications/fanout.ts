import { rbModName, rbProcCall } from "@blazetrails/ruby-compat/object";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { Process } from "@blazetrails/ruby-compat/process";
import { Time } from "@blazetrails/date";
import { Event } from "./instrumenter.js";
import { IsolatedExecutionState } from "../isolated-execution-state.js";

export class InstrumentationSubscriberError extends Error {
  readonly exceptions: Error[];

  constructor(exceptions: Error[]) {
    const names = exceptions.map((e) => rbModName(e.constructor));
    super(`Exception(s) occurred within instrumentation subscribers: ${names.join(", ")}`, {
      cause: exceptions[0],
    });
    this.name = "InstrumentationSubscriberError";
    this.exceptions = exceptions;
  }
}

/** @internal */
export function iterateGuardingExceptions<T>(collection: T[], fn: (item: T) => void): T[] {
  switch (collection.length) {
    case 0:
      break;
    case 1:
      collection.forEach((item) => fn(item));
      break;
    default: {
      let exceptions: Error[] | null = null;

      for (const item of collection) {
        try {
          fn(item);
        } catch (e) {
          exceptions ??= [];
          exceptions.push(e instanceof Error ? e : new Error(String(e)));
        }
      }

      if (exceptions) {
        exceptions = exceptions.flatMap((exception) =>
          exception instanceof InstrumentationSubscriberError ? exception.exceptions : [exception],
        );
        if (exceptions.length === 1) {
          throw exceptions[0];
        } else {
          throw new InstrumentationSubscriberError(exceptions);
        }
      }
    }
  }

  return collection;
}

export type EventedListener = {
  start(name: string, id: unknown, payload: Record<string, unknown>): void;
  finish(name: string, id: unknown, payload: Record<string, unknown>): void;
};

type TimedArguments = [
  name: string,
  start: Time | number | null,
  finish: Time | number | null,
  id: unknown,
  payload: Record<string, unknown>,
];

type TimedCallback = ((...args: TimedArguments) => void) | { call(...args: TimedArguments): void };

type EventObjectCallback = ((event: Event) => void) | { call(event: Event): void };

type Delegate = EventedListener | TimedCallback | EventObjectCallback;

type Listener = {
  call(
    eventOrName: Event & string,
    start: Time | number,
    finish: Time | number,
    id: string,
    payload: Event["payload"],
  ): void;
};

export type CallableListener = (Listener["call"] & Listener) | Listener;

export class Matcher {
  readonly pattern: RegExp;
  readonly exclusions = new Set<string>();

  static wrap(pattern: string | RegExp | null): AnyMatcher {
    if (typeof pattern === "string") {
      return new StringMatcher(pattern);
    } else if (pattern == null) {
      return new AllMessages();
    } else {
      return new Matcher(pattern);
    }
  }

  constructor(pattern: RegExp) {
    this.pattern = pattern;
  }

  unsubscribeBang(name: string): void {
    this.pattern.lastIndex = 0;
    if (this.pattern.test(name)) this.exclusions.add(name);
  }

  matches(name: string): boolean {
    this.pattern.lastIndex = 0;
    return this.pattern.test(name) && !this.exclusions.has(name);
  }
}

class StringMatcher {
  constructor(readonly pattern: string) {}

  unsubscribeBang(_name: string): boolean {
    return false;
  }

  matches(name: string): boolean {
    return this.pattern === name;
  }
}

export class AllMessages {
  unsubscribeBang(_name: string): boolean {
    return false;
  }

  matches(_name: string): boolean {
    return true;
  }
}

type AnyMatcher = Matcher | StringMatcher | AllMessages;

type GroupClass = typeof ListenerGroup;

export abstract class BaseGroup<L = Delegate> {
  protected listeners: L[];

  constructor(listeners: L[], _name: string, _id: unknown, _payload: Record<string, unknown>) {
    this.listeners = listeners;
  }

  each(block: (listener: L) => void): L[] {
    return iterateGuardingExceptions(this.listeners, block);
  }

  abstract start(name: string, id: unknown, payload: Record<string, unknown>): void;

  abstract finish(name: string, id: unknown, payload: Record<string, unknown>): void;
}

declare class ListenerGroup extends BaseGroup {
  override start(name: string, id: unknown, payload: Record<string, unknown>): void;
  override finish(name: string, id: unknown, payload: Record<string, unknown>): void;
}

export abstract class BaseTimeGroup extends BaseGroup<TimedCallback> {
  private startTime: Time | number = 0;

  override start(_name: string, _id: unknown, _payload: Record<string, unknown>): void {
    this.startTime = this.now();
  }

  override finish(name: string, id: unknown, payload: Record<string, unknown>): void {
    const stopTime = this.now();
    this.each((listener) => {
      rbProcCall(listener, name, this.startTime, stopTime, id, payload);
    });
  }

  protected abstract now(): Time | number;
}

export class MonotonicTimedGroup extends BaseTimeGroup {
  protected override now(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC);
  }
}

export class TimedGroup extends BaseTimeGroup {
  protected override now(): Time {
    return Time.now();
  }
}

export class EventedGroup extends BaseGroup<EventedListener> {
  override start(name: string, id: unknown, payload: Record<string, unknown>): void {
    this.each((s) => {
      s.start(name, id, payload);
    });
  }

  override finish(name: string, id: unknown, payload: Record<string, unknown>): void {
    this.each((s) => {
      s.finish(name, id, payload);
    });
  }
}

export class EventObjectGroup extends BaseGroup<EventObjectCallback> {
  private _event: Event | null = null;

  get event(): Event | null {
    return this._event;
  }

  override start(name: string, id: unknown, payload: Record<string, unknown>): void {
    this._event = this.buildEvent(name, id, payload);
    this._event.startBang();
  }

  override finish(_name: string, _id: unknown, payload: Record<string, unknown>): void {
    this._event!.payload = payload;
    this._event!.finishBang();

    this.each((s) => {
      rbProcCall(s, this._event);
    });
  }

  private buildEvent(name: string, id: unknown, payload: Record<string, unknown>): Event {
    return new Event(name, null, null, String(id), payload);
  }
}

export class Handle {
  private _name: string;
  private _id: unknown;
  private _payload: Record<string, unknown>;
  private groups: BaseGroup[];
  private state: ":initialized" | ":started" | ":finished" = ":initialized";

  constructor(
    _notifier: Fanout,
    name: string,
    id: unknown,
    groups: BaseGroup[],
    payload: Record<string, unknown>,
  ) {
    this._name = name;
    this._id = id;
    this._payload = payload;
    this.groups = groups;
  }

  start(): void {
    this.ensureStateBang(":initialized");
    this.state = ":started";

    iterateGuardingExceptions(this.groups, (group) => {
      group.start(this._name, this._id, this._payload);
    });
  }

  finish(): void {
    this.finishWithValues(this._name, this._id, this._payload);
  }

  finishWithValues(name: string, id: unknown, payload: Record<string, unknown>): void {
    this.ensureStateBang(":started");
    this.state = ":finished";

    iterateGuardingExceptions(this.groups, (group) => {
      group.finish(name, id, payload);
    });
  }

  private ensureStateBang(expected: string): void {
    if (this.state !== expected) {
      throw new ArgumentError(`expected state to be ${expected} but was ${this.state}`);
    }
  }
}

/** @internal */
export const NullHandle = {
  start(): void {},

  finish(): void {},

  finishWithValues(_name: string, _id: unknown, _payload: Record<string, unknown>): void {},
};

type PartitionedGroups = [Map<GroupClass, Delegate[]>, Map<GroupClass, Delegate[]>];

export class Fanout {
  private stringSubscribers = new Map<string, Evented[]>();
  private otherSubscribers: Evented[] = [];
  private allListenersForCache = new Map<string, Evented[]>();
  private groupsForCache = new Map<string, PartitionedGroups>();

  private readonly _handleStackKey = Symbol("as_fanout_handle_stack");

  private handleStack(): (Handle | typeof NullHandle)[] {
    return (
      IsolatedExecutionState.get<(Handle | typeof NullHandle)[]>(this._handleStackKey) ??
      IsolatedExecutionState.set(this._handleStackKey, [])
    );
  }

  inspect(): string {
    const totalPatterns = this.stringSubscribers.size + this.otherSubscribers.length;
    return `#<${rbModName(this.constructor)} (${totalPatterns} patterns)>`;
  }

  subscribe(
    pattern: string | RegExp | null,
    callable: EventedListener | CallableListener,
    monotonic = false,
  ): Evented {
    const subscriber = Subscribers.new(pattern, callable, monotonic);

    if (typeof pattern === "string") {
      let list = this.stringSubscribers.get(pattern);
      if (!list) {
        list = [];
        this.stringSubscribers.set(pattern, list);
      }
      list.push(subscriber);
      this.clearCache(pattern);
    } else if (pattern == null || pattern instanceof RegExp) {
      this.otherSubscribers.push(subscriber);
      this.clearCache();
    } else {
      throw new ArgumentError("pattern must be specified as a String, Regexp or empty");
    }

    return subscriber;
  }

  unsubscribe(subscriberOrName: Evented | string | null): void {
    if (typeof subscriberOrName === "string") {
      const list = this.stringSubscribers.get(subscriberOrName);
      if (list) list.length = 0;
      this.clearCache(subscriberOrName);
      for (const sub of this.otherSubscribers) {
        sub.unsubscribeBang(subscriberOrName);
      }
    } else {
      const pattern = subscriberOrName?.pattern;
      if (pattern instanceof StringMatcher) {
        const list = this.stringSubscribers.get(pattern.pattern);
        if (list) {
          const idx = list.findIndex((sub) => sub === subscriberOrName);
          if (idx !== -1) list.splice(idx, 1);
        }
        this.clearCache(pattern.pattern);
      } else {
        const idx = this.otherSubscribers.findIndex((sub) => sub === subscriberOrName);
        if (idx !== -1) this.otherSubscribers.splice(idx, 1);
        this.clearCache();
      }
    }
  }

  clearCache(key?: string): void {
    if (key) {
      this.allListenersForCache.delete(key);
      this.groupsForCache.delete(key);
    } else {
      this.allListenersForCache.clear();
      this.groupsForCache.clear();
    }
  }

  /** @missingRailsCall transform_values — PERMANENT */
  groupListeners(listeners: Evented[]): Map<GroupClass, Delegate[]> {
    const groups = new Map<GroupClass, Delegate[]>();
    for (const s of listeners) {
      const groupClass = s.groupClass();
      let list = groups.get(groupClass);
      if (!list) {
        list = [];
        groups.set(groupClass, list);
      }
      list.push(s.delegate);
    }
    return groups;
  }

  groupsFor(name: string): Map<GroupClass, Delegate[]> {
    let partitioned = this.groupsForCache.get(name);
    if (!partitioned) {
      const listeners = this.allListenersFor(name);
      partitioned = partition(listeners, (l) => l.silenceable).map((l) =>
        this.groupListeners(l),
      ) as PartitionedGroups;
      this.groupsForCache.set(name, partitioned);
    }
    const [silenceableGroups, cachedGroups] = partitioned;
    let groups = cachedGroups;

    if (silenceableGroups.size > 0) {
      for (const [groupClass, subscriptions] of silenceableGroups) {
        const activeSubscriptions = subscriptions.filter((s) => {
          const silenced = (s as unknown as { isSilenced(name: string): unknown }).isSilenced(name);
          return silenced == null || silenced === false;
        });
        if (activeSubscriptions.length > 0) {
          if (groups === cachedGroups) groups = new Map(groups);
          const baseGroups = groups.get(groupClass);
          groups.set(
            groupClass,
            baseGroups ? [...baseGroups, ...activeSubscriptions] : activeSubscriptions,
          );
        }
      }
    }

    return groups;
  }

  buildHandle(
    name: string,
    id: unknown,
    payload: Record<string, unknown>,
  ): Handle | typeof NullHandle {
    const groups = [...this.groupsFor(name)].map(
      ([groupKlass, groupedListeners]) => new groupKlass(groupedListeners, name, id, payload),
    );

    if (groups.length === 0) {
      return NullHandle;
    } else {
      return new Handle(this, name, id, groups, payload);
    }
  }

  start(name: string, id: unknown, payload: Record<string, unknown>): void {
    const handleStack = this.handleStack();
    const handle = this.buildHandle(name, id, payload);
    handleStack.push(handle);
    handle.start();
  }

  finish(
    name: string,
    id: unknown,
    payload: Record<string, unknown>,
    _listeners: unknown = null,
  ): void {
    const handleStack = this.handleStack();
    const handle = handleStack.pop();
    handle!.finishWithValues(name, id, payload);
  }

  publish(name: string, ...args: unknown[]): void {
    iterateGuardingExceptions(this.listenersFor(name), (s) => {
      s.publish(name, ...args);
    });
  }

  publishEvent(event: Event): void {
    iterateGuardingExceptions(this.listenersFor(event.name), (s) => {
      s.publishEvent(event);
    });
  }

  allListenersFor(name: string): Evented[] {
    let listeners = this.allListenersForCache.get(name);
    if (!listeners) {
      listeners = [
        ...(this.stringSubscribers.get(name) ?? []),
        ...this.otherSubscribers.filter((s) => s.isSubscribedTo(name)),
      ];
      this.allListenersForCache.set(name, listeners);
    }
    return listeners;
  }

  listenersFor(name: string): Evented[] {
    return this.allListenersFor(name).filter((s) => !s.isSilenced(name));
  }

  listening(name: string): boolean {
    return this.allListenersFor(name).some((s) => !s.isSilenced(name));
  }

  wait(): void {}

  /** @noRailsEquivalent PERMANENT */
  clear(): void {
    this.stringSubscribers.clear();
    this.otherSubscribers.length = 0;
    this.clearCache();
  }
}

export class Evented<D = Delegate> {
  readonly pattern: AnyMatcher;
  readonly delegate: D;
  readonly silenceable: boolean;
  private canPublish: boolean;
  private canPublishEvent: boolean;

  constructor(pattern: string | RegExp | null, delegate: D) {
    this.pattern = Matcher.wrap(pattern);
    this.delegate = delegate;
    this.silenceable = typeof (delegate as { isSilenced?: unknown })?.isSilenced === "function";
    this.canPublish = typeof (delegate as { publish?: unknown })?.publish === "function";
    this.canPublishEvent =
      typeof (delegate as { publishEvent?: unknown })?.publishEvent === "function";
  }

  groupClass(): GroupClass {
    return EventedGroup;
  }

  publish(name: string, ...args: unknown[]): void {
    if (this.canPublish) {
      (this.delegate as { publish(name: string, ...args: unknown[]): void }).publish(name, ...args);
    }
  }

  publishEvent(event: Event): void {
    if (this.canPublishEvent) {
      (this.delegate as { publishEvent(event: Event): void }).publishEvent(event);
    } else {
      this.publish(event.name, event.time, event.end, event.transactionId, event.payload);
    }
  }

  isSilenced(name: string): boolean {
    if (!this.silenceable) return false;
    const silenced = (this.delegate as { isSilenced(name: string): unknown }).isSilenced(name);
    return silenced != null && silenced !== false;
  }

  isSubscribedTo(name: string): boolean {
    return this.pattern.matches(name);
  }

  unsubscribeBang(name: string): void {
    this.pattern.unsubscribeBang(name);
  }
}

export class Timed extends Evented<TimedCallback> {
  override groupClass(): GroupClass {
    return TimedGroup;
  }

  override publish(name: string, ...args: unknown[]): void {
    rbProcCall(this.delegate, name, ...args);
  }
}

export class MonotonicTimed extends Timed {
  override groupClass(): GroupClass {
    return MonotonicTimedGroup;
  }
}

export class EventObject extends Evented<EventObjectCallback> {
  override groupClass(): GroupClass {
    return EventObjectGroup;
  }

  override publishEvent(event: Event): void {
    rbProcCall(this.delegate, event);
  }
}

export class Subscribers {
  static new(
    pattern: string | RegExp | null,
    listener: EventedListener | CallableListener,
    monotonic: boolean,
  ): Evented {
    if (
      typeof listener === "object" &&
      listener !== null &&
      "start" in listener &&
      "finish" in listener
    ) {
      return new Evented(pattern, listener);
    }

    const procish = (typeof listener === "function" ? listener : listener.call) as (
      ...args: never[]
    ) => void;

    if (procish.length === 1) {
      return new EventObject(pattern, listener as EventObjectCallback);
    }
    return monotonic ? new MonotonicTimed(pattern, listener) : new Timed(pattern, listener);
  }

  static readonly Matcher = Matcher;
  static readonly Evented = Evented;
  static readonly Timed = Timed;
  static readonly MonotonicTimed = MonotonicTimed;
  static readonly EventObject = EventObject;
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Fanout, null, "ActiveSupport::Notifications::Fanout"],
  [() => BaseGroup, null, "ActiveSupport::Notifications::Fanout::BaseGroup"],
  [() => BaseTimeGroup, null, "ActiveSupport::Notifications::Fanout::BaseTimeGroup"],
  [() => EventedGroup, null, "ActiveSupport::Notifications::Fanout::EventedGroup"],
  [() => EventObjectGroup, null, "ActiveSupport::Notifications::Fanout::EventObjectGroup"],
  [() => Handle, null, "ActiveSupport::Notifications::Fanout::Handle"],
  [() => MonotonicTimedGroup, null, "ActiveSupport::Notifications::Fanout::MonotonicTimedGroup"],
  [() => NullHandle, null, "ActiveSupport::Notifications::Fanout::NullHandle"],
  [() => Subscribers, null, "ActiveSupport::Notifications::Fanout::Subscribers"],
  [() => Evented, null, "ActiveSupport::Notifications::Fanout::Subscribers::Evented"],
  [() => EventObject, null, "ActiveSupport::Notifications::Fanout::Subscribers::EventObject"],
  [() => Matcher, null, "ActiveSupport::Notifications::Fanout::Subscribers::Matcher"],
  [
    () => AllMessages,
    null,
    "ActiveSupport::Notifications::Fanout::Subscribers::Matcher::AllMessages",
  ],
  [() => MonotonicTimed, null, "ActiveSupport::Notifications::Fanout::Subscribers::MonotonicTimed"],
  [() => Timed, null, "ActiveSupport::Notifications::Fanout::Subscribers::Timed"],
  [() => TimedGroup, null, "ActiveSupport::Notifications::Fanout::TimedGroup"],
  [
    () => InstrumentationSubscriberError,
    null,
    "ActiveSupport::Notifications::InstrumentationSubscriberError",
  ],
]);
