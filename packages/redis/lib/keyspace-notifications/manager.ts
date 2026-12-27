import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbAryInitialize } from "@blazetrails/ruby-compat/array";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { block } from "@blazetrails/ruby-compat/hash";
import { Monitor, newCond, type MonitorConditionVariable } from "@blazetrails/ruby-compat/monitor";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { rbGetKwargs } from "@blazetrails/ruby-compat/keyword-splat";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbInspect, rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { RedisClient } from "@blazetrails/redis-client";
import { Client } from "../client.js";
import type { Key } from "../commands.js";
import { BaseConnectionError, CommandError, SubscriptionError } from "../errors.js";
import { KeyspaceNotifications, ParseError } from "../keyspace-notifications.js";
import type { Redis } from "../redis.js";
import * as Channels from "./channels.js";
import type { Notification } from "./notification.js";
import * as Parser from "./parser.js";

type Handler = (notification: Notification) => unknown;
type Db = number | bigint | string;

/** @internal */
export class Registration extends Struct.new("handler", "failed") {
  declare handler: Handler | null;
  declare failed: boolean | null;
}

interface Marker {
  entry: Registration;
  batch: Map<string, Registration>;
  seq: number;
}

interface Probe {
  entry: Registration;
  seq: number;
}

export class Manager {
  static readonly DEFAULT_CLOSE_TIMEOUT = 2;
  static readonly DEFAULT_RECONNECT_ATTEMPTS: readonly number[] = Object.freeze([
    0.5, 1, 2, 4, 8, 16, 30, 30, 30, 30,
  ]);
  static readonly SUBSCRIBE_ACK_TIMEOUT = 5;

  /** @internal */
  _redis: Redis;
  /** @internal */
  _errorHandler: ((error: unknown) => unknown) | null;
  /** @internal */
  _reconnectAttempts: readonly number[];
  /** @internal */
  _handlers = new Map<string, Registration>();
  /** @internal */
  _confirmed = new Map<string, number>();
  /** @internal */
  _confirmSeq = 0;
  /** @internal */
  _pendingAcks = new Map<string, (number | null)[]>();
  /** @internal */
  _defaultHandler: Handler | null = null;
  /** @internal */
  _reconnectHandler: (() => unknown) | null = null;
  /** @internal */
  _lock = new Monitor();
  /** @internal */
  _cond: MonitorConditionVariable = newCond.call(this._lock);
  /** @internal */
  _thread: Thread | null = null;
  /** @internal */
  _listenerError: unknown = null;
  /** @internal */
  _listenerErrorEpoch = 0;
  /** @internal */
  _reconnectNow = false;
  /** @internal */
  _removing = new Map<string, Registration>();
  /** @internal */
  _unvalidated = new Map<string, Marker>();
  /** @internal */
  _probeInflight = new Map<string, Probe>();
  /** @internal */
  _openingPending = new Map<string, true>();
  /** @internal */
  _openingSeq: number | null = null;
  /** @internal */
  _establishing = false;
  /** @internal */
  _rejectedWait: number | null = null;
  /** @internal */
  _probeReplay = false;
  /** @internal */
  _resumeReconnecting = false;
  /** @internal */
  _issueSeq = 0;
  /** @internal */
  _inflightWaits = new Map<number, string[]>();
  /** @internal */
  _sessionSeq = 0;
  /** @internal */
  _sessionConfirmed = false;
  /** @internal */
  _closing = false;
  /** @internal */
  _closed = false;

