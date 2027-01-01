import { describe, expect, it } from "vitest";
import { Fiber } from "../lib/fiber.js";
import { ConditionVariable, Mutex } from "../lib/mutex.js";
import { ThreadError } from "../lib/thread-error.js";
import { Thread } from "../lib/thread.js";

describe("Mutex", () => {
  it("queues distinct flows so only one holds the lock at a time", async () => {
    const mutex = new Mutex();
    const order: string[] = [];

    const first = mutex.synchronize(async () => {
      order.push("a-in");
      await new Promise((resolve) => setTimeout(resolve, 10));
      order.push("a-out");
    });
    const second = mutex.synchronize(async () => {
      order.push("b-in");
      order.push("b-out");
    });

    await Promise.all([first, second]);

    expect(order).toEqual(["a-in", "a-out", "b-in", "b-out"]);
  });

  it("raises ThreadError on recursive locking", async () => {
    const mutex = new Mutex();

    await expect(
      mutex.synchronize(async () => {
        await mutex.synchronize(async () => "unreachable");
      }),
    ).rejects.toThrow("deadlock; recursive locking");
  });

  it("makes a Thread started by the block wait for the mutex", async () => {
    const mutex = new Mutex();
    const order: string[] = [];
    let thread!: Thread;
    await mutex.synchronize(async () => {
      thread = new Thread(async () => await mutex.synchronize(() => order.push("thread")));
      await Promise.resolve();
      order.push("block");
    });
    await thread.join();
    expect(order).toEqual(["block", "thread"]);
  });

  it("reports a Thread waiting for the mutex as asleep", async () => {
    const mutex = new Mutex();
    await mutex.lock();
    const synchronizing = new Thread(async () => await mutex.synchronize(() => null));
    const locking = new Thread(async () => {
      await mutex.lock();
      const { status } = Thread.current();
      mutex.unlock();
      return status;
    });
    await Thread.pass();
    expect([synchronizing.status, locking.status]).toEqual(["sleep", "sleep"]);
    mutex.unlock();
    expect(await locking.value()).toBe("run");
    await synchronizing.join();
  });

  it("raises ThreadError on recursive locking in a lazy block and in its frame", async () => {
    const mutex = new Mutex();
    const lock = () => mutex.synchronize(() => null);
    expect(() => mutex.synchronize(lock, true)).toThrow(ThreadError);

    const framed = mutex.synchronize(async (frame) => {
      await Promise.resolve();
      await frame(async () => {
        await Promise.resolve();
        await lock();
      });
    }, true);
    const waiting = mutex.synchronize(lock, true);
    await expect(framed).rejects.toThrow(ThreadError);
    await expect(waiting).rejects.toThrow("deadlock; recursive locking");
    expect(mutex.isLocked()).toBe(false);
  });

  it("releases the lock after a raise inside the block", async () => {
    const mutex = new Mutex();

    await expect(
      mutex.synchronize(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(await mutex.synchronize(async () => "ok")).toBe("ok");
  });

  it("try_lock fails while held and synchronize waits for unlock", async () => {
    const mutex = new Mutex();
    const order: string[] = [];

    expect(mutex.tryLock()).toBe(true);
    expect(mutex.tryLock()).toBe(false);
    const waiting = mutex.synchronize(() => order.push("sync"));
    await Promise.resolve();
    expect(order).toEqual([]);
    mutex.unlock();
    await waiting;

    expect(order).toEqual(["sync"]);
    expect(mutex.tryLock()).toBe(true);
    mutex.unlock();
  });

  it("unlock raises ThreadError when not locked", () => {
    expect(() => new Mutex().unlock()).toThrow("Attempt to unlock a mutex which is not locked");
  });

  it("unlock raises ThreadError when locked by another fiber", () => {
    const mutex = new Mutex();
    expect(mutex.tryLock()).toBe(true);

    expect(() => new Fiber(() => mutex.unlock()).resume()).toThrow(
      "Attempt to unlock a mutex which is locked by another thread/fiber",
    );
    mutex.unlock();
  });

  it("runs an uncontended block before synchronize returns and releases a plain answer at once", () => {
    const mutex = new Mutex();
    const order: string[] = [];

    expect(mutex.synchronize(() => order.push("a"))).toBe(1);
    expect(mutex.synchronize(() => order.push("b"))).toBe(2);

    expect(order).toEqual(["a", "b"]);
    expect(mutex.tryLock()).toBe(true);
    mutex.unlock();
  });

  it("raises a plain block's error from synchronize and releases the lock", () => {
    const mutex = new Mutex();

    expect(() =>
      mutex.synchronize(() => {
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(mutex.synchronize(() => "ok")).toBe("ok");
  });

  it("holds the lock until a block's promise settles", async () => {
    const mutex = new Mutex();
    const order: string[] = [];

    const first = mutex.synchronize(async () => {
      order.push("a-in");
      await Promise.resolve();
      order.push("a-out");
    });
    expect(order).toEqual(["a-in"]);
    expect(mutex.tryLock()).toBe(false);
    const second = mutex.synchronize(() => order.push("b"));
    expect(second).toBeInstanceOf(Promise);

    await Promise.all([first, second]);

    expect(order).toEqual(["a-in", "a-out", "b"]);
    expect(mutex.tryLock()).toBe(true);
    mutex.unlock();
  });

  it("holds the lock until a block's thenable settles", async () => {
    const mutex = new Mutex();
    let settle!: (value: string) => void;
    const thenable: PromiseLike<string> = {
      then: (onfulfilled, onrejected) =>
        new Promise<string>((resolve) => {
          settle = resolve;
        }).then(onfulfilled, onrejected),
    };

    const held = mutex.synchronize(() => thenable);
    expect(mutex.tryLock()).toBe(false);
    await Promise.resolve();
    settle("done");

    expect(await held).toBe("done");
    expect(mutex.tryLock()).toBe(true);
    mutex.unlock();
  });

  it("releases the lock when reading a block's then raises", () => {
    const mutex = new Mutex();
    const answer = {
      get then(): never {
        throw new Error("boom");
      },
    };

    expect(() => mutex.synchronize(() => answer)).toThrow("boom");
    expect(mutex.synchronize(() => "ok")).toBe("ok");
  });

  it("a condition variable wait gives the mutex up and keeps the synchronize hold", async () => {
    const mutex = new Mutex();
    const resource = new ConditionVariable();
    const order: string[] = [];
    const waiter = new Thread(() =>
      mutex.synchronize(async () => {
        order.push("wait");
        order.push(`woken ${await resource.wait(mutex)}`);
      }),
    );
    while (waiter.status === "run") await Thread.pass();
    await mutex.synchronize(() => {
      order.push("signal");
      resource.signal();
    });
    await waiter.join();
    expect(order).toEqual(["wait", "signal", "woken 0"]);
    expect(mutex.tryLock()).toBe(true);
    mutex.unlock();
  });

  it("a condition variable wait answers after its timeout", async () => {
    const mutex = new Mutex();
    const resource = new ConditionVariable();
    expect(await mutex.synchronize(() => resource.wait(mutex, 0.01))).toBeNull();
    expect(mutex.tryLock()).toBe(true);
    mutex.unlock();
  });

  it("sleep gives the mutex up, keeps the synchronize hold and answers a wakeup", async () => {
    const mutex = new Mutex();
    const order: string[] = [];
    const sleeper = new Thread(() =>
      mutex.synchronize(async () => {
        order.push("sleep");
        order.push(`woken ${await mutex.sleep(60)}`);
      }),
    );
    while (sleeper.status === "run") await Thread.pass();
    await mutex.synchronize(async () => {
      sleeper.wakeup();
      await Thread.pass();
      order.push("held");
    });
    await sleeper.join();
    expect(order).toEqual(["sleep", "held", "woken 0"]);
    expect(mutex.tryLock()).toBe(true);
    mutex.unlock();
  });

  it("sleep answers nil when its timeout passes", async () => {
    const mutex = new Mutex();
    expect(await mutex.synchronize(() => mutex.sleep(0.01))).toBeNull();
    expect(mutex.tryLock()).toBe(true);
    mutex.unlock();
  });

  it("sleep rejects a negative timeout while it still holds the mutex", async () => {
    const mutex = new Mutex();
    await mutex.synchronize(async () => {
      await expect(mutex.sleep(-1)).rejects.toThrow("time interval must not be negative");
      expect(mutex.tryLock()).toBe(false);
    });
  });

  it("sleep raises an interrupt that arrives while it waits for the mutex", async () => {
    const mutex = new Mutex();
    const sleeper = new Thread(() => mutex.synchronize(() => mutex.sleep(60)));
    while (sleeper.status === "run") await Thread.pass();
    await mutex.synchronize(async () => {
      sleeper.wakeup();
      await Thread.pass();
      sleeper.raise("interrupted");
    });
    await expect(sleeper.value()).rejects.toThrow("interrupted");
    expect(mutex.tryLock()).toBe(true);
  });

  it("raises when another fiber of the same thread locks it inside the block", async () => {
    const mutex = new Mutex();
    await expect(
      mutex.synchronize(async () => {
        await Promise.resolve();
        await new Fiber(async () => await mutex.synchronize(() => {})).resume();
      }),
    ).rejects.toThrow(
      new ThreadError("deadlock; lock already owned by another fiber belonging to the same thread"),
    );
    expect(mutex.tryLock()).toBe(true);
    mutex.unlock();
  });
});
