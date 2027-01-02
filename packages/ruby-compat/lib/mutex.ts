import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "./async-context-adapter.js";
import { ArgumentError } from "./argument-error.js";
import { Fiber } from "./fiber.js";
import { sleepHrtime, Thread } from "./thread.js";
import { ThreadError } from "./thread-error.js";

type MutexFrame = <R>(fn: () => R) => R;

interface MutexData {
  fiber: symbol | null;
  running: symbol | null;
  chain: Promise<void> | null;
  storage: AsyncContext<symbol> | null;
  adapter: AsyncContextAdapter | null;
  release: (() => void) | null;
  owner: Fiber | null;
  thread: Thread | null;
}

const MUTEX_DATA = new WeakMap<object, MutexData>();

function mutexData(self: object): MutexData {
  let data = MUTEX_DATA.get(self);
  if (!data) {
    data = {
      fiber: null,
      running: null,
      chain: null,
      storage: null,
      adapter: null,
      release: null,
      owner: null,
      thread: null,
    };
    MUTEX_DATA.set(self, data);
  }
  const adapter = getAsyncContext();
  if (!data.storage || data.adapter !== adapter) {
    data.storage = adapter.create<symbol>();
    data.adapter = adapter;
  }
  return data;
}

/**
 * `vendor/ruby/v3.3.11/thread_sync.c:1650` `rb_cMutex`, Ruby's non-reentrant mutual
 * exclusion primitive.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Mutex`
 * (`vendor/ruby/v3.3.11/thread_sync.c:1650`).
 */
