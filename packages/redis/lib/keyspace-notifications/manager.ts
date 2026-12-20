import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { block } from "@blazetrails/ruby-compat/hash";
import { Monitor, newCond, type MonitorConditionVariable } from "@blazetrails/ruby-compat/monitor";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Client, RedisClientConnectionError, RedisClientError } from "../client.js";
import { BaseConnectionError, CommandError, SubscriptionError } from "../errors.js";
import { ParseError } from "../keyspace-notifications.js";
import type { Redis } from "../redis.js";
import * as Channels from "./channels.js";
import type { Notification } from "./notification.js";
import * as Parser from "./parser.js";

type Handler = (notification: Notification) => unknown;
type Db = number | bigint | string;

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
  redis: Redis;
  /** @internal */
  errorHandler: ((error: unknown) => unknown) | null;
  /** @internal */
  reconnectAttempts: readonly number[];
  /** @internal */
  handlers = new Map<string, Registration>();
  /** @internal */
  confirmed = new Map<string, number>();
  /** @internal */
  confirmSeq = 0;
  /** @internal */
  pendingAcks = new Map<string, (number | null)[]>();
  /** @internal */
  defaultHandler: Handler | null = null;
  /** @internal */
  reconnectHandler: (() => unknown) | null = null;
  /** @internal */
  lock = new Monitor();
  /** @internal */
  cond: MonitorConditionVariable = newCond.call(this.lock);
  /** @internal */
  thread: Thread | null = null;
  /** @internal */
  listenerError: unknown = null;
  /** @internal */
  listenerErrorEpoch = 0;
  /** @internal */
  reconnectNow = false;
  /** @internal */
  removing = new Map<string, Registration>();
  /** @internal */
  unvalidated = new Map<string, Marker>();
  /** @internal */
  probeInflight = new Map<string, Probe>();
  /** @internal */
  openingPending = new Map<string, true>();
  /** @internal */
  openingSeq: number | null = null;
  /** @internal */
  establishing = false;
  /** @internal */
  rejectedWait: number | null = null;
  /** @internal */
  probeReplay = false;
  /** @internal */
  resumeReconnecting = false;
  /** @internal */
  issueSeq = 0;
  /** @internal */
  inflightWaits = new Map<number, string[]>();
  /** @internal */
  sessionSeq = 0;
  /** @internal */
  sessionConfirmed = false;
  /** @internal */
  closing = false;
  /** @internal */
  closed = false;

  constructor({
    redis,
    errorHandler = null,
    reconnectAttempts = Manager.DEFAULT_RECONNECT_ATTEMPTS,
  }: {
    redis: Redis;
    errorHandler?: ((error: unknown) => unknown) | null;
    reconnectAttempts?: number | readonly number[];
  }) {
    this.redis = redis;
    this.errorHandler = errorHandler;
    if (typeof reconnectAttempts === "number" && Number.isInteger(reconnectAttempts)) {
      this.reconnectAttempts = Object.freeze(new Array<number>(reconnectAttempts).fill(0));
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

      this.reconnectAttempts = Object.freeze([...reconnectAttempts]);
    } else {
      throw new ArgumentError(
        "reconnect_attempts must be an Integer or an Array of sleep durations, " +
          `got ${reconnectAttempts == null ? "NilClass" : typeof reconnectAttempts === "number" ? "Float" : (reconnectAttempts as object).constructor.name}`,
      );
    }
  }

  async subscribe(...patterns: unknown[]): Promise<void> {
    const block = typeof patterns.at(-1) === "function" ? (patterns.pop() as Handler) : null;
    const last = patterns.at(-1);
    let { handler = null } =
      last != null && typeof last === "object"
        ? (patterns.pop() as { handler?: Handler | null })
        : {};
    if (patterns.length === 0) throw new ArgumentError("no patterns given");

    handler ??= block;
    const keys = patterns.map((pattern) => String(pattern));
    const previous = new Map<string, { entry: Registration } | null>();
    const installed = new Map<string, Registration>();
    const staleConfirmations = new Map<string, number | undefined>();
    let issueSeq!: number;
    let errorEpoch!: number;
    await this.lock.synchronize(async () => {
      if (this.closed || this.closing) {
        throw new SubscriptionError("keyspace notifications manager is closed");
      }

      for (const pattern of keys) {
        if (!previous.has(pattern)) {
          previous.set(
            pattern,
            this.handlers.has(pattern) ? { entry: this.handlers.get(pattern)! } : null,
          );
        }
        const registration = new Registration(handler);
        installed.set(pattern, registration);
        this.handlers.set(pattern, registration);
        staleConfirmations.set(pattern, this.confirmed.get(pattern));
      }
      issueSeq = this.issueSeq += 1;
      errorEpoch = this.listenerErrorEpoch;
      if (!this.isListenerThread()) this.inflightWaits.set(issueSeq, [...new Set(keys)]);
      if (this.isListening()) {
        if (await this.writeToSession("psubscribe", keys)) {
          await this.trackPendingAcks(keys, issueSeq);
        } else {
          this.reconnectNow = true;
          this.cond.broadcast();
        }
      } else {
        this.startListener([...this.handlers.keys()]);
      }
    });

    if (this.isListenerThread()) {
      await this.lock.synchronize(() => {
        const seq = issueSeq;
        for (const pattern of keys) {
          if (this.handlers.get(pattern) === installed.get(pattern)) {
            this.unvalidated.set(pattern, {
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
      await this.waitForConfirmation(keys, installed, issueSeq, staleConfirmations, errorEpoch);
    } catch (error) {
      await this.rollbackRegistration(previous, installed);
      throw error;
    } finally {
      await this.lock.synchronize(() => this.inflightWaits.delete(issueSeq));
    }
  }

  async unsubscribe(...patterns: unknown[]): Promise<null> {
    const keys = patterns.map((pattern) => String(pattern));
    let targets: string[] = [];
    const owned = new Map<string, Registration>();
    const done = await this.lock.synchronize(async () => {
      targets =
        keys.length === 0
          ? [...this.handlers.keys()]
          : keys.filter((pattern) => this.handlers.has(pattern));
      if (targets.length === 0) return true;

      for (const pattern of targets) {
        owned.set(pattern, this.handlers.get(pattern)!);
        this.removing.set(pattern, owned.get(pattern)!);
      }

      if (this.isListening()) {
        await this.writeToSession("punsubscribe", targets);
      }
      return false;
    });
    if (done) return null;

    try {
      if (this.isListenerThread()) {
        await this.lock.synchronize(() => {
          for (const pattern of targets) {
            owned.get(pattern)!.failed = true;
            if (this.handlers.get(pattern) !== owned.get(pattern)) continue;

            this.handlers.delete(pattern);
            if (this.unvalidated.get(pattern)?.entry === owned.get(pattern))
              this.unvalidated.delete(pattern);
          }
        });
        return null;
      }

      await this.waitForRemoval(targets, owned);
      await this.lock.synchronize(async () => {
        for (const pattern of targets) {
          owned.get(pattern)!.failed = true;
          if (this.handlers.get(pattern) !== owned.get(pattern)) continue;

          this.handlers.delete(pattern);
          if (this.unvalidated.get(pattern)?.entry === owned.get(pattern))
            this.unvalidated.delete(pattern);
        }
        const sweep = targets.filter(
          (pattern) => this.confirmed.has(pattern) && !this.handlers.has(pattern),
        );
        await this.punsubscribeQuietly(sweep);
        this.restartDeadListener();
      });
    } finally {
      await this.lock.synchronize(() => {
        for (const pattern of targets) {
          if (this.removing.get(pattern) === owned.get(pattern)) this.removing.delete(pattern);
        }
      });
    }
    return null;
  }

  subscribeKeyspace(
    key = "*",
    { db = 0 }: { db?: Db } = {},
    handler: Handler | null = null,
  ): Promise<void> {
    return this.subscribe(Channels.keyspace(key, { db }), { handler });
  }

  subscribeKeyevent(
    event = "*",
    { db = 0 }: { db?: Db } = {},
    handler: Handler | null = null,
  ): Promise<void> {
    return this.subscribe(Channels.keyevent(event, { db }), { handler });
  }

  subscribeSubkeyspace(
    key = "*",
    { db = 0 }: { db?: Db } = {},
    handler: Handler | null = null,
  ): Promise<void> {
    return this.subscribe(Channels.subkeyspace(key, { db }), { handler });
  }

  subscribeSubkeyevent(
    event = "*",
    { db = 0 }: { db?: Db } = {},
    handler: Handler | null = null,
  ): Promise<void> {
    return this.subscribe(Channels.subkeyevent(event, { db }), { handler });
  }

  subscribeSubkeyspaceitem(
    key: string,
    subkey = "*",
    { db = 0 }: { db?: Db } = {},
    handler: Handler | null = null,
  ): Promise<void> {
    return this.subscribe(Channels.subkeyspaceitem(Channels.globEscape(key), subkey, { db }), {
      handler,
    });
  }

  subscribeSubkeyspaceevent(
    event = "*",
    key = "*",
    { db = 0 }: { db?: Db } = {},
    handler: Handler | null = null,
  ): Promise<void> {
    return this.subscribe(Channels.subkeyspaceevent(event, key, { db }), { handler });
  }

  async onNotification(block: Handler | null): Promise<null> {
    await this.lock.synchronize(() => (this.defaultHandler = block));
    return null;
  }

  async onError(block: ((error: unknown) => unknown) | null): Promise<null> {
    await this.lock.synchronize(() => (this.errorHandler = block));
    return null;
  }

  async onReconnect(block: (() => unknown) | null): Promise<null> {
    await this.lock.synchronize(() => (this.reconnectHandler = block));
    return null;
  }

  async patterns(): Promise<string[]> {
    return await this.lock.synchronize(() => [...this.confirmed.keys()]);
  }

  async registeredPatterns(): Promise<string[]> {
    return await this.lock.synchronize(() => [...this.handlers.keys()]);
  }

  async isSubscribed(): Promise<boolean> {
    return await this.lock.synchronize(() => this.isListening() && this.confirmed.size !== 0);
  }

  async isClosed(): Promise<boolean> {
    return await this.lock.synchronize(() => this.closed);
  }

  async close({
    timeout = Manager.DEFAULT_CLOSE_TIMEOUT,
  }: { timeout?: number } = {}): Promise<null> {
    const thread = await this.lock.synchronize(() => {
      if (this.closed) return undefined;

      this.closing = true;
      this.cond.broadcast();
      return this.thread;
    });
    if (thread === undefined) return null;

    try {
      if (thread?.isAlive() && this.redis.isSubscribed()) await this.redis.punsubscribe();
    } catch {
      // boundary: the listener may be mid-teardown; the force-close below covers it
    }

    try {
      if (thread && thread !== Thread.current() && !(await thread.join(timeout))) {
        this.forceCloseRedis();
        await thread.join(timeout);
      }
    } finally {
      this.forceCloseRedis();
      await this.lock.synchronize(() => (this.closed = true));
    }
    return null;
  }

  /** @internal */
  isListening(): boolean {
    return this.thread?.isAlive() ?? false;
  }

  /** @internal */
  isListenerThread(): boolean {
    return Thread.current() === this.thread;
  }

  /** @internal */
  async interruptibleBackoff(delay: number): Promise<boolean> {
    const deadline = Process.clockGettime(Process.CLOCK_MONOTONIC) + delay;
    return await this.lock.synchronize(async () => {
      while (!this.closing) {
        if (this.reconnectNow) {
          this.reconnectNow = false;
          return true;
        }

        const remaining = deadline - Process.clockGettime(Process.CLOCK_MONOTONIC);
        if (remaining <= 0) return true;

        await this.cond.wait(remaining);
      }
      return false;
    });
  }

  /** @internal */
  restartDeadListener(): void {
    if (this.isListening() || this.handlers.size === 0 || this.closing || this.closed) return;

    this.resumeReconnecting = true;
    this.startListener([...this.handlers.keys()]);
  }

  /** @internal */
  startListener(patterns: string[]): void {
    this.listenerError = null;
    const reconnecting = this.resumeReconnecting;
    this.resumeReconnecting = false;
    this.thread = new Thread(() => this.runListener(patterns, { reconnecting }));
    this.thread.name = "redis-keyspace-notifications";
  }

  /** @internal */
  async runListener(
    patterns: string[],
    { reconnecting = false }: { reconnecting?: boolean } = {},
  ): Promise<void> {
    let attempts = 0;

    try {
      for (;;) {
        this.sessionConfirmed = false;
        try {
          await this.listen(patterns, reconnecting);
          patterns = await this.lock.synchronize(() =>
            [...this.handlers]
              .filter(([pattern, entry]) => entry !== this.removing.get(pattern))
              .map(([pattern]) => pattern),
          );
          if (patterns.length === 0 || this.closing) break;

          reconnecting = false;
          attempts = 0;
          continue;
        } catch (rescued) {
          if (this.closing) break;

          const error = this.translateError(rescued);
          await this.lock.synchronize(() => {
            if (error instanceof CommandError) {
              this.rejectedWait = null;
              const oldestMarker = [...this.unvalidated.values()].reduce<Marker | null>(
                (min, record) => (min == null || record.seq < min.seq ? record : min),
                null,
              );
              const liveWaitTokens = [...this.pendingAcks].flatMap(([pattern, tokens]) =>
                this.openingPending.has(pattern) ? tokens.slice(1) : tokens,
              );
              const waits = liveWaitTokens.filter(
                (token): token is number => token != null && this.inflightWaits.has(token),
              );
              const oldestWait = waits.length === 0 ? null : Math.min(...waits);
              const oldestProbe = [...this.probeInflight].reduce<[string, Probe] | null>(
                (min, pair) => (min == null || pair[1].seq < min[1].seq ? pair : min),
                null,
              );
              const candidates: [string, number][] = [];
              if (oldestMarker) candidates.push(["marker", oldestMarker.seq]);
              if (oldestWait != null) candidates.push(["wait", oldestWait]);
              if (oldestProbe) candidates.push(["probe", oldestProbe[1].seq]);
              if (this.openingPending.size !== 0) candidates.push(["opening", this.openingSeq!]);
              const oldest = candidates.reduce<[string, number] | null>(
                (min, pair) => (min == null || pair[1] < min[1] ? pair : min),
                null,
              );
              switch (oldest?.[0]) {
                case "marker": {
                  const oldestBatch = oldestMarker!.batch;
                  for (const [pattern, record] of this.unvalidated) {
                    if (record.batch !== oldestBatch) continue;

                    record.entry.failed = true;
                    if (this.handlers.get(pattern) === record.entry) this.handlers.delete(pattern);
                  }
                  for (const [pattern, record] of this.unvalidated) {
                    if (record.batch === oldestBatch) this.unvalidated.delete(pattern);
                  }
                  break;
                }
                case "probe": {
                  const [pattern, record] = oldestProbe!;
                  record.entry.failed = true;
                  if (this.handlers.get(pattern) === record.entry) this.handlers.delete(pattern);
                  this.rejectedWait =
                    [...this.inflightWaits].find(([, awaiting]) =>
                      awaiting.includes(pattern),
                    )?.[0] ?? null;
                  this.probeReplay = true;
                  break;
                }
                case "opening":
                  this.probeReplay = true;
                  break;
                case "wait":
                  this.rejectedWait = oldestWait;
                  break;
                default:
                  this.probeReplay = true;
              }
            }
            this.listenerError = error;
            this.listenerErrorEpoch += 1;
            this.confirmed.clear();
            this.pendingAcks.clear();
            this.probeInflight.clear();
            this.openingPending.clear();
            this.unvalidated.clear();
            this.establishing = false;
            this.cond.broadcast();
          });
          await this.reportError(error);
        } finally {
          await this.lock.synchronize(() => {
            this.confirmed.clear();
            this.pendingAcks.clear();
            this.probeInflight.clear();
            this.openingPending.clear();
            this.unvalidated.clear();
            this.establishing = false;
            this.cond.broadcast();
          });
        }

        if (this.sessionConfirmed) attempts = 0;
        const delay = this.reconnectAttempts[attempts];
        attempts += 1;
        if (delay === undefined) {
          await this.lock.synchronize(() => {
            if (this.handlers.size !== 0) this.resumeReconnecting = true;
          });
          break;
        }
        if (!(await this.interruptibleBackoff(delay))) break;

        patterns = await this.lock.synchronize(() => [...this.handlers.keys()]);
        if (patterns.length === 0 || this.closing) break;

        reconnecting = true;
      }
    } finally {
      await this.lock.synchronize(() => {
        this.confirmed.clear();
        this.pendingAcks.clear();
        this.probeInflight.clear();
        this.openingPending.clear();
        this.unvalidated.clear();
        this.establishing = false;
        this.cond.broadcast();
      });
    }
  }

  /** @internal */
  async listen(patterns: string[], reconnected: boolean): Promise<void> {
    let announcePending: string[] | null = reconnected ? [...patterns] : null;
    const probing = await this.lock.synchronize(() => {
      const probe = this.probeReplay;
      this.probeReplay = false;
      return probe;
    });
    const opening = probing ? patterns.slice(0, 1) : patterns;
    let probeQueue: string[] | null = probing ? patterns.slice(1) : null;
    await this.lock.synchronize(async () => {
      this.sessionSeq += 1;
      this.establishing = true;
      await (probing ? this.markProbes(opening) : this.trackOpeningAcks(opening));
    });
    await this.redis.psubscribe(
      ...opening,
      block((on: import("../subscribe.js").Subscription) => {
        on.psubscribe(async (...[pattern]: unknown[]) => {
          const key = String(pattern);
          let registered = false;
          let pending = false;
          let announce = false;
          await this.lock.synchronize(() => {
            this.sessionConfirmed = true;
            this.establishing = false;
            this.listenerError = null;
            const tokens = this.pendingAcks.get(key);
            const token = tokens ? (tokens.shift() ?? null) : null;
            if (tokens && tokens.length === 0) this.pendingAcks.delete(key);
            this.openingPending.delete(key);
            const awaiting = token != null ? this.inflightWaits.get(token) : undefined;
            if (token != null && awaiting) {
              const index = awaiting.indexOf(key);
              if (index !== -1) awaiting.splice(index, 1);
              if (awaiting.length === 0) this.inflightWaits.delete(token);
            }
            const marker = this.unvalidated.get(key);
            if (marker && token != null && marker.seq === token) this.unvalidated.delete(key);
            const probe = this.probeInflight.get(key);
            if (probe && token != null && probe.seq === token) this.probeInflight.delete(key);
            pending = tokens ? tokens.length !== 0 : false;
            if (pending) return;

            this.unvalidated.delete(key);
            if (this.handlers.has(key)) {
              this.confirmed.set(key, (this.confirmSeq += 1));
              this.cond.broadcast();
              registered = true;
            }
            if (announcePending) {
              announcePending = announcePending.filter(
                (p) => !(this.confirmed.has(p) || !this.handlers.has(p)),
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
          if (!(registered || pending)) await this.revertSubscription(key);
          if (announce) await this.fireReconnect();
        });
        on.punsubscribe(async (...[pattern]: unknown[]) => {
          const key = String(pattern);
          await this.lock.synchronize(async () => {
            this.confirmed.delete(key);
            this.cond.broadcast();
            const entry = this.handlers.get(key);
            const stillWanted = !this.closing && entry != null && entry !== this.removing.get(key);
            if (stillWanted) await this.psubscribeQuietly([key]);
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
      const handler = await this.lock.synchronize(() => {
        const entry = this.handlers.get(key);
        return entry ? (entry.handler ?? this.defaultHandler) : null;
      });
      await handler?.(notification);
    } catch (error) {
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
    await this.lock.synchronize(async () => {
      for (;;) {
        const rejection = this.listenerError;
        if (rejection instanceof CommandError && this.listenerErrorEpoch > entryEpoch) {
          if (this.rejectedWait === issueSeq) throw rejection;

          entryEpoch = this.listenerErrorEpoch;
        }

        if (
          patterns.every((pattern) =>
            this.isConfirmedOrReplaced(pattern, installed, staleConfirmations),
          )
        )
          break;

        if (!this.isListening()) {
          if (this.listenerError != null && this.listenerErrorEpoch > entryEpoch)
            throw this.listenerError;
          if (this.closing || this.closed || restarted || this.handlers.size === 0) {
            throw new SubscriptionError("keyspace notifications listener died before confirming");
          }

          this.startListener([...this.handlers.keys()]);
          restarted = true;
        }

        const remaining = deadline - Process.clockGettime(Process.CLOCK_MONOTONIC);
        if (remaining <= 0)
          throw new SubscriptionError("timed out waiting for subscription confirmation");

        await this.cond.wait(Math.min(remaining, 0.05));
        if (
          this.sessionSeq !== reissuedSession &&
          (await this.reissueUnconfirmed(patterns, installed, issueSeq, staleConfirmations))
        ) {
          reissuedSession = this.sessionSeq;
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
        this.handlers.get(pattern) === installed.get(pattern) &&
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
      this.handlers.get(pattern) !== installed.get(pattern)
    );
  }

  /** @internal */
  isFreshConfirmation(
    pattern: string,
    staleConfirmations: Map<string, number | undefined>,
  ): boolean {
    const confirmation = this.confirmed.get(pattern);
    return confirmation != null && confirmation !== staleConfirmations.get(pattern);
  }

  /** @internal */
  async waitForRemoval(patterns: string[], owned: Map<string, Registration>): Promise<null> {
    const deadline = Process.clockGettime(Process.CLOCK_MONOTONIC) + Manager.SUBSCRIBE_ACK_TIMEOUT;
    let reissuedSession: number | null = null;
    await this.lock.synchronize(async () => {
      while (
        !patterns.every(
          (pattern) =>
            !(this.confirmed.has(pattern) && this.handlers.get(pattern) === owned.get(pattern)),
        )
      ) {
        const remaining = deadline - Process.clockGettime(Process.CLOCK_MONOTONIC);
        if (remaining <= 0) {
          for (const pattern of patterns) {
            if (this.removing.get(pattern) === owned.get(pattern)) this.removing.delete(pattern);
          }
          this.restartDeadListener();
          throw new SubscriptionError("timed out waiting for unsubscription confirmation");
        }

        await this.cond.wait(Math.min(remaining, 0.05));
        const pending = patterns.filter(
          (pattern) =>
            this.confirmed.has(pattern) && this.handlers.get(pattern) === owned.get(pattern),
        );
        if (this.sessionSeq !== reissuedSession && (await this.punsubscribeQuietly(pending))) {
          reissuedSession = this.sessionSeq;
        }
      }
    });
    return null;
  }

  /** @internal */
  async punsubscribeQuietly(patterns: string[]): Promise<boolean> {
    if (patterns.length === 0 || !this.redis.isSubscribed()) return false;

    return await this.writeToSession("punsubscribe", patterns);
  }

  /** @internal */
  async psubscribeQuietly(patterns: string[], batchSeq: number | null = null): Promise<boolean> {
    if (patterns.length === 0 || !this.redis.isSubscribed()) return false;

    const written = await this.writeToSession("psubscribe", patterns);
    if (written) await this.trackPendingAcks(patterns, batchSeq);
    return written;
  }

  /** @internal */
  async trackPendingAcks(patterns: string[], batchSeq: number | null = null): Promise<void> {
    await this.lock.synchronize(() => {
      for (const pattern of patterns) {
        const key = String(pattern);
        if (!this.pendingAcks.has(key)) this.pendingAcks.set(key, []);
        this.pendingAcks.get(key)!.push(batchSeq);
      }
    });
  }

  /** @internal */
  async trackOpeningAcks(patterns: string[]): Promise<void> {
    await this.lock.synchronize(async () => {
      this.openingSeq = this.issueSeq += 1;
      for (const pattern of patterns) {
        this.openingPending.set(pattern, true);
        const tokens = [...this.inflightWaits]
          .filter(([, awaiting]) => awaiting.includes(pattern))
          .map(([seq]) => seq);
        const token = tokens.length === 0 ? null : Math.min(...tokens);
        await this.trackPendingAcks([pattern], token);
      }
    });
  }

  /** @internal */
  async markProbes(patterns: string[]): Promise<void> {
    await this.lock.synchronize(async () => {
      for (const pattern of patterns) {
        const entry = this.handlers.get(pattern);
        if (!entry) continue;

        const seq = (this.issueSeq += 1);
        this.probeInflight.set(pattern, { entry, seq });
        await this.trackPendingAcks([pattern], seq);
      }
    });
  }

  /** @internal */
  async issueProbes(patterns: string[]): Promise<void> {
    for (const pattern of patterns) {
      const alive = await this.lock.synchronize(async () => {
        const entry = this.handlers.get(pattern);
        if (!entry) return true;

        const seq = (this.issueSeq += 1);
        if (await this.writeToSession("psubscribe", [pattern])) {
          this.probeInflight.set(pattern, { entry, seq });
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
    if (this.establishing) return false;

    try {
      await this.redis[verb](...patterns);
      return true;
    } catch (error) {
      if (
        error instanceof SubscriptionError ||
        error instanceof BaseConnectionError ||
        error instanceof RedisClientConnectionError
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
    await this.lock.synchronize(() => {
      for (const [pattern, entry] of previous) {
        installed.get(pattern)!.failed = true;
        if (this.handlers.get(pattern) !== installed.get(pattern)) continue;

        if (entry && !entry.entry.failed) {
          this.handlers.set(pattern, entry.entry);
        } else {
          this.handlers.delete(pattern);
          if (this.confirmed.has(pattern)) revert.push(pattern);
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
      const handler = await this.lock.synchronize(() => this.reconnectHandler);
      await handler?.();
    } catch (error) {
      await this.reportError(error);
    }
  }

  /** @internal */
  async reportError(error: unknown): Promise<void> {
    try {
      const handler = await this.lock.synchronize(() => this.errorHandler);
      if (handler) {
        await handler(error);
      } else {
        const e = error as Error;
        warn(`Redis keyspace notifications error: ${e.constructor.name}: ${e.message}`);
      }
    } catch {
      // boundary: a broken error handler must never kill the listener
    }
  }

  /** @internal */
  forceCloseRedis(): void {
    try {
      this.redis.close();
    } catch {
      // boundary: closing is best effort
    }
  }

  /** @internal */
  translateError(error: unknown): unknown {
    if (!(error instanceof RedisClientError)) return error;

    try {
      Client.translateErrorBang(error);
    } catch (translated) {
      return translated;
    }
  }
}

export interface Manager {
  stop: Manager["close"];
}
Manager.prototype.stop = Manager.prototype.close;
