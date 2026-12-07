import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "./async-context-adapter.js";
import { Fiber } from "./fiber.js";
import { ThreadError } from "./thread-error.js";

interface MutexData {
  fiber: symbol | null;
  chain: Promise<void> | null;
  storage: AsyncContext<symbol> | null;
  adapter: AsyncContextAdapter | null;
  release: (() => void) | null;
  owner: Fiber | null;
}

const MUTEX_DATA = new WeakMap<object, MutexData>();

function mutexData(self: object): MutexData {
  let data = MUTEX_DATA.get(self);
  if (!data) {
    data = { fiber: null, chain: null, storage: null, adapter: null, release: null, owner: null };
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
      data.release = () => {
        data.fiber = null;
        data.release = null;
        data.owner = null;
        if (data.chain === mine) data.chain = null;
        unlock();
      };
      return true;
    } else {
      return false;
    }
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

    const predecessor = data.chain;
    let unlock!: () => void;
    const mine = new Promise<void>((resolve) => {
      unlock = resolve;
    });
    const tail = predecessor ? predecessor.then(() => mine) : mine;
    data.chain = tail;

    if (predecessor) {
      const adapter = getAsyncContext();
      await (adapter.blocking ? adapter.blocking(predecessor) : predecessor);
    }

    data.fiber = Symbol("mutex");
    data.owner = Fiber.current();
    data.release = () => {
      data.fiber = null;
      data.release = null;
      data.owner = null;
      if (data.chain === tail) data.chain = null;
      unlock();
    };
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:548` `rb_mutex_unlock`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Mutex#unlock`
   * (`vendor/ruby/v3.3.11/thread_sync.c:548`).
   */
  unlock(): this {
    const data = mutexData(this);
    if (data.release === null) {
      throw new ThreadError("Attempt to unlock a mutex which is not locked");
    } else if (data.owner !== Fiber.current()) {
      throw new ThreadError("Attempt to unlock a mutex which is locked by another thread/fiber");
    }
    data.release();
    return this;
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
   * @noRailsEquivalent PERMANENT — Ruby core `Mutex#synchronize`
   * (`vendor/ruby/v3.3.11/thread_sync.c:697`).
   */
  synchronize<T>(block: () => Promise<T>): Promise<T>;
  synchronize<T>(block: () => T): T | Promise<T>;
  synchronize<T>(block: () => T | Promise<T>): T | Promise<T> {
    const data = mutexData(this);
    const storage = data.storage!;

    if (data.fiber !== null && storage.getStore() === data.fiber) {
      throw new ThreadError("deadlock; recursive locking");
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
      const release = (data.release = () => {
        data.fiber = null;
        data.release = null;
        data.owner = null;
        if (data.chain === tail) data.chain = null;
        unlock();
      });
      const ensure = (): void => {
        if (data.release === release) release();
      };

      let thenable = false;
      try {
        const value = storage.run(fiber, () => block());
        thenable = typeof (value as PromiseLike<T> | null)?.then === "function";
        if (thenable) return Promise.resolve(value).finally(ensure);
        return value;
      } finally {
        if (!thenable) ensure();
      }
    };

    if (!predecessor) return locked();
    const adapter = getAsyncContext();
    return Promise.resolve(adapter.blocking ? adapter.blocking(predecessor) : predecessor).then(
      locked,
    );
  }
}
