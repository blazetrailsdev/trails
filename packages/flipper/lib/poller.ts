import { AtomicFixnum } from "@blazetrails/ruby-compat/concurrent/atomic-fixnum";
import { Map } from "@blazetrails/ruby-compat/concurrent/map";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import type { Net } from "@blazetrails/ruby-compat/net/protocol";
import { rbObjAsString, rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import { atExit } from "@blazetrails/ruby-compat/process-adapter";
import { Process } from "@blazetrails/ruby-compat/process";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { rbFSleep, Thread } from "@blazetrails/ruby-compat/thread";
import type { Adapter } from "./adapter.js";
import { Memory } from "./adapters/memory.js";
import type { Instrumenter } from "./feature.js";
import { Noop } from "./instrumenters/noop.js";
import { Typecast } from "./typecast.js";

type HTTPResponse = InstanceType<typeof Net.HTTPResponse>;

export interface PollerOptions {
  remoteAdapter: Adapter;
  instrumenter?: Instrumenter;
  interval?: unknown;
  startAutomatically?: boolean;
  shutdownAutomatically?: boolean;
}

export class Poller {
  /** @internal */
  private static _instances: Map<unknown, Poller> | undefined;

  /** @internal */
  private static instances(): Map<unknown, Poller> {
    return (this._instances ??= new Map());
  }

  static get(key: unknown, options: PollerOptions = {} as PollerOptions): Poller {
    return this.instances().computeIfAbsent(key, () => new this(options));
  }

  static async reset(): Promise<void> {
    for (const instance of this.instances().values()) {
      await instance.stop();
      await instance.thread?.join(1);
    }
    this.instances().clear();
  }

  static readonly MINIMUM_POLL_INTERVAL = 10;

  readonly adapter: Memory;
  readonly lastSyncedAt: AtomicFixnum;

  /** @internal */
  private _thread: Thread | null;
  /** @internal */
  private _pid: number;
  /** @internal */
  private _mutex: Mutex;
  /** @internal */
  private _instrumenter: Instrumenter;
  /** @internal */
  private _remoteAdapter: Adapter;
  /** @internal */
  private _syncedAt: number;
  /** @internal */
  private _shutdownRequested: boolean;
  /** @internal */
  private _interval!: number;
  /** @internal */
  private _initialInterval: number;
  /** @internal */
  private _startAutomatically: boolean;

  get thread(): Thread | null {
    return this._thread;
  }

  get interval(): number {
    return this._interval;
  }

  /** @inventedArm if — PERMANENT */
  constructor(options: PollerOptions = {} as PollerOptions) {
    this._thread = null;
    this._pid = Process.pid;
    this._mutex = new Mutex();
    this._instrumenter = Object.hasOwn(options, "instrumenter") ? options.instrumenter! : Noop;
    this._remoteAdapter = fetch<Adapter>(
      "remoteAdapter" in options ? { ":remoteAdapter": options.remoteAdapter } : {},
      ":remoteAdapter",
    );
    this.lastSyncedAt = new AtomicFixnum(0);
    this._syncedAt = 0;
    this.adapter = new Memory(null, { threadsafe: true });
    this._shutdownRequested = false;

    this.interval = Object.hasOwn(options, "interval") ? options.interval : 10;
    this._initialInterval = this._interval;

    this._startAutomatically = Object.hasOwn(options, "startAutomatically")
      ? options.startAutomatically!
      : true;

    if (Object.hasOwn(options, "shutdownAutomatically") ? options.shutdownAutomatically : true) {
      atExit(() => {
        new Thread(async () => await this.stop());
      });
    }
  }

  async start(): Promise<void> {
    if (this._thread && this._thread.isAlive()) return;
    await this.ensureWorkerRunning();
  }

  syncedAt(): number {
    return this._syncedAt;
  }

  async stop(): Promise<void> {
    await this._instrumenter.instrument(`poller.${TopLevel.Flipper!.InstrumentationNamespace}`, {
      operation: "stop",
    });
    this._thread?.kill();
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm throw — PERMANENT
   */
  async run(): Promise<never> {
    for (;;) {
      await rbFSleep(this.jitter());

      const remaining =
        this.interval -
        (Process.clockGettime(Process.CLOCK_MONOTONIC) - (this._syncedAt || -Infinity));
      if (remaining > 0) await rbFSleep(remaining);

      try {
        await this.sync();
      } catch (error) {
        if (Thread.current().toKill) throw error;
        if (error instanceof Exception && !(error instanceof StandardError)) throw error;
      }

      await rbFSleep(this.interval);
    }
  }

  async sync(): Promise<void> {
    await this._instrumenter.instrument(
      `poller.${TopLevel.Flipper!.InstrumentationNamespace}`,
      { operation: "poll" },
      async () => {
        try {
          await this.adapter.import(this._remoteAdapter, { keepNewer: true });
          const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
          this.lastSyncedAt.update(() => now);
          this._syncedAt = now;
        } finally {
          await this.applyResponseHeaders();
        }
      },
    );
  }

  set interval(value: unknown) {
    const requestedInterval = Typecast.toFloat(value);
    const newInterval = Math.max(requestedInterval, Poller.MINIMUM_POLL_INTERVAL);

    if (requestedInterval < Poller.MINIMUM_POLL_INTERVAL) {
      warn(
        `Flipper::Cloud poll interval must be greater than or equal to ${Poller.MINIMUM_POLL_INTERVAL} but was ${rbObjAsString(new Number(requestedInterval))}. Setting interval to ${Poller.MINIMUM_POLL_INTERVAL}.`,
      );
    }

    this._interval = newInterval;
  }

  /** @internal */
  private jitter(): number {
    return (kernelRand() as number) * Math.min(this.interval * 0.1, 30);
  }

  /** @internal */
  private async ensureWorkerRunning(): Promise<void> {
    if (this.isThreadAlive()) return;

    if (!this._mutex.tryLock()) return;

    try {
      this.resetIfForked();
      if (this._shutdownRequested) return;
      if (this.isThreadAlive()) return;
      this._thread = new Thread(async () => {
        Thread.current().holdsProcess = false;
        await this.run();
      });
      this._thread.reportOnException = false;
      await this._instrumenter.instrument(`poller.${TopLevel.Flipper!.InstrumentationNamespace}`, {
        operation: "thread_start",
      });
    } finally {
      this._mutex.unlock();
    }
  }

  /** @internal */
  private isThreadAlive(): boolean {
    return this._thread != null && this._thread.isAlive();
  }

  /** @internal */
  private resetIfForked(): void {
    if (this._pid === Process.pid) return;

    this._pid = Process.pid;
    this._shutdownRequested = false;
  }

  /** @internal */
  private async requestShutdown(): Promise<void> {
    await this._mutex.synchronize(() => {
      this.resetIfForked();
      this._shutdownRequested = true;
    });
  }

  /** @internal */
  private async applyResponseHeaders(): Promise<void> {
    if (!rbObjRespondTo(this._remoteAdapter, "lastGetAllResponse")) return;

    const response = await (
      this._remoteAdapter as Adapter & { lastGetAllResponse(): Promise<HTTPResponse | null> }
    ).lastGetAllResponse();
    if (response) {
      if (Typecast.toBoolean(response.get("poll-shutdown"))) {
        await this.requestShutdown();
        await this._instrumenter.instrument(
          `poller.${TopLevel.Flipper!.InstrumentationNamespace}`,
          { operation: "shutdown_requested" },
        );
        await this.stop();
      }

      const interval = response.get("poll-interval");
      if (interval != null) {
        this.interval = Math.max(Typecast.toFloat(interval), this._initialInterval);
      }
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Poller, null, "Flipper::Poller"]]);
