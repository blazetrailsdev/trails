import { ArgumentError } from "../argument-error.js";
import { constSet } from "../include.js";
import { ScheduledTask } from "../scheduled-task.js";
import { Thread } from "../thread.js";
import { globalIoExecutor } from "../thread-pool-executor.js";
import { Event } from "./event.js";
import { Concurrent } from "./map.js";

type Executor = { post(task: () => unknown): unknown };

/**
 * concurrent-ruby's `Concurrent::TimerTask` (not vendored,
 * `concurrent/timer_task.rb:166-365`, concurrent-ruby 1.3.8), with its default
 * `run_now: false` and `interval_type: :fixed_delay`: the first run is one
 * `execution_interval` (seconds) after {@link execute}, and each later one is
 * scheduled when the previous run has settled, so an async block never
 * overlaps itself. A raising block does not stop the timer, and each run's
 * `(time, result, error)` goes to the observers {@link addObserver} registered
 * (`timer_task.rb:339-354` `execute_task`). Each run is a {@link ScheduledTask}
 * posted to `executor`, by default {@link globalIoExecutor}
 * (`timer_task.rb:312`, `:334`), so it owns a pool `Thread` rather than the one
 * that called {@link execute}. `ScheduledTask`'s wait stands in for the timer
 * thread's `rb_mutex_sleep` (`vendor/ruby/v3.3.11/thread_sync.c:626`).
 * `ScheduledTask` posts a delay of 0.01 or less at once, and a pool hands off
 * through microtasks, which preempt nothing, so each run ends in an unref'd
 * macrotask where Ruby's scheduler preempts the thread. Like the wait, it does
 * not hold the process open.
 *
 * @noRailsEquivalent PERMANENT
 */
export class TimerTask {
  private _executionInterval!: number;
  private readonly _runNow: boolean;
  private readonly _executor: Executor;
  private readonly _task: (task: TimerTask) => unknown;
  private _running = false;
  private _scheduled: ScheduledTask<[number]> | undefined;
  private _generation = 0;
  private _inFlight: Promise<[unknown, unknown]> | null = null;
  private _stoppedEvent = new Event();
  private readonly _observers: ((time: Date, result: unknown, error: unknown) => unknown)[] = [];

  /** @noRailsEquivalent PERMANENT */
  constructor(
    {
      executionInterval,
      runNow = false,
      executor,
    }: {
      executionInterval: number;
      runNow?: boolean;
      executor?: Executor;
      name?: string | null;
    },
    task: (task: TimerTask) => unknown,
  ) {
    if (typeof task !== "function") throw new ArgumentError("no block given");
    this.executionInterval = executionInterval;
    this._runNow = runNow;
    this._executor = executor ?? globalIoExecutor();
    this._task = task;
  }

  /** @noRailsEquivalent PERMANENT */
  static execute(
    opts: ConstructorParameters<typeof TimerTask>[0],
    task: (task: TimerTask) => unknown,
  ): TimerTask {
    return new TimerTask(opts, task).execute();
  }

  /** @noRailsEquivalent PERMANENT */
  get executionInterval(): number {
    return this._executionInterval;
  }

  /** @noRailsEquivalent PERMANENT */
  set executionInterval(value: number) {
    if (!(value > 0)) {
      throw new ArgumentError("must be greater than zero");
    } else {
      this._executionInterval = value;
    }
  }

  /** @noRailsEquivalent PERMANENT */
  execute(): this {
    if (!this._running) {
      this._running = true;
      if (this._stoppedEvent.isSet()) this._stoppedEvent = new Event();
      const generation = this._generation;
      const inFlight = this._inFlight;
      if (inFlight) {
        new Thread(async () => {
          await inFlight;
          if (generation === this._generation) this._scheduleNextTask();
        });
      } else {
        this._scheduleNextTask(this._runNow ? 0 : this.executionInterval);
      }
    }
    return this;
  }

  /** @noRailsEquivalent PERMANENT */
  addObserver<O extends (time: Date, result: unknown, error: unknown) => unknown>(observer: O): O {
    this._observers.push(observer);
    return observer;
  }

  /** @noRailsEquivalent PERMANENT */
  shutdown(): true {
    this._running = false;
    this._generation += 1;
    this._scheduled?.cancel();
    this._scheduled = undefined;
    this._stoppedEvent.set();
    return true;
  }

  /** @noRailsEquivalent PERMANENT */
  kill(): true {
    return this.shutdown();
  }

  /** @noRailsEquivalent PERMANENT */
  waitForTermination(timeout: number | null = null): Promise<boolean> {
    return this._stoppedEvent.wait(timeout);
  }

  private _scheduleNextTask(interval = this.executionInterval): void {
    this._scheduled = ScheduledTask.execute(
      interval,
      { executor: this._executor, args: [this._generation] },
      (generation) => this._executeTask(generation),
    );
  }

  private _notifyObservers(result: unknown, error: unknown): void {
    const time = new Date();
    for (const observer of this._observers) observer(time, result, error);
  }

  private async _executeTask(generation: number): Promise<void> {
    if (!this._running || generation !== this._generation) return;
    this._inFlight = Promise.resolve()
      .then(() => this._task(this))
      .then(
        (result): [unknown, unknown] => [result, null],
        (error: unknown): [unknown, unknown] => [null, error],
      );
    const [result, error] = await this._inFlight;
    this._inFlight = null;
    try {
      this._notifyObservers(result, error);
    } finally {
      await new Promise((resolve) => {
        const timer: unknown = setTimeout(resolve, 0);
        (timer as { unref?: () => unknown }).unref?.();
      });
      if (this._running && generation === this._generation) this._scheduleNextTask();
    }
  }
}

constSet(Concurrent, "TimerTask", TimerTask);