  constructor({
    redis,
    errorHandler = null,
    reconnectAttempts = Manager.DEFAULT_RECONNECT_ATTEMPTS,
    ...rest
  }: {
    redis: Redis;
    errorHandler?: ((error: unknown) => unknown) | null;
    reconnectAttempts?: number | readonly number[];
  }) {
    rbGetKwargs(rest, []);
    this._redis = redis;
    this._errorHandler = errorHandler;
    if (typeof reconnectAttempts === "number" && Number.isInteger(reconnectAttempts)) {
      this._reconnectAttempts = Object.freeze(rbAryInitialize(reconnectAttempts, 0));
    } else if (Array.isArray(reconnectAttempts)) {
      if (
        !reconnectAttempts.every(
          (delay: unknown) => typeof delay === "number" && Number.isFinite(delay) && delay >= 0,
        )
      ) {
        throw new ArgumentError(
          "reconnect_attempts must contain only finite, non-negative sleep durations",
        );
      }

      this._reconnectAttempts = Object.freeze([...reconnectAttempts]);
    } else {
      throw new ArgumentError(
        "reconnect_attempts must be an Integer or an Array of sleep durations, " +
          `got ${rbModName(rbObjClass(reconnectAttempts)) as string}`,
      );
    }
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  subscribe(
    ...patterns: [...unknown[], { handler?: Handler | null } | Handler] | unknown[]
  ): Promise<void>;
  async subscribe(...patterns: string[]): Promise<void> {
    const block =
      typeof patterns.at(-1) === "function" ? (patterns.pop() as unknown as Handler) : null;
    const last = patterns.at(-1);
    const options: { handler?: Handler | null } =
      last != null && Object.getPrototypeOf(last) === Object.prototype
        ? (patterns.pop() as unknown as { handler?: Handler | null })
        : {};
    rbGetKwargs(options, ["handler"]);
    let { handler = null } = options;
    if (patterns.length === 0) throw new ArgumentError("no patterns given");

    handler ??= block;
    patterns = patterns.map((pattern) => String(pattern));
    const previous = new Map<string, { entry: Registration } | null>();
    const installed = new Map<string, Registration>();
    const staleConfirmations = new Map<string, number | undefined>();
    let issueSeq!: number;
    let errorEpoch!: number;
    await this._lock.synchronize(async () => {
      if (this._closed || this._closing) {
        throw new SubscriptionError("keyspace notifications manager is closed");
      }

      for (const pattern of patterns) {
        if (!previous.has(pattern)) {
          previous.set(
            pattern,
            this._handlers.has(pattern) ? { entry: this._handlers.get(pattern)! } : null,
          );
        }
        const registration = new Registration(handler);
        installed.set(pattern, registration);
        this._handlers.set(pattern, registration);
        staleConfirmations.set(pattern, this._confirmed.get(pattern));
      }
      issueSeq = this._issueSeq += 1;
      errorEpoch = this._listenerErrorEpoch;
      if (!this.isListenerThread()) this._inflightWaits.set(issueSeq, [...new Set(patterns)]);
      if (this.isListening()) {
        if (await this.writeToSession("psubscribe", patterns)) {
          await this.trackPendingAcks(patterns, issueSeq);
        } else {
          this._reconnectNow = true;
          this._cond.broadcast();
        }
      } else {
        this.startListener([...this._handlers.keys()]);
      }
    });

    if (this.isListenerThread()) {
      await this._lock.synchronize(() => {
        const seq = issueSeq;
        for (const pattern of patterns) {
          if (this._handlers.get(pattern) === installed.get(pattern)) {
            this._unvalidated.set(pattern, {
              entry: installed.get(pattern)!,
              batch: installed,
              seq,
            });
          }
        }
      });
      return;
    }

    try {
      await this.waitForConfirmation(patterns, installed, issueSeq, staleConfirmations, errorEpoch);
    } catch (error) {
      if (
        !(error instanceof Error) ||
        (error instanceof Exception && !(error instanceof StandardError))
      )
        throw error;
      await this.rollbackRegistration(previous, installed);
      throw error;
    } finally {
      await this._lock.synchronize(() => this._inflightWaits.delete(issueSeq));
    }
  }

  async unsubscribe(...patterns: string[]): Promise<null> {
    patterns = patterns.map((pattern) => String(pattern));
    let targets: string[] = [];
    const owned = new Map<string, Registration>();
    const done = await this._lock.synchronize(async () => {
      targets =
        patterns.length === 0
          ? [...this._handlers.keys()]
          : patterns.filter((pattern) => this._handlers.has(pattern));
      if (targets.length === 0) return true;

      for (const pattern of targets) {
        owned.set(pattern, this._handlers.get(pattern)!);
        this._removing.set(pattern, owned.get(pattern)!);
      }

      if (this.isListening()) {
        await this.writeToSession("punsubscribe", targets);
      }
      return false;
    });
    if (done) return null;

    try {
      if (this.isListenerThread()) {
        await this._lock.synchronize(() => {
          for (const pattern of targets) {
            owned.get(pattern)!.failed = true;
            if (this._handlers.get(pattern) !== owned.get(pattern)) continue;

            this._handlers.delete(pattern);
            if (this._unvalidated.get(pattern)?.entry === owned.get(pattern))
              this._unvalidated.delete(pattern);
          }
        });
        return null;
      }

      await this.waitForRemoval(targets, owned);
      await this._lock.synchronize(async () => {
        for (const pattern of targets) {
          owned.get(pattern)!.failed = true;
          if (this._handlers.get(pattern) !== owned.get(pattern)) continue;

          this._handlers.delete(pattern);
          if (this._unvalidated.get(pattern)?.entry === owned.get(pattern))
            this._unvalidated.delete(pattern);
        }
        const sweep = targets.filter(
          (pattern) => this._confirmed.has(pattern) && !this._handlers.has(pattern),
        );
        await this.punsubscribeQuietly(sweep);
        this.restartDeadListener();
      });
    } finally {
      await this._lock.synchronize(() => {
        for (const pattern of targets) {
          if (this._removing.get(pattern) === owned.get(pattern)) this._removing.delete(pattern);
        }
      });
    }
    return null;
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  subscribeKeyspace(
    key: Key | { db?: Db } | Handler = "*",
    options: { db?: Db } | Handler = {},
    handler: Handler | null = null,
  ): Promise<void> {
    if (typeof options === "function") {
      handler = options;
      options = {};
    }
    if (typeof key === "function") {
      handler = key;
      key = "*";
    } else if (key != null && Object.getPrototypeOf(key) === Object.prototype) {
      options = key as { db?: Db };
      key = "*";
    }
    const { db = 0, ...rest } = options;
    rbGetKwargs(rest, []);
    return this.subscribe(Channels.keyspace(key as Key, { db }), { handler });
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  subscribeKeyevent(
    event: Key | { db?: Db } | Handler = "*",
    options: { db?: Db } | Handler = {},
    handler: Handler | null = null,
  ): Promise<void> {
    if (typeof options === "function") {
      handler = options;
      options = {};
    }
    if (typeof event === "function") {
      handler = event;
      event = "*";
    } else if (event != null && Object.getPrototypeOf(event) === Object.prototype) {
      options = event as { db?: Db };
      event = "*";
    }
    const { db = 0, ...rest } = options;
    rbGetKwargs(rest, []);
    return this.subscribe(Channels.keyevent(event as Key, { db }), { handler });
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  subscribeSubkeyspace(
    key: Key | { db?: Db } | Handler = "*",
    options: { db?: Db } | Handler = {},
    handler: Handler | null = null,
  ): Promise<void> {
    if (typeof options === "function") {
      handler = options;
      options = {};
    }
    if (typeof key === "function") {
      handler = key;
      key = "*";
    } else if (key != null && Object.getPrototypeOf(key) === Object.prototype) {
      options = key as { db?: Db };
      key = "*";
    }
    const { db = 0, ...rest } = options;
    rbGetKwargs(rest, []);
    return this.subscribe(Channels.subkeyspace(key as Key, { db }), { handler });
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  subscribeSubkeyevent(
    event: Key | { db?: Db } | Handler = "*",
    options: { db?: Db } | Handler = {},
    handler: Handler | null = null,
  ): Promise<void> {
    if (typeof options === "function") {
      handler = options;
      options = {};
    }
    if (typeof event === "function") {
      handler = event;
      event = "*";
    } else if (event != null && Object.getPrototypeOf(event) === Object.prototype) {
      options = event as { db?: Db };
      event = "*";
    }
    const { db = 0, ...rest } = options;
    rbGetKwargs(rest, []);
    return this.subscribe(Channels.subkeyevent(event as Key, { db }), { handler });
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  subscribeSubkeyspaceitem(
    key: Key,
    subkey: Key | { db?: Db } | Handler = "*",
    options: { db?: Db } | Handler = {},
    handler: Handler | null = null,
  ): Promise<void> {
    if (typeof options === "function") {
      handler = options;
      options = {};
    }
    if (typeof subkey === "function") {
      handler = subkey;
      subkey = "*";
    } else if (subkey != null && Object.getPrototypeOf(subkey) === Object.prototype) {
      options = subkey as { db?: Db };
      subkey = "*";
    }
    const { db = 0, ...rest } = options;
    rbGetKwargs(rest, []);
    return this.subscribe(
      Channels.subkeyspaceitem(Channels.globEscape(key), subkey as Key, { db }),
      {
        handler,
      },
    );
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm rbGetKwargs — PERMANENT
   */
  subscribeSubkeyspaceevent(
    event: Key | { db?: Db } | Handler = "*",
    key: Key | { db?: Db } | Handler = "*",
    options: { db?: Db } | Handler = {},
    handler: Handler | null = null,
  ): Promise<void> {
    if (typeof options === "function") {
      handler = options;
      options = {};
    }
    if (typeof key === "function") {
      handler = key;
      key = "*";
    } else if (key != null && Object.getPrototypeOf(key) === Object.prototype) {
      options = key as { db?: Db };
      key = "*";
    }
    if (typeof event === "function") {
      handler = event;
      event = "*";
    } else if (event != null && Object.getPrototypeOf(event) === Object.prototype) {
      options = event as { db?: Db };
      event = "*";
    }
    const { db = 0, ...rest } = options;
    rbGetKwargs(rest, []);
    return this.subscribe(Channels.subkeyspaceevent(event as Key, key as Key, { db }), { handler });
  }

  async onNotification(block: Handler | null): Promise<null> {
    await this._lock.synchronize(() => (this._defaultHandler = block));
    return null;
  }

  async onError(block: ((error: unknown) => unknown) | null): Promise<null> {
    await this._lock.synchronize(() => (this._errorHandler = block));
    return null;
  }

  async onReconnect(block: (() => unknown) | null): Promise<null> {
    await this._lock.synchronize(() => (this._reconnectHandler = block));
    return null;
  }

  async patterns(): Promise<string[]> {
    return await this._lock.synchronize(() => [...this._confirmed.keys()]);
  }

  async registeredPatterns(): Promise<string[]> {
    return await this._lock.synchronize(() => [...this._handlers.keys()]);
  }

  async isSubscribed(): Promise<boolean> {
    return await this._lock.synchronize(() => this.isListening() && this._confirmed.size !== 0);
  }

  async isClosed(): Promise<boolean> {
    return await this._lock.synchronize(() => this._closed);
  }

  /** @inventedArm rbGetKwargs — PERMANENT */
  async close({
    timeout = Manager.DEFAULT_CLOSE_TIMEOUT,
    ...rest
  }: { timeout?: number } = {}): Promise<null> {
    rbGetKwargs(rest, []);
    const thread = await this._lock.synchronize(() => {
      if (this._closed) return undefined;

      this._closing = true;
      this._cond.broadcast();
      return this._thread;
    });
    if (thread === undefined) return null;

    try {
      if (thread?.isAlive() && this._redis.isSubscribed()) await this._redis.punsubscribe();
    } catch (error) {
      if (
        !(error instanceof Error) ||
        (error instanceof Exception && !(error instanceof StandardError))
      )
        throw error;
    }

    try {
      if (thread && thread !== Thread.current() && !(await thread.join(timeout))) {
        await this.forceCloseRedis();
        await thread.join(timeout);
      }
    } finally {
      await this.forceCloseRedis();
      await this._lock.synchronize(() => (this._closed = true));
    }
    return null;
  }

  /** @internal */
  isListening(): boolean {
    return this._thread?.isAlive() ?? false;
  }

  /** @internal */
  isListenerThread(): boolean {
    return Thread.current() === this._thread;
  }

  /** @internal */
  async interruptibleBackoff(delay: number): Promise<boolean> {
    const deadline = Process.clockGettime(Process.CLOCK_MONOTONIC) + delay;
    return await this._lock.synchronize(async () => {
      while (!this._closing) {
        if (this._reconnectNow) {
          this._reconnectNow = false;
          return true;
        }

        const remaining = deadline - Process.clockGettime(Process.CLOCK_MONOTONIC);
        if (remaining <= 0) return true;

        await this._cond.wait(remaining);
      }
      return false;
    });
  }

  /** @internal */
  restartDeadListener(): void {
    if (this.isListening() || this._handlers.size === 0 || this._closing || this._closed) return;

    this._resumeReconnecting = true;
    this.startListener([...this._handlers.keys()]);
  }

  /** @internal */
  startListener(patterns: string[]): void {
    this._listenerError = null;
    const reconnecting = this._resumeReconnecting;
    this._resumeReconnecting = false;
    this._thread = new Thread(() => this.runListener(patterns, { reconnecting }));
    this._thread.name = "redis-keyspace-notifications";
  }

  /** @internal */
  async runListener(
    patterns: string[],
    { reconnecting = false }: { reconnecting?: boolean } = {},
  ): Promise<void> {
    let attempts = 0;

    try {
      for (;;) {
        this._sessionConfirmed = false;
        try {
          await this.listen(patterns, reconnecting);
          patterns = await this._lock.synchronize(() => [
            ...new Map(
              [...this._handlers].filter(
                ([pattern, entry]) => entry !== this._removing.get(pattern),
              ),
            ).keys(),
          ]);
          if (patterns.length === 0 || this._closing) break;

          reconnecting = false;
          attempts = 0;
          continue;
        } catch (rescued) {
          if (
            !(rescued instanceof Error) ||
            (rescued instanceof Exception && !(rescued instanceof StandardError))
          )
            throw rescued;
          if (this._closing) break;

          let error: unknown = rescued;
          error = this.translateError(error);
          await this._lock.synchronize(() => {
            if (error instanceof CommandError) {
              this._rejectedWait = null;
              const oldestMarker = [...this._unvalidated.values()].reduce<Marker | null>(
                (min, record) => (min == null || record.seq < min.seq ? record : min),
                null,
              );
              const liveWaitTokens = [...this._pendingAcks].flatMap(([pattern, tokens]) =>
                this._openingPending.has(pattern) ? tokens.slice(1) : tokens,
              );
              const waits = liveWaitTokens.filter(
                (token): token is number => token != null && this._inflightWaits.has(token),
              );
              const oldestWait = waits.length === 0 ? null : Math.min(...waits);
              const oldestProbe = [...this._probeInflight].reduce<[string, Probe] | null>(
                (min, pair) => (min == null || pair[1].seq < min[1].seq ? pair : min),
                null,
              );
              const candidates: [string, number][] = [];
              if (oldestMarker) candidates.push(["marker", oldestMarker.seq]);
              if (oldestWait != null) candidates.push(["wait", oldestWait]);
              if (oldestProbe) candidates.push(["probe", oldestProbe[1].seq]);
              if (this._openingPending.size !== 0) candidates.push(["opening", this._openingSeq!]);
              const oldest = candidates.reduce<[string, number] | null>(
                (min, pair) => (min == null || pair[1] < min[1] ? pair : min),
                null,
              );
              switch (oldest?.[0]) {
                case "marker": {
                  const oldestBatch = oldestMarker!.batch;
                  for (const [pattern, record] of this._unvalidated) {
                    if (record.batch !== oldestBatch) continue;

                    record.entry.failed = true;
                    if (this._handlers.get(pattern) === record.entry)
                      this._handlers.delete(pattern);
                  }
                  for (const [pattern, record] of this._unvalidated) {
                    if (record.batch === oldestBatch) this._unvalidated.delete(pattern);
                  }
                  break;
                }
                case "probe": {
                  const [pattern, record] = oldestProbe!;
                  record.entry.failed = true;
                  if (this._handlers.get(pattern) === record.entry) this._handlers.delete(pattern);
                  this._rejectedWait =
                    [...this._inflightWaits].find(([, awaiting]) =>
                      awaiting.includes(pattern),
                    )?.[0] ?? null;
                  this._probeReplay = true;
                  break;
                }
                case "opening":
                  this._probeReplay = true;
                  break;
                case "wait":
                  this._rejectedWait = oldestWait;
                  break;
                default:
                  this._probeReplay = true;
              }
            }
            this._listenerError = error;
            this._listenerErrorEpoch += 1;
            this._confirmed.clear();
            this._pendingAcks.clear();
            this._probeInflight.clear();
            this._openingPending.clear();
            this._unvalidated.clear();
            this._establishing = false;
            this._cond.broadcast();
          });
          await this.reportError(error);
        } finally {
          await this._lock.synchronize(() => {
            this._confirmed.clear();
            this._pendingAcks.clear();
            this._probeInflight.clear();
            this._openingPending.clear();
            this._unvalidated.clear();
            this._establishing = false;
            this._cond.broadcast();
          });
        }

        if (this._sessionConfirmed) attempts = 0;
        const delay = this._reconnectAttempts[attempts];
        attempts += 1;
        if (delay === undefined) {
          await this._lock.synchronize(() => {
            if (this._handlers.size !== 0) this._resumeReconnecting = true;
          });
          break;
        }
        if (!(await this.interruptibleBackoff(delay))) break;

        patterns = await this._lock.synchronize(() => [...this._handlers.keys()]);
        if (patterns.length === 0 || this._closing) break;

        reconnecting = true;
      }
    } finally {
      await this._lock.synchronize(() => {
        this._confirmed.clear();
        this._pendingAcks.clear();
        this._probeInflight.clear();
        this._openingPending.clear();
        this._unvalidated.clear();
        this._establishing = false;
        this._cond.broadcast();
      });
    }
  }

  /** @internal */
  async listen(patterns: string[], reconnected: boolean): Promise<void> {
    let announcePending: string[] | null = reconnected ? [...patterns] : null;
    const probing = await this._lock.synchronize(() => {
      const probe = this._probeReplay;
      this._probeReplay = false;
      return probe;
    });
    const opening = probing ? patterns.slice(0, 1) : patterns;
    let probeQueue: string[] | null = probing ? patterns.slice(1) : null;
    await this._lock.synchronize(async () => {
      this._sessionSeq += 1;
      this._establishing = true;
      await (probing ? this.markProbes(opening) : this.trackOpeningAcks(opening));
    });
    await this._redis.psubscribe(
      ...opening,
      block((on: import("../subscribe.js").Subscription) => {
        on.psubscribe(async (...args: unknown[]) => {
          const pattern = String(args[0]);
          const key = pattern;
          let registered = false;
          let pending = false;
          let announce = false;
          await this._lock.synchronize(() => {
            this._sessionConfirmed = true;
            this._establishing = false;
            this._listenerError = null;
            const tokens = this._pendingAcks.get(key);
            const token = tokens ? (tokens.shift() ?? null) : null;
            if (tokens && tokens.length === 0) this._pendingAcks.delete(key);
            this._openingPending.delete(key);
            const awaiting = token != null ? this._inflightWaits.get(token) : undefined;
            if (token != null && awaiting) {
              const index = awaiting.indexOf(key);
              if (index !== -1) awaiting.splice(index, 1);
              if (awaiting.length === 0) this._inflightWaits.delete(token);
            }
            const marker = this._unvalidated.get(key);
            if (marker && token != null && marker.seq === token) this._unvalidated.delete(key);
            const probe = this._probeInflight.get(key);
            if (probe && token != null && probe.seq === token) this._probeInflight.delete(key);
            pending = tokens ? tokens.length !== 0 : false;
            if (pending) return;

            this._unvalidated.delete(key);
            if (this._handlers.has(key)) {
              this._confirmed.set(key, (this._confirmSeq += 1));
              this._cond.broadcast();
              registered = true;
            }
            if (announcePending) {
              announcePending = announcePending.filter(
                (p) => !(this._confirmed.has(p) || !this._handlers.has(p)),
              );
              if (announcePending.length === 0) {
                announcePending = null;
                announce = true;
              }
            }
          });
          if (probeQueue) {
            const deferred = probeQueue;
            probeQueue = null;
            await this.issueProbes(deferred);
          }
          if (!(registered || pending)) await this.revertSubscription(pattern);
          if (announce) await this.fireReconnect();
        });
        on.punsubscribe(async (...args: unknown[]) => {
          const pattern = String(args[0]);
          const key = pattern;
          await this._lock.synchronize(async () => {
            this._confirmed.delete(key);
            this._cond.broadcast();
            const entry = this._handlers.get(key);
            const stillWanted =
              !this._closing && entry != null && entry !== this._removing.get(key);
            if (stillWanted) await this.psubscribeQuietly([pattern]);
          });
        });
        on.pmessage(async (...[pattern, channel, payload]: unknown[]) => {
          await this.dispatch(String(pattern), String(channel), String(payload));
        });
      }),
    );
  }

  /** @internal */
  async dispatch(pattern: string, channel: string, payload: string): Promise<void> {
    try {
      const notification = Parser.parse(channel, payload, { pattern });
      if (notification == null) {
        const error = new ParseError(
          `received a non-notification message on ${rbInspect(channel)}`,
          {
            channel,
            payload,
          },
        );
        await this.reportError(error);
        return;
      }

      const key = String(pattern);
      const handler = await this._lock.synchronize(() => {
        const entry = this._handlers.get(key);
        return entry ? (entry.handler ?? this._defaultHandler) : null;
      });
      await handler?.call(null, notification);
    } catch (error) {
      if (
        !(error instanceof Error) ||
        (error instanceof Exception && !(error instanceof StandardError))
      )
        throw error;
      await this.reportError(error);
    }
  }

  /** @internal */
  async waitForConfirmation(
    patterns: string[],
    installed: Map<string, Registration>,
    issueSeq: number,
    staleConfirmations: Map<string, number | undefined>,
    entryEpoch: number,
  ): Promise<null> {
    const deadline = Process.clockGettime(Process.CLOCK_MONOTONIC) + Manager.SUBSCRIBE_ACK_TIMEOUT;
    let restarted = false;
    let reissuedSession: number | null = null;
    await this._lock.synchronize(async () => {
      for (;;) {
        const rejection = this._listenerError;
        if (rejection instanceof CommandError && this._listenerErrorEpoch > entryEpoch) {
          if (this._rejectedWait === issueSeq) throw rejection;

          entryEpoch = this._listenerErrorEpoch;
        }

        if (
          patterns.every((pattern) =>
            this.isConfirmedOrReplaced(pattern, installed, staleConfirmations),
          )
        )
          break;

        if (!this.isListening()) {
          if (this._listenerError != null && this._listenerErrorEpoch > entryEpoch)
            throw this._listenerError;
          if (this._closing || this._closed || restarted || this._handlers.size === 0) {
            throw new SubscriptionError("keyspace notifications listener died before confirming");
          }

          this.startListener([...this._handlers.keys()]);
          restarted = true;
        }

        const remaining = deadline - Process.clockGettime(Process.CLOCK_MONOTONIC);
        if (remaining <= 0)
          throw new SubscriptionError("timed out waiting for subscription confirmation");

        await this._cond.wait(Math.min(remaining, 0.05));
        if (
          this._sessionSeq !== reissuedSession &&
          (await this.reissueUnconfirmed(patterns, installed, issueSeq, staleConfirmations))
        ) {
          reissuedSession = this._sessionSeq;
        }
      }
    });
    return null;
  }

  /** @internal */
  reissueUnconfirmed(
    patterns: string[],
    installed: Map<string, Registration>,
    issueSeq: number,
    staleConfirmations: Map<string, number | undefined>,
  ): Promise<boolean> {
    const unconfirmed = patterns.filter(
      (pattern) =>
        this._handlers.get(pattern) === installed.get(pattern) &&
        !this.isFreshConfirmation(pattern, staleConfirmations),
    );
    return this.psubscribeQuietly(unconfirmed, issueSeq);
  }

  /** @internal */
  isConfirmedOrReplaced(
    pattern: string,
    installed: Map<string, Registration>,
    staleConfirmations: Map<string, number | undefined>,
  ): boolean {
    return (
      this.isFreshConfirmation(pattern, staleConfirmations) ||
      this._handlers.get(pattern) !== installed.get(pattern)
    );
  }

  /** @internal */
  isFreshConfirmation(
    pattern: string,
    staleConfirmations: Map<string, number | undefined>,
  ): boolean {
    const confirmation = this._confirmed.get(pattern);
    return confirmation != null && confirmation !== staleConfirmations.get(pattern);
  }

  /** @internal */
  async waitForRemoval(patterns: string[], owned: Map<string, Registration>): Promise<null> {
    const deadline = Process.clockGettime(Process.CLOCK_MONOTONIC) + Manager.SUBSCRIBE_ACK_TIMEOUT;
    let reissuedSession: number | null = null;
    await this._lock.synchronize(async () => {
      while (
        patterns.some(
          (pattern) =>
            this._confirmed.has(pattern) && this._handlers.get(pattern) === owned.get(pattern),
        )
      ) {
        const remaining = deadline - Process.clockGettime(Process.CLOCK_MONOTONIC);
        if (remaining <= 0) {
          for (const pattern of patterns) {
            if (this._removing.get(pattern) === owned.get(pattern)) this._removing.delete(pattern);
          }
          this.restartDeadListener();
          throw new SubscriptionError("timed out waiting for unsubscription confirmation");
        }

        await this._cond.wait(Math.min(remaining, 0.05));
        const pending = patterns.filter(
          (pattern) =>
            this._confirmed.has(pattern) && this._handlers.get(pattern) === owned.get(pattern),
        );
        if (this._sessionSeq !== reissuedSession && (await this.punsubscribeQuietly(pending))) {
          reissuedSession = this._sessionSeq;
        }
      }
    });
    return null;
  }

  /** @internal */
  async punsubscribeQuietly(patterns: string[]): Promise<boolean> {
    if (patterns.length === 0 || !this._redis.isSubscribed()) return false;

    return await this.writeToSession("punsubscribe", patterns);
  }

  /** @internal */
  async psubscribeQuietly(patterns: string[], batchSeq: number | null = null): Promise<boolean> {
    if (patterns.length === 0 || !this._redis.isSubscribed()) return false;

    const written = await this.writeToSession("psubscribe", patterns);
    if (written) await this.trackPendingAcks(patterns, batchSeq);
    return written;
  }

  /** @internal */
  async trackPendingAcks(patterns: string[], batchSeq: number | null = null): Promise<void> {
    await this._lock.synchronize(() => {
      for (const pattern of patterns) {
        const key = String(pattern);
        if (!this._pendingAcks.has(key)) this._pendingAcks.set(key, []);
        this._pendingAcks.get(key)!.push(batchSeq);
      }
    });
  }

  /** @internal */
  async trackOpeningAcks(patterns: string[]): Promise<void> {
    await this._lock.synchronize(async () => {
      this._openingSeq = this._issueSeq += 1;
      for (const pattern of patterns) {
        this._openingPending.set(pattern, true);
        const tokens = [
          ...new Map(
            [...this._inflightWaits].filter(([, awaiting]) => awaiting.includes(pattern)),
          ).keys(),
        ];
        const token = tokens.length === 0 ? null : Math.min(...tokens);
        await this.trackPendingAcks([pattern], token);
      }
    });
  }

  /** @internal */
  async markProbes(patterns: string[]): Promise<void> {
    await this._lock.synchronize(async () => {
      for (const pattern of patterns) {
        const entry = this._handlers.get(pattern);
        if (!entry) continue;

        const seq = (this._issueSeq += 1);
        this._probeInflight.set(pattern, { entry, seq });
        await this.trackPendingAcks([pattern], seq);
      }
    });
  }

  /** @internal */
  async issueProbes(patterns: string[]): Promise<void> {
    for (const pattern of patterns) {
      const alive = await this._lock.synchronize(async () => {
        const entry = this._handlers.get(pattern);
        if (!entry) return true;

        const seq = (this._issueSeq += 1);
        if (await this.writeToSession("psubscribe", [pattern])) {
          this._probeInflight.set(pattern, { entry, seq });
          await this.trackPendingAcks([pattern], seq);
          return true;
        } else {
          return false;
        }
      });
      if (!alive) break;
    }
  }

  /** @internal */
  async writeToSession(verb: "psubscribe" | "punsubscribe", patterns: string[]): Promise<boolean> {
    if (this._establishing) return false;

    try {
      await this._redis[verb](...patterns);
      return true;
    } catch (error) {
      if (
        error instanceof SubscriptionError ||
        error instanceof BaseConnectionError ||
        error instanceof RedisClient.ConnectionError
      ) {
        return false;
      }
      if (error instanceof NoMethodError) {
        let receiverNil: boolean;
        try {
          receiverNil = error.receiver() == null;
        } catch (inner) {
          if (!(inner instanceof ArgumentError)) throw inner;
          receiverNil = false;
        }
        if (!(error.constantName === "write" && receiverNil)) throw error;

        return false;
      }
      throw error;
    }
  }

  /** @internal */
  async rollbackRegistration(
    previous: Map<string, { entry: Registration } | null>,
    installed: Map<string, Registration>,
  ): Promise<void> {
    const revert: string[] = [];
    await this._lock.synchronize(() => {
      for (const [pattern, entry] of previous) {
        installed.get(pattern)!.failed = true;
        if (this._handlers.get(pattern) !== installed.get(pattern)) continue;

        if (entry && !entry.entry.failed) {
          this._handlers.set(pattern, entry.entry);
        } else {
          this._handlers.delete(pattern);
          if (this._confirmed.has(pattern)) revert.push(pattern);
        }
      }
    });
    if (revert.length === 0) return;

    await this.writeToSession("punsubscribe", revert);
  }

  /** @internal */
  revertSubscription(pattern: string): Promise<boolean> {
    return this.writeToSession("punsubscribe", [pattern]);
  }

  /** @internal */
  async fireReconnect(): Promise<void> {
    try {
      const handler = await this._lock.synchronize(() => this._reconnectHandler);
      await handler?.();
    } catch (error) {
      if (
        !(error instanceof Error) ||
        (error instanceof Exception && !(error instanceof StandardError))
      )
        throw error;
      await this.reportError(error);
    }
  }

  /** @internal */
  async reportError(error: unknown): Promise<void> {
    try {
      const handler = await this._lock.synchronize(() => this._errorHandler);
      if (handler) {
        await handler(error);
      } else {
        warn(
          `Redis keyspace notifications error: ${rbModName(rbObjClass(error)) as string}: ${(error as Error).message}`,
        );
      }
    } catch (error) {
      if (
        !(error instanceof Error) ||
        (error instanceof Exception && !(error instanceof StandardError))
      )
        throw error;
    }
  }

  /** @internal */
  async forceCloseRedis(): Promise<void> {
    try {
      await this._redis.close();
    } catch (error) {
      if (
        !(error instanceof Error) ||
        (error instanceof Exception && !(error instanceof StandardError))
      )
        throw error;
    }
  }

  /** @internal */
  translateError(error: unknown): unknown {
    if (!(error instanceof RedisClient.Error)) return error;

    try {
      Client.translateErrorBang(error);
    } catch (translated) {
      if (
        !(translated instanceof Error) ||
        (translated instanceof Exception && !(translated instanceof StandardError))
      )
        throw translated;
      return translated;
    }
  }
}

export interface Manager {
  stop: Manager["close"];
}
Manager.prototype.stop = Manager.prototype.close;

KeyspaceNotifications.Manager = Manager;
