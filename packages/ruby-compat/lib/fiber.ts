import { ArgumentError } from "./argument-error.js";
import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "./async-context-adapter.js";
import { FiberError } from "./fiber-error.js";
import { Thread } from "./thread.js";

let _current: AsyncContext<Fiber> | null = null;
let _adapter: AsyncContextAdapter | null = null;
const _roots = new WeakMap<Thread, Fiber>();

type Storage = Map<string, unknown>;

interface StorageFork {
  fiber: Fiber;
  key: string;
  storage: Storage;
  parent: StorageFork | null;
}

let _forks: AsyncContext<StorageFork> | null = null;
let _forksAdapter: AsyncContextAdapter | null = null;
/** The storage a thread's root fiber starts with (`thread_create_core`, `vendor/ruby/v3.3.11/thread.c:817`). */
const _inheritedStorage = new WeakMap<Thread, Storage | null>();

/**
 * `rb_fiber_inherit_storage` (`vendor/ruby/v3.3.11/cont.c:2332`), which
 * `thread_create_core` calls: a new thread's root fiber starts with a copy of
 * the creating fiber's storage.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbFiberInheritStorage(thread: Thread): void {
  const storage = Fiber.current().storage();
  if (storage !== null) _inheritedStorage.set(thread, storage);
}

function currentSlot(): AsyncContext<Fiber> {
  const adapter = getAsyncContext();
  if (!_current || _adapter !== adapter) {
    _adapter = adapter;
    _current = adapter.create<Fiber>();
  }
  return _current;
}

interface Transfer {
  promise: Promise<unknown>;
  resolve(value: unknown): void;
  reject(error: unknown): void;
}

function newTransfer(): Transfer {
  let resolve!: (value: unknown) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * @noRailsEquivalent PERMANENT — Ruby core `Fiber` (`vendor/ruby/v3.3.11/cont.c:3530`).
 */
