import { rejectBang } from "@blazetrails/ruby-compat/array";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { MonotonicTime } from "./monotonic-time.js";
import type { Timeout } from "./timeout.js";

type EventProc = (event: RunEvent) => unknown;

export class RunEvent extends Struct.new("monotime", "proc") {
  declare monotime: number;
  declare proc: { call(self: null, event: RunEvent): unknown };
  private _cancelled = false;

  constructor(...args: unknown[]) {
    super(...args);
  }

  cancelBang(): boolean {
    return (this._cancelled = true);
  }

  isCancelled(): boolean {
    return this._cancelled;
  }

  async runBang(): Promise<unknown> {
    if (this._cancelled) return null;
    return this.proc.call(null, this);
  }
}

export class RepeatEvent extends RunEvent {
  private _start: number;
  private _every: number;
  private _iter: number;

  constructor(monotime: number, proc: EventProc, every: number) {
    super(monotime, proc);
    this._start = monotime;
    this._every = every;
    this._iter = 0;
  }

  override async runBang(): Promise<unknown> {
    try {
      return await super.runBang();
    } finally {
      while (!(this.monotime >= MonotonicTime.fsecs())) {
        this.monotime = this._start + this._every * (this._iter += 1);
      }
    }
  }
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include Rack::Timeout::MonotonicTime` */
export interface Scheduler extends Included<typeof MonotonicTime> {}

export class Scheduler {
  static readonly MAX_IDLE_SECS = 30;
  static readonly RunEvent = RunEvent;
  static readonly RepeatEvent = RepeatEvent;
  declare static Timeout: typeof Timeout;

  private static _singleton: Scheduler | null = null;

  private _runner: Thread<Promise<void>> | null = null;
  private _events: RunEvent[] = [];
  private _mxEvents = new Mutex();
  private _mxRunner = new Mutex();
  private _joined = false;

  static {
    include(this, MonotonicTime);
  }

  /** @internal */
  private runner(): Thread<Promise<void>> {
    return this._mxRunner.synchronize(() => {
      if (!(this._runner == null || !this._runner.isAlive())) return this._runner;
      this._joined = false;
      return (this._runner = new Thread(() => this.runLoopBang()));
    }) as Thread<Promise<void>>;
  }

  /** @internal */
  private async runLoopBang(): Promise<void> {
    Thread.current().abortOnException = true;
    let sleepFor: number;
    let run: RunEvent[] = [];
    let lastRun = this.fsecs();
    while (true) {
      const isDone = await this._mxEvents.synchronize(async () => {
        rejectBang(this._events, (ev) => ev.isCancelled());
        if (this._events.length === 0) {
          if (this._joined) return true;
          if (this.fsecs() - lastRun > Scheduler.MAX_IDLE_SECS) return true;
          sleepFor = Scheduler.MAX_IDLE_SECS;
        } else {
          sleepFor = Math.max(Math.min(...this._events.map((ev) => ev.monotime)) - this.fsecs(), 0);
        }
        Thread.current().holdsProcess = this._events.length !== 0;
        await this._mxEvents.sleep(sleepFor);

        const now = this.fsecs();
        let defer: RunEvent[];
        [run, defer] = partition(this._events, (ev) => ev.monotime <= now);
        defer = defer.concat(run.filter((ev) => ev instanceof RepeatEvent));
        this._events.splice(0, this._events.length, ...defer);
        return false;
      });
      if (isDone) return;

      if (run.length === 0) continue;
      for (const ev of run.sort((a, b) => a.monotime - b.monotime)) await ev.runBang();
      lastRun = this.fsecs();
    }
  }

  async join(): Promise<Thread> {
    this._joined = true;
    return this.runner().join();
  }

  async schedule<T extends RunEvent>(event: T): Promise<T> {
    await this._mxEvents.synchronize(() => this._events.push(event));
    await this.runner().run();
    return event;
  }

  async delay<T extends RunEvent>(event: T, secs: number): Promise<T | null> {
    return this._mxEvents.synchronize(async () => {
      if (!this._events.includes(event)) return null;
      event.monotime += secs;
      await this.runner().run();
      return event;
    });
  }

  async runIn(secs: number, block: EventProc): Promise<RunEvent> {
    return this.schedule(new RunEvent(this.fsecs() + secs, block));
  }

  async runEvery(seconds: number, block: EventProc): Promise<RepeatEvent> {
    return this.schedule(new RepeatEvent(this.fsecs(), block, seconds));
  }

  static singleton(): Scheduler {
    return (this._singleton ??= new this());
  }

  static join(): ReturnType<Scheduler["join"]> {
    return this.singleton().join();
  }

  static schedule<T extends RunEvent>(event: T): Promise<T> {
    return this.singleton().schedule(event);
  }

  static delay<T extends RunEvent>(event: T, secs: number): Promise<T | null> {
    return this.singleton().delay(event, secs);
  }

  static runIn(...args: Parameters<Scheduler["runIn"]>): ReturnType<Scheduler["runIn"]> {
    return this.singleton().runIn(...args);
  }

  static runEvery(...args: Parameters<Scheduler["runEvery"]>): ReturnType<Scheduler["runEvery"]> {
    return this.singleton().runEvery(...args);
  }
}
