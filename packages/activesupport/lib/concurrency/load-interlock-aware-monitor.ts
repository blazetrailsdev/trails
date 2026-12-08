import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { include, prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { Dependencies } from "../dependencies.js";
import { Monitor, synchronize } from "./monitor.js";

interface LoadInterlockAwareMonitorHost {
  monTryEnter(): number | false;
  monEnter(): unknown;
  monExit(): void;
}

const EXCEPTION_NEVER = Object.freeze({ Exception: ":never" });
const EXCEPTION_IMMEDIATE = Object.freeze({ Exception: ":immediate" });

/** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips */
export const LoadInterlockAwareMonitorMixin = {
  monEnter(this: LoadInterlockAwareMonitorHost): unknown {
    return (
      this.monTryEnter() ||
      Dependencies.interlock.permitConcurrentLoads(() =>
        rbCallSuper(this, LoadInterlockAwareMonitorMixin.monEnter),
      )
    );
  },

  synchronize<T>(this: LoadInterlockAwareMonitorHost, block: () => T | Promise<T>): T | Promise<T> {
    return Thread.handleInterrupt(EXCEPTION_NEVER, () => {
      const held = (): T | Promise<T> => {
        let result: T | Promise<T>;
        try {
          result = Thread.handleInterrupt(EXCEPTION_IMMEDIATE, () =>
            (synchronize<T>).call(this, block),
          );
        } catch (error) {
          this.monExit();
          throw error;
        }
        if (typeof (result as PromiseLike<T> | null)?.then !== "function") {
          this.monExit();
          return result;
        }
        return Promise.resolve(result).then(
          (value) => {
            this.monExit();
            return value;
          },
          (error: unknown) => {
            this.monExit();
            throw error;
          },
        );
      };
      const entered = this.monEnter();
      return entered instanceof Promise ? entered.then(held) : held();
    });
  },
};

export class LoadInterlockAwareMonitor extends Monitor {}

include(LoadInterlockAwareMonitor, LoadInterlockAwareMonitorMixin);

/** @noRailsEquivalent CONVERGEABLE converge-rails-8-1-flip-skips */
export class ThreadLoadInterlockAwareMonitor {
  private owner: Fiber | null;
  private count: number;
  private mutex: Mutex;

  constructor() {
    this.owner = null;
    this.count = 0;
    this.mutex = new Mutex();
  }

  declare synchronize: <T>(block: () => T | Promise<T>) => T | Promise<T>;

  /** @internal */
  protected monTryEnter(): number | false {
    if (this.owner !== Fiber.current()) {
      if (!this.mutex.tryLock()) return false;
      this.owner = Fiber.current();
    }
    return (this.count += 1);
  }

  /**
   * @internal
   * @missingRailsArgs current — PERMANENT
   */
  protected async monEnter(): Promise<number> {
    if (this.owner !== Fiber.current()) await this.mutex.lock();
    this.owner = Fiber.current();
    return (this.count += 1);
  }

  /** @internal */
  protected monExit(): void {
    if (!(this.owner === Fiber.current())) {
      throw new ThreadError("current thread not owner");
    }

    this.count -= 1;
    if (!(this.count === 0)) return;
    this.owner = null;
    this.mutex.unlock();
  }
}

prepend(ThreadLoadInterlockAwareMonitor, LoadInterlockAwareMonitorMixin);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => LoadInterlockAwareMonitor, null, "ActiveSupport::Concurrency::LoadInterlockAwareMonitor"],
  [
    () => LoadInterlockAwareMonitorMixin,
    null,
    "ActiveSupport::Concurrency::LoadInterlockAwareMonitorMixin",
  ],
  [
    () => ThreadLoadInterlockAwareMonitor,
    null,
    "ActiveSupport::Concurrency::ThreadLoadInterlockAwareMonitor",
  ],
]);