export class Mutex {
  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:292` `rb_mutex_trylock`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Mutex#try_lock`
   * (`vendor/ruby/v3.3.11/thread_sync.c:292`).
   */
  tryLock(): boolean {
    const data = mutexData(this);

    if (data.chain === null) {
      let unlock!: () => void;
      const mine = new Promise<void>((resolve) => {
        unlock = resolve;
      });
      data.chain = mine;
      data.fiber = Symbol("mutex");
      data.owner = Fiber.current();
      data.thread = Thread.current();
      data.release = () => {
        data.fiber = null;
        data.release = null;
        data.owner = null;
        data.thread = null;
        if (data.chain === mine) data.chain = null;
        unlock();
      };
      return true;
    } else {
      return false;
    }
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Mutex#locked?`
   * (`vendor/ruby/v3.3.11/thread_sync.c:228`).
   */
  isLocked(): boolean {
    return mutexData(this).release !== null;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:475` `rb_mutex_lock`.
   *
   * Sibling promises share a fiber, so a second `lock` waits where
   * `thread_sync.c:350-352` raises "deadlock; recursive locking".
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Mutex#lock`
   * (`vendor/ruby/v3.3.11/thread_sync.c:475`).
   */
  async lock(): Promise<this> {
    const data = mutexData(this);
    const fiber = Fiber.current();

    const predecessor = data.chain;
    let unlock!: () => void;
    const mine = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    const tail = predecessor ? predecessor.then(() => mine) : mine;
    data.chain = tail;

    if (predecessor) {
      const th = Thread.current();
      if (th.status === "run") th.status = "sleep";
      const adapter = getAsyncContext();
      await (adapter.blocking ? adapter.blocking(predecessor) : predecessor);
      if (th.status === "sleep") th.status = "run";
    }

    data.fiber = Symbol("mutex");
    data.owner = fiber;
    data.thread = Thread.current();
    data.release = () => {
      data.fiber = null;
      data.release = null;
      data.owner = null;
      data.thread = null;
      if (data.chain === tail) data.chain = null;
      unlock();
    };
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:548` `rb_mutex_unlock`. `fiber` is
   * `rb_mutex_unlock_th`'s (`:496`): a caller unlocking after an await passes
   * the Fiber that locked, which `Fiber.current()` no longer answers without
   * `AsyncLocalStorage`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Mutex#unlock`
   * (`vendor/ruby/v3.3.11/thread_sync.c:548`).
   */
  unlock(fiber: Fiber = Fiber.current()): this {
    const data = mutexData(this);
    if (data.release === null) {
      throw new ThreadError("Attempt to unlock a mutex which is not locked");
    } else if (data.owner !== fiber) {
      throw new ThreadError("Attempt to unlock a mutex which is locked by another thread/fiber");
    }
    data.release();
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:625` `rb_mutex_sleep`: releases the
   * mutex, sleeps `timeout` seconds or until `Thread#wakeup`, and takes the
   * mutex back before it answers. A sleep inside `synchronize` keeps that
   * block's hold, so the block's own release still frees it. Answers the whole
   * seconds slept, or `nil` when the timeout passed without a wakeup.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Mutex#sleep`
   * (`vendor/ruby/v3.3.11/thread_sync.c:625`).
   */
  async sleep(timeout: number | null = null): Promise<number | null> {
    if (timeout != null && timeout < 0) {
      throw new ArgumentError("time interval must not be negative");
    }
    const data = mutexData(this);
    const fiber = data.fiber;
    this.unlock();
    const beg = Math.floor(Date.now() / 1000);
    let woken: boolean;
    try {
      woken = await sleepHrtime(timeout);
    } finally {
      await this.lock();
      data.fiber = fiber;
    }
    const ints = Thread.checkInts();
    if (ints) await ints;
    if (!woken) return null;
    const end = Math.floor(Date.now() / 1000) - beg;
    return end;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:697` `rb_mutex_synchronize_m`.
   *
   * Unlike `Monitor#synchronize` this is NOT reentrant: `rb_mutex_lock` raises
   * `ThreadError, "deadlock; recursive locking"` when the locking fiber already
   * owns the mutex (`vendor/ruby/v3.3.11/thread_sync.c:350-352`).
   *
   * An uncontended call runs its block before it returns, as a Ruby mutex does,
   * and a block that answers a plain value has released the mutex by then too,
   * so two synchronous sections in one tick never queue. A block that answers a
   * promise or other thenable holds the mutex until it settles.
   *
   * A recursive lock is found after an `await` by an `AsyncContext#run`, which
   * copies every live store. An `isLazy` block starts without one, and passes
   * `frame` whatever could lock again once the block has awaited. A recursive
   * lock before its first `await` is found either way. A `Thread` the block
   * starts inherits those stores but is not the owner, so it waits; a `Fiber` of
   * the same thread raises (`vendor/ruby/v3.3.11/thread_sync.c:373-375`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Mutex#synchronize`
   * (`vendor/ruby/v3.3.11/thread_sync.c:697`).
   * @perf 1.2x — PERMANENT
   */
  synchronize<T>(block: (frame: MutexFrame) => Promise<T>, isLazy?: boolean): Promise<T>;
  synchronize<T>(block: (frame: MutexFrame) => T, isLazy?: boolean): T | Promise<T>;
  synchronize<T>(block: (frame: MutexFrame) => T | Promise<T>, isLazy = false): T | Promise<T> {
    const data = mutexData(this);
    const storage = data.storage!;

    if (
      data.fiber !== null &&
      (data.running === data.fiber || storage.getStore() === data.fiber) &&
      data.thread === Thread.current()
    ) {
      throw new ThreadError(
        data.owner === Fiber.current()
          ? "deadlock; recursive locking"
          : "deadlock; lock already owned by another fiber belonging to the same thread",
      );
    }

    const predecessor = data.chain;
    let unlock!: () => void;
    const mine = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    const tail = predecessor ? predecessor.then(() => mine) : mine;
    data.chain = tail;

    const locked = (): T | Promise<T> => {
      const fiber = Symbol("mutex");
      data.fiber = fiber;
      data.owner = Fiber.current();
      data.thread = Thread.current();
      const release = (data.release = () => {
        data.fiber = null;
        data.release = null;
        data.owner = null;
        data.thread = null;
        if (data.chain === tail) data.chain = null;
        unlock();
      });
      const ensure = (): void => {
        if (data.release === release) release();
        else if (data.fiber === fiber) data.release!();
      };

      const frame: MutexFrame = (fn) => storage.run(fiber, fn);
      let thenable = false;
      try {
        let value: T | Promise<T>;
        if (isLazy) {
          data.running = fiber;
          try {
            value = block(frame);
          } finally {
            data.running = null;
          }
        } else {
          value = frame(() => block(frame));
        }
        thenable = typeof (value as PromiseLike<T> | null)?.then === "function";
        if (thenable) return Promise.resolve(value).finally(ensure);
        return value;
      } finally {
        if (!thenable) ensure();
      }
    };

    if (!predecessor) return locked();
    const th = Thread.current();
    if (th.status === "run") th.status = "sleep";
    const adapter = getAsyncContext();
    return Promise.resolve(adapter.blocking ? adapter.blocking(predecessor) : predecessor).then(
      () => {
        if (th.status === "sleep") th.status = "run";
        return locked();
      },
    );
  }
}

/**
 * `vendor/ruby/v3.3.11/thread_sync.c:1466` `struct rb_condvar`, Ruby's
 * `Thread::ConditionVariable`.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Thread::ConditionVariable`
 * (`vendor/ruby/v3.3.11/thread_sync.c:1466`).
 */
export class ConditionVariable {
  #waitq: Array<() => void> = [];

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1581` `rb_condvar_wait`: releases
   * `mutex`, sleeps until signalled or `timeout` seconds pass, and takes
   * `mutex` back before it answers. A wait inside `mutex.synchronize` keeps
   * that block's hold, so the block's own release still frees it. Answers
   * `rb_mutex_sleep`'s result (`thread_sync.c:634-646`): the whole seconds
   * slept, or `nil` when the timeout passed unsignalled.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::ConditionVariable#wait`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1581`).
   */
  async wait(mutex: Mutex, timeout: number | null = null): Promise<number | null> {
    const data = mutexData(mutex);
    const fiber = data.fiber;
    let waiter: (() => void) | null = null;
    const beg = Math.floor(Date.now() / 1000);
    mutex.unlock();
    let woken: boolean;
    try {
      woken = await Thread.blockingRegion<boolean>((wake) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        waiter = () => {
          clearTimeout(timer);
          wake(true);
        };
        this.#waitq.push(waiter);
        if (timeout != null) timer = setTimeout(() => wake(false), timeout * 1000);
        return () => clearTimeout(timer);
      });
    } finally {
      const index = waiter ? this.#waitq.indexOf(waiter) : -1;
      if (index >= 0) this.#waitq.splice(index, 1);
      await mutex.lock();
      data.fiber = fiber;
    }
    if (!woken) return null;
    const end = Math.floor(Date.now() / 1000) - beg;
    return end;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1607` `rb_condvar_signal`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::ConditionVariable#signal`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1607`).
   */
  signal(): this {
    this.#waitq.shift()?.();
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1621` `rb_condvar_broadcast`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::ConditionVariable#broadcast`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1621`).
   */
  broadcast(): this {
    const waitq = this.#waitq;
    this.#waitq = [];
    for (const wake of waitq) wake();
    return this;
  }
}
