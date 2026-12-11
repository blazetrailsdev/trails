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
   * @inventedArm synchronize — PERMANENT
   * @inventedArm then — PERMANENT
   */
  synchronize<T>(block: () => T | Promise<T>): T | Promise<T> {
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
    if (this.owner !== Fiber.current() && !this.mutex.tryLock()) {
      return this.mutex.lock().then(() => {
        this.owner = Fiber.current();
        return (this.count += 1);
      });
    }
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

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ThreadMonitor, null, "ActiveSupport::Concurrency::ThreadMonitor"]]);