export class Fiber<R = unknown> {
  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Fiber.current` (`vendor/ruby/v3.3.11/cont.c:3534`).
   */
  static current(): Fiber {
    const thread = Thread.current();
    const fiber = currentSlot().getStore();
    if (fiber && fiber.#thread === thread) return fiber;
    let root = _roots.get(thread);
    if (!root) {
      const storage = _inheritedStorage.get(thread) ?? null;
      _roots.set(thread, (root = new Fiber<unknown>(() => undefined, { storage })));
      root.#status = "resumed";
    }
    return root;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Fiber.[]` (`vendor/ruby/v3.3.11/cont.c:2249`).
   */
  static get<T = unknown>(key: string): T | null {
    const fiber = Fiber.current();
    const storage = fiber._forkedStorage(key) ?? fiber.#storage;
    return (storage?.get(key) ?? null) as T | null;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Fiber.[]=` (`vendor/ruby/v3.3.11/cont.c:2270`).
   */
  static set<T>(key: string, value: T): T {
    const fiber = Fiber.current();
    const storage = fiber._forkedStorage(key) ?? (fiber.#storage ??= new Map());
    if (value == null) storage.delete(key);
    else storage.set(key, value);
    return value;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private static _forks(): AsyncContext<StorageFork> {
    const adapter = getAsyncContext();
    if (!_forks || _forksAdapter !== adapter) {
      _forksAdapter = adapter;
      _forks = adapter.create<StorageFork>();
    }
    return _forks;
  }

  /** @noRailsEquivalent PERMANENT */
  static fork<T>(key: string, block: () => T): T {
    const fiber = Fiber.current();
    const value = Fiber.get(key);
    const storage: Storage = new Map(value == null ? [] : [[key, value]]);
    return Fiber._forks().run(
      { fiber, key, storage, parent: Fiber._forks().getStore() ?? null },
      block,
    );
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Fiber.yield` (`vendor/ruby/v3.3.11/cont.c:3263`).
   *
   * A JS body cannot be switched away from, so the fiber's body suspends by
   * awaiting the returned promise, which the next `resume` settles. The
   * argument is what the suspended `resume` answers (`rb_fiber_yield`,
   * `cont.c:3193`).
   */
  static yield(value?: unknown): Promise<void> {
    const fiber = Fiber.current();
    const transfer = fiber.#transfer;
    if (transfer === null) {
      throw new FiberError("attempt to yield on a not resumed fiber");
    }
    fiber.#status = "suspended";
    fiber.#transfer = null;
    return new Promise<void>((resolve, reject) => {
      fiber.#continue = { resolve, reject };
      transfer.resolve(value);
    });
  }

  readonly #thread: Thread = Thread.current();
  readonly #block: () => R;
  #storage: Storage | null;
  #status: "created" | "resumed" | "suspended" | "terminated" = "created";
  #running = false;
  #transfer: Transfer | null = null;
  #continue: { resolve(): void; reject(error: unknown): void } | null = null;

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Fiber.new` (`vendor/ruby/v3.3.11/cont.c:3539`):
   * without `storage`, the fiber starts with a copy of the creating fiber's
   * (`fiber_initialize`, `cont.c:2284-2297`).
   */
  constructor(block: () => R, { storage }: { storage?: Map<string, unknown> | null } = {}) {
    this.#block = block;
    this.#storage = storage === undefined ? Fiber.current().storage() : storage;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _forkedStorage(key: string): Storage | null {
    for (let fork = Fiber._forks().getStore() ?? null; fork; fork = fork.parent) {
      if (fork.fiber === this && fork.key === key) return fork.storage;
    }
    return null;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Fiber#storage` (`vendor/ruby/v3.3.11/cont.c:2162`),
   * a copy of the fiber's storage, or nil while it has none.
   */
  storage(): Map<string, unknown> | null {
    if (this !== Fiber.current()) {
      throw new ArgumentError("Fiber storage can only be accessed from the Fiber it belongs to");
    }
    const innermost = Fiber._forks().getStore() ?? null;
    if (this.#storage === null && innermost === null) return null;
    const storage: Storage = new Map(this.#storage);
    const forked = new Set<string>();
    for (let fork: StorageFork | null = innermost; fork; fork = fork.parent) {
      if (fork.fiber !== this || forked.has(fork.key)) continue;
      forked.add(fork.key);
      if (fork.storage.has(fork.key)) storage.set(fork.key, fork.storage.get(fork.key));
      else storage.delete(fork.key);
    }
    return this.#storage === null && forked.size === 0 ? null : storage;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Fiber#resume` (`vendor/ruby/v3.3.11/cont.c:3543`).
   *
   * Resuming an async body whose segment is still in flight returns that
   * segment's promise instead of raising `fiber_resume_kw`'s double-resume
   * error (`cont.c:2986-2987`). A Ruby resumer is blocked until the fiber
   * yields or terminates, so a second outside resume cannot happen there; a JS
   * resumer is not blocked, and the later caller waits exactly as Ruby's first
   * one would, receiving the segment's value or its error. A resume re-entered
   * while the body is still running synchronously keeps Ruby's error.
   */
  resume(): R {
    if (this.#status === "terminated") {
      throw new FiberError("attempt to resume a terminated fiber");
    } else if (this === Fiber.current()) {
      throw new FiberError("attempt to resume the current fiber");
    } else if (this.#status === "resumed") {
      if (this.#transfer !== null && !this.#running) return this.#transfer.promise as R;
      throw new FiberError("attempt to resume a resumed fiber (double resume)");
    }
    if (this.#thread !== Thread.current()) {
      throw new FiberError("fiber called across threads");
    }

    const transfer = (this.#transfer = newTransfer());
    if (this.#status === "suspended") {
      this.#status = "resumed";
      const resume = this.#continue!;
      this.#continue = null;
      resume.resolve();
      return transfer.promise as R;
    }

    this.#status = "resumed";
    let value: R;
    this.#running = true;
    try {
      value = currentSlot().run(this, this.#block);
    } catch (error) {
      this.#status = "terminated";
      this.#transfer = null;
      throw error;
    } finally {
      this.#running = false;
    }
    if (value && typeof (value as unknown as PromiseLike<unknown>).then === "function") {
      const terminate = (settle: (current: Transfer) => void) => {
        this.#status = "terminated";
        const current = this.#transfer;
        this.#transfer = null;
        if (current !== null) settle(current);
      };
      (value as unknown as PromiseLike<unknown>).then(
        (result) => terminate((current) => current.resolve(result)),
        (error) => terminate((current) => current.reject(error)),
      );
      return transfer.promise as R;
    }
    this.#status = "terminated";
    this.#transfer = null;
    return value;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Fiber#raise` (`vendor/ruby/v3.3.11/cont.c:3269-3291`).
   *
   * A suspended fiber is resumed with `exception` raised at its `Fiber.yield`
   * (`fiber_transfer_kw` / `fiber_resume_kw` with an exception). Any other
   * fiber takes `fiber_resume_kw` (`cont.c:2972-2985`): an unborn one raises
   * `FiberError`, and a terminated or resumed one raises `#resume`'s errors.
   * `resuming_fiber` has no arm: a JS fiber resumes no
   * nested fiber it could forward to.
   */
  raise(exception: Error | (new (message?: string) => Error), message?: string): R {
    if (typeof exception === "function") exception = new exception(message);
    if (this === Fiber.current()) {
      throw exception;
    } else if (this.#status !== "suspended") {
      if (this.#status === "created") {
        throw new FiberError("cannot raise exception on unborn fiber");
      }
      return this.resume();
    }
    if (this.#thread !== Thread.current()) {
      throw new FiberError("fiber called across threads");
    }
    const transfer = (this.#transfer = newTransfer());
    this.#status = "resumed";
    const fail = this.#continue!;
    this.#continue = null;
    fail.reject(exception);
    return transfer.promise as R;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Fiber#alive?` (`vendor/ruby/v3.3.11/cont.c:3551`).
   */
  isAlive(): boolean {
    return this.#status !== "terminated";
  }
}
