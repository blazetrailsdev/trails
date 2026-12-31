import { ArgumentError } from "./argument-error.js";
import { getAsyncContext } from "./async-context-adapter.js";
import { ClosedQueueError } from "./closed-queue-error.js";
import { Thread } from "./thread.js";
import { ThreadError } from "./thread-error.js";

interface QueueData<T> {
  que: T[];
  waitq: Array<() => void>;
  max: number;
  pushq: Array<() => void>;
  closed: boolean;
}

const QUEUE_DATA = new WeakMap<object, QueueData<unknown>>();

function queuePtr<T>(self: object): QueueData<T> {
  return QUEUE_DATA.get(self) as QueueData<T>;
}

function queueSleep(waitq: Array<() => void>, end: number | null): PromiseLike<void> {
  const sleep = Thread.blockingRegion<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ubf = () => {
      clearTimeout(timer);
      const i = waitq.indexOf(resolve);
      if (i !== -1) waitq.splice(i, 1);
    };
    waitq.push(resolve);
    if (end != null) {
      timer = setTimeout(() => {
        ubf();
        resolve();
      }, end - Date.now());
    }
    return ubf;
  });
  const adapter = getAsyncContext();
  return adapter.blocking ? adapter.blocking(sleep) : sleep;
}

function wakeupOne(waitq: Array<() => void>): void {
  waitq.shift()?.();
}

function queueDoPush<T>(self: Queue<T>, q: QueueData<T>, obj: T): Queue<T> {
  if (q.closed) {
    throw new ClosedQueueError("queue closed");
  }
  q.que.push(obj);
  wakeupOne(q.waitq);
  return self;
}

function queueDoPop<T>(
  q: QueueData<T>,
  shouldBlock: boolean,
  timeout: number | null = null,
): T | null | Promise<T | null> {
  if (q.que.length === 0) {
    if (!shouldBlock) {
      throw new ThreadError("queue empty");
    }

    if (timeout === 0) {
      return null;
    }

    if (q.closed) return null;

    const end = timeout == null ? null : Date.now() + timeout * 1000;
    const th = Thread.current();
    return (async () => {
      while (q.que.length === 0) {
        if (q.closed) return null;
        await queueSleep(q.waitq, end);
        if (!th.isAlive()) {
          if (q.que.length > 0) wakeupOne(q.waitq);
          await new Promise<never>(() => {});
        }
        if (end != null && Date.now() >= end) break;
      }

      return q.que.shift() ?? null;
    })();
  }

  return q.que.shift()!;
}

/**
 * `vendor/ruby/v3.3.11/thread_sync.c:1677` `rb_cQueue`, `Thread::Queue`. A thread
 * blocked in `pop` sleeps until a `push` wakes it; here `pop` is a promise that
 * the waking `push` resolves. Only the members trails calls are ported
 * (`packages/ruby-compat/README.md` rule 1): there is no `num_waiting` or
 * `SizedQueue#max=`. A thread killed while it
 * waits in `pop` never resumes, as MRI interrupts it in its sleep.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Thread::Queue`
 * (`vendor/ruby/v3.3.11/thread_sync.c:1677`).
 */
