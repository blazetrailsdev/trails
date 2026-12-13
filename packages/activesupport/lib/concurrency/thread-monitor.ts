import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { synchronize } from "./monitor.js";

const EXCEPTION_NEVER = Object.freeze({ Exception: ":never" });
const EXCEPTION_IMMEDIATE = Object.freeze({ Exception: ":immediate" });

export class ThreadMonitor {
  private owner: Fiber | null;
  private count: number;
  private mutex: Mutex;

  constructor() {
    this.owner = null;
    this.count = 0;
    this.mutex = new Mutex();
  }

  /**
   * @inventedArm then — PERMANENT
   * @missingRailsArgs mon_exit — PERMANENT
   */
  synchronize<T>(block: () => T | Promise<T>): T | Promise<T> {
    return Thread.handleInterrupt(EXCEPTION_NEVER, () => {
      const fiber = Fiber.current();
      const held = (): T | Promise<T> => {
        let result: T | Promise<T>;
        try {
          result = Thread.handleInterrupt(EXCEPTION_IMMEDIATE, () =>
            (synchronize<T>).call(this, block),
          );
        } catch (error) {
          this.monExit(fiber);
          throw error;
        }
        if (typeof (result as PromiseLike<T> | null)?.then !== "function") {
          this.monExit(fiber);
          return result;
        }
        return Promise.resolve(result).then(
          (value) => {
            this.monExit(fiber);
            return value;
          },
          (error: unknown) => {
            this.monExit(fiber);
            throw error;
          },
        );
      };
      const entered = this.monEnter();
      return entered instanceof Promise ? entered.then(held) : held();
    });
  }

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
   * @inventedArm tryLock — PERMANENT
   */
  protected monEnter(): number | Promise<number> {
    const fiber = Fiber.current();
    if (this.owner !== fiber && !this.mutex.tryLock()) {
      return this.mutex.lock().then(() => {
        this.owner = fiber;
        return (this.count += 1);
      });
    }
    this.owner = fiber;
    return (this.count += 1);
  }

  /**
   * @internal
   * @missingRailsArgs unlock — PERMANENT
   */
  protected monExit(fiber: Fiber = Fiber.current()): void {
    if (!(this.owner === fiber)) {
      throw new ThreadError("current thread not owner");
    }

    this.count -= 1;
    if (!(this.count === 0)) return;
    this.owner = null;
    this.mutex.unlock(fiber);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ThreadMonitor, null, "ActiveSupport::Concurrency::ThreadMonitor"]]);
