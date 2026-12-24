import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Thread, vmLeave } from "@blazetrails/ruby-compat/thread";
import { type RunEvent, Scheduler } from "./scheduler.js";

type OnTimeout = (thr: Thread) => unknown;

export class Error extends RuntimeError {}

export class Timeout {
  static readonly Error = Error;
  static readonly ON_TIMEOUT: OnTimeout = (thr) => thr.raise(Error, "execution expired");

  private static _singleton: Timeout | null = null;

  private _onTimeout: OnTimeout;
  private _scheduler: Scheduler;

  constructor(onTimeout: OnTimeout | null = null) {
    this._onTimeout = onTimeout ?? Timeout.ON_TIMEOUT;
    this._scheduler = Scheduler.singleton();
  }

  async timeout<T>(secs: number | null, block: () => T | Promise<T>): Promise<T> {
    let job: RunEvent | null = null;
    try {
      if (secs == null || secs === 0) return await block();
      const thr = Thread.current();
      job = await this._scheduler.runIn(secs, () => this._onTimeout.call(null, thr));
      return await vmLeave(() => block());
    } finally {
      if (job != null) job.cancelBang();
    }
  }

  static timeout<T>(secs: number | null, block: () => T | Promise<T>): Promise<T> {
    return (this._singleton ??= new this()).timeout(secs, block);
  }
}

Scheduler.Timeout = Timeout;