export class Queue<T = unknown> {
  constructor() {
    QUEUE_DATA.set(this, { que: [], waitq: [], max: Infinity, pushq: [], closed: false });
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1068` `rb_queue_push`. It never blocks, so
   * the object is enqueued before this returns.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::Queue#push`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1068`).
   */
  push(this: SizedQueue<T>, obj: T): this | Promise<this>;
  push(obj: T): this;
  push(obj: T): this | Promise<this> {
    return queueDoPush(this, queuePtr<T>(this), obj) as this;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1162` `rb_queue_pop`
   * (`vendor/ruby/v3.3.11/thread_sync.rb:14`). The blocking form answers a promise of
   * the next object where Ruby's sleeps; `nonBlock` answers it at once or
   * raises `ThreadError` "queue empty". With `timeout:` (seconds) the promise
   * answers `null` once that much time has passed with nothing pushed.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::Queue#pop`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1162`).
   */
  pop(nonBlock?: false): Promise<T>;
  pop(nonBlock: false, options: { timeout: number | null }): Promise<T | null>;
  pop(nonBlock: true): T;
  pop(
    nonBlock: boolean = false,
    { timeout = null }: { timeout?: number | null } = {},
  ): T | null | Promise<T | null> {
    if (nonBlock && timeout != null) {
      throw new ArgumentError("can't set a timeout if non_block is enabled");
    }
    const retval = queueDoPop(queuePtr<T>(this), !nonBlock, timeout);
    return nonBlock ? retval : Promise.resolve(retval);
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1205` `rb_queue_length`, also `SizedQueue#length`
   * (`:1428`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::Queue#length`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1205`).
   */
  get length(): number {
    return queuePtr<T>(this).que.length;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1175` `rb_queue_empty_p`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::Queue#empty?`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1175`).
   */
  isEmpty(): boolean {
    return queuePtr<T>(this).que.length === 0;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1031` `rb_queue_close`: a blocked `pop`
   * on the drained queue answers `null`, as `queue_closed_result` (`:904`) does.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::Queue#close`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1031`).
   */
  close(): this {
    const q = queuePtr<T>(this);

    if (!q.closed) {
      q.closed = true;

      while (q.waitq.length > 0) wakeupOne(q.waitq);
    }

    return this;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::Queue#closed?`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1052`).
   */
  isClosed(): boolean {
    return queuePtr<T>(this).closed;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1187` `rb_queue_clear`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::Queue#clear`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1187`).
   */
  clear(): this {
    queuePtr<T>(this).que.length = 0;
    return this;
  }
}

/**
 * `vendor/ruby/v3.3.11/thread_sync.c:1696` `rb_cSizedQueue`, `Thread::SizedQueue`.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Thread::SizedQueue`
 * (`vendor/ruby/v3.3.11/thread_sync.c:1696`).
 */
export class SizedQueue<T = unknown> extends Queue<T> {
  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1257` `rb_szqueue_initialize`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::SizedQueue#initialize`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1257`).
   */
  constructor(vmax: number) {
    super();
    const max = vmax;
    if (max <= 0) {
      throw new ArgumentError("queue size must be positive");
    }

    queuePtr<T>(this).max = max;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1307` `rb_szqueue_max_get`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::SizedQueue#max`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1307`).
   */
  get max(): number {
    return queuePtr<T>(this).max;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1338` `rb_szqueue_push`: while the queue
   * holds `max` objects the pusher sleeps on the push queue until a `pop` wakes
   * it, and the woken pusher then enqueues its object. A Ruby pusher runs as
   * soon as it is woken and blocks its own thread, so its next push cannot
   * overtake it. A JS caller may leave the promise pending and push again, and
   * a woken promise resumes only on a later microtask, so here the object waits
   * on the push queue with its pusher and the wakeup enqueues it; a push also
   * waits while any pusher is asleep (`num_waiting_push`), keeping arrival
   * order. A push that finds room never sleeps, so it answers the queue itself
   * and not a promise.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::SizedQueue#push`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1338`).
   */
  override push(this: SizedQueue<T>, object: T): this | Promise<this>;
  override push(object: T): never;
  override push(object: T): this | Promise<this> {
    const sq = queuePtr<T>(this);

    if (sq.que.length >= sq.max || sq.pushq.length > 0) {
      const pushed = new Promise<this>((resolve, reject) => {
        sq.pushq.push(() => {
          try {
            queueDoPush(this, sq, object);
            resolve(this);
          } catch (e) {
            reject(e);
          }
        });
      });
      const adapter = getAsyncContext();
      return Promise.resolve(adapter.blocking ? adapter.blocking(pushed) : pushed);
    }

    return queueDoPush(this, sq, object) as this;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1288` `rb_szqueue_close`, which also wakes
   * every sleeping pusher; each raises `ClosedQueueError`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::SizedQueue#close`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1288`).
   */
  override close(): this {
    const sq = queuePtr<T>(this);

    if (!sq.closed) {
      super.close();
      while (sq.pushq.length > 0) wakeupOne(sq.pushq);
    }

    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1397` `rb_szqueue_pop`.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::SizedQueue#pop`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1397`).
   */
  override pop(nonBlock?: false): Promise<T>;
  override pop(nonBlock: true): T;
  override pop(nonBlock: boolean = false): T | Promise<T> {
    return nonBlock ? szqueueDoPop(this, false) : Promise.resolve(szqueueDoPop(this, true));
  }

  /**
   * `vendor/ruby/v3.3.11/thread_sync.c:1409` `rb_szqueue_clear`, which wakes every
   * sleeping pusher; each woken pusher whose object no longer fits sleeps again,
   * so only as many as fit are woken here.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread::SizedQueue#clear`
   * (`vendor/ruby/v3.3.11/thread_sync.c:1409`).
   */
  override clear(): this {
    const sq = queuePtr<T>(this);
    sq.que.length = 0;
    while (sq.pushq.length > 0 && sq.que.length < sq.max) {
      wakeupOne(sq.pushq);
    }
    return this;
  }
}

function szqueueDoPop<T>(self: SizedQueue<T>, shouldBlock: boolean): T | Promise<T> {
  const sq = queuePtr<T>(self);
  const wakeup = (retval: T): T => {
    if (sq.que.length < sq.max) {
      wakeupOne(sq.pushq);
    }

    return retval;
  };
  const retval = queueDoPop(sq, shouldBlock) as T | Promise<T>;
  return retval instanceof Promise ? retval.then(wakeup) : wakeup(retval);
}
