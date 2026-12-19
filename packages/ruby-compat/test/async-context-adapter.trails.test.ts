import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { asyncContextAdapterConfig, getAsyncContext } from "../lib/async-context-adapter.js";
import { Monitor, MonitorConditionVariable, newCond } from "../lib/monitor.js";
import { Mutex } from "../lib/mutex.js";
import { Queue, SizedQueue } from "../lib/queue.js";
import { Thread } from "../lib/thread.js";
import { ThreadPoolExecutor } from "../lib/thread-pool-executor.js";

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

describe("fallback AsyncContextAdapter", () => {
  afterEach(() => {
    asyncContextAdapterConfig.adapter = null;
    delete (globalThis as { AsyncContext?: unknown }).AsyncContext;
  });

  describe("with TC39 AsyncContext", () => {
    beforeEach(() => {
      const host = getAsyncContext();
      class Variable<T> {
        #ctx = host.create<T>();
        get(): T | undefined {
          return this.#ctx.getStore();
        }
        run<R>(value: T, fn: () => R): R {
          return this.#ctx.run(value, fn);
        }
      }
      (globalThis as { AsyncContext?: unknown }).AsyncContext = { Variable };
      asyncContextAdapterConfig.adapter = "fallback";
    });

    it("overlapping async scopes each see their own store", async () => {
      const ctx = getAsyncContext().create<string>();
      const seen: Array<[string, string | undefined]> = [];
      const flow = (name: string) =>
        ctx.run(name, async () => {
          await tick();
          seen.push([name, ctx.getStore()]);
          await tick(5);
          seen.push([name, ctx.getStore()]);
        });
      await Promise.all([flow("a"), flow("b")]);
      for (const [name, store] of seen) expect(store).toBe(name);
    });

    it("a timer sees its scope's store on every tick after a later scope opens", async () => {
      const ctx = getAsyncContext().create<string>();
      const ticks: Array<string | undefined> = [];
      let stop!: () => void;
      const reaper = ctx.run("reaper", () => {
        const timer = setInterval(() => ticks.push(ctx.getStore()), 1);
        return new Promise<void>((resolve) => {
          stop = () => {
            clearInterval(timer);
            resolve();
          };
        });
      });
      await ctx.run("later", () => tick(10));
      stop();
      await reaper;
      expect(ticks.length).toBeGreaterThan(0);
      expect(ticks.every((store) => store === "reaper")).toBe(true);
    });
  });

  describe("without AsyncContext", () => {
    beforeEach(() => {
      asyncContextAdapterConfig.adapter = "fallback";
    });

    it("refuses overlapping async scopes rather than sharing one store", async () => {
      const ctx = getAsyncContext().create<string>();
      const a = ctx.run("a", () => tick(1));
      const b = ctx.run("b", () => tick(20));
      await expect(a).rejects.toThrow(/Overlapping async context scopes/);
      await expect(b).rejects.toThrow(/Overlapping async context scopes/);
      expect(ctx.getStore()).toBeUndefined();
    });

    it("keeps nested async scopes working", async () => {
      const ctx = getAsyncContext().create<string>();
      await ctx.run("outer", async () => {
        await ctx.run("inner", async () => {
          await tick();
          expect(ctx.getStore()).toBe("inner");
        });
        expect(ctx.getStore()).toBe("outer");
      });
      expect(ctx.getStore()).toBeUndefined();
    });

    it("a forked async flow does not leak its store into the caller", async () => {
      const adapter = getAsyncContext();
      const ctx = adapter.create<string>();
      let forked!: Promise<unknown>;
      await ctx.run("request", async () => {
        forked = adapter.fork!(() => ctx.run("thread", () => tick(5)));
        expect(ctx.getStore()).toBe("request");
        await tick(10);
        expect(ctx.getStore()).toBe("request");
      });
      await forked;
      expect(ctx.getStore()).toBeUndefined();
    });

    it("runs turns one at a time, each with the stores it was requested with", async () => {
      const adapter = getAsyncContext();
      const ctx = adapter.create<string>();
      const idle = adapter.snapshot!();
      const job = ctx.run("job", () => adapter.snapshot!());
      const seen: Array<[string, string | undefined]> = [];
      const flow = (name: string, seat: unknown) =>
        adapter.turn!(seat, async () => {
          seen.push([name, ctx.getStore()]);
          await ctx.run(`${name}-inner`, () => tick(5));
          seen.push([name, ctx.getStore()]);
        });
      await Promise.all([flow("request", idle), flow("job", job)]);
      expect(seen).toEqual([
        ["request", undefined],
        ["request", undefined],
        ["job", "job"],
        ["job", "job"],
      ]);
      expect(ctx.getStore()).toBeUndefined();
    });

    it("Thread.new inside a scope leaves the caller's Thread.current seated", async () => {
      const ctx = getAsyncContext().create<string>();
      await ctx.run("request", async () => {
        const thread = new Thread(() => tick(5));
        expect(Thread.current()).toBe(Thread.main);
        expect(ctx.getStore()).toBe("request");
        await thread.join();
      });
    });

    it("a pool task waits for the request's turn and runs on its own thread", async () => {
      const adapter = getAsyncContext();
      const pool = new ThreadPoolExecutor({ minThreads: 0, maxThreads: 1, maxQueue: 0 });
      const order: string[] = [];
      let taskThread: unknown;
      let done!: () => void;
      const finished = new Promise<void>((resolve) => (done = resolve));
      await adapter.turn!(undefined, async () => {
        pool.post(async () => {
          order.push("task");
          await tick();
          taskThread = Thread.current();
          done();
        });
        await tick(5);
        order.push("request");
        expect(Thread.current()).toBe(Thread.main);
      });
      await finished;
      expect(order).toEqual(["request", "task"]);
      expect(taskThread).not.toBe(Thread.main);
      pool.shutdown();
    });

    it("a turn waits on a pool task handed to the idle worker an earlier turn started", async () => {
      const adapter = getAsyncContext();
      const pool = new ThreadPoolExecutor({
        minThreads: 0,
        maxThreads: 1,
        maxQueue: 0,
        idletime: 60,
      });
      const queue = new Queue<string>();
      const request = (name: string) =>
        adapter.turn!(undefined, async () => {
          pool.post(() => queue.push(name));
          return await queue.pop();
        });
      expect(await request("first")).toBe("first");
      expect(await request("second")).toBe("second");
      pool.shutdown();
    });

    it("a turn waits on its own pool task while a task posted outside it is handed over", async () => {
      const adapter = getAsyncContext();
      const pool = new ThreadPoolExecutor({ minThreads: 0, maxThreads: 5, maxQueue: 0 });
      const queue = new Queue<string>();
      const request = adapter.turn!(undefined, async () => {
        pool.post(() => queue.push("task"));
        return await queue.pop();
      });
      pool.post(() => null);
      expect(await request).toBe("task");
      pool.shutdown();
    });

    it("a turn that joins a thread waiting on a turn behind it runs that turn nested", async () => {
      const adapter = getAsyncContext();
      const ctx = adapter.create<string>();
      const order: string[] = [];
      await adapter.turn!(undefined, async () => {
        const worker = ctx.run("task", () => {
          const seat = adapter.snapshot!();
          return new Thread(() =>
            adapter.turn!(seat, async () => {
              await tick();
              order.push(`task:${ctx.getStore()}`);
            }),
          );
        });
        await worker.join();
        order.push("request");
      });
      expect(order).toEqual(["task:task", "request"]);
    });

    it("a turn that reads the value of a thread waiting on a turn behind it runs that turn nested", async () => {
      const adapter = getAsyncContext();
      const result = await adapter.turn!(undefined, async () => {
        const seat = adapter.snapshot!();
        const worker = new Thread(() => adapter.turn!(seat, async () => "task"));
        return await worker.value();
      });
      expect(result).toBe("task");
    });

    it("a turn's queued children run one at a time and hand the turn back its own store", async () => {
      const adapter = getAsyncContext();
      const ctx = adapter.create<string>();
      const seen: Array<string | undefined> = [];
      await ctx.run("request", () =>
        adapter.turn!(adapter.snapshot!(), async () => {
          await tick();
          const spawn = (name: string) => {
            const seat = ctx.run(name, () => adapter.snapshot!());
            return new Thread(() =>
              adapter.turn!(seat, async () => {
                seen.push(`${name}:${ctx.getStore()}`);
                await tick(3);
                seen.push(`${name}:${ctx.getStore()}`);
              }),
            );
          };
          const [a, b] = [spawn("a"), spawn("b")];
          await Promise.all([a.join(), b.join()]);
          seen.push(ctx.getStore());
        }),
      );
      expect(seen).toEqual(["a:a", "a:a", "b:b", "b:b", "request"]);
    });

    it("a turn pops from a queue that a queued child turn pushes to", async () => {
      const adapter = getAsyncContext();
      const queue = new Queue<string>();
      const result = await adapter.turn!(undefined, async () => {
        const seat = adapter.snapshot!();
        new Thread(() => adapter.turn!(seat, async () => queue.push("task")));
        return await queue.pop();
      });
      expect(result).toBe("task");
    });

    it("a turn locks a mutex that a queued child turn has its holder release", async () => {
      const adapter = getAsyncContext();
      const mutex = new Mutex();
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      const holder = new Thread(() => mutex.synchronize(() => released));
      await tick();
      await adapter.turn!(undefined, async () => {
        const seat = adapter.snapshot!();
        new Thread(() => adapter.turn!(seat, async () => release()));
        await mutex.lock();
        mutex.unlock();
      });
      await holder.join();
    });

    it("a turn synchronizes on a mutex that a queued child turn has its holder release", async () => {
      const adapter = getAsyncContext();
      const mutex = new Mutex();
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      const holder = new Thread(() => mutex.synchronize(() => released));
      await tick();
      const result = await adapter.turn!(undefined, async () => {
        const seat = adapter.snapshot!();
        new Thread(() => adapter.turn!(seat, async () => release()));
        return await mutex.synchronize(() => "locked");
      });
      expect(result).toBe("locked");
      await holder.join();
    });

    it("a turn pushes to a full sized queue that a queued child turn pops from", async () => {
      const adapter = getAsyncContext();
      const queue = new SizedQueue<string>(1);
      await queue.push("first");
      const popped = await adapter.turn!(undefined, async () => {
        const seat = adapter.snapshot!();
        let value: unknown;
        new Thread(() => adapter.turn!(seat, async () => (value = await queue.pop())));
        await queue.push("second");
        return value;
      });
      expect(popped).toBe("first");
    });

    it("a turn enters a monitor that a queued child turn has its holder exit", async () => {
      const adapter = getAsyncContext();
      const monitor = new Monitor();
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      const holder = new Thread(() => monitor.synchronize(() => released));
      await tick();
      const result = await adapter.turn!(undefined, async () => {
        const seat = adapter.snapshot!();
        new Thread(() => adapter.turn!(seat, async () => release()));
        return await monitor.synchronize(() => "entered");
      });
      expect(result).toBe("entered");
      await holder.join();
    });

    it("a turn waits on a monitor condition that a queued child turn signals", async () => {
      const adapter = getAsyncContext();
      const monitor = new Monitor();
      const cond: MonitorConditionVariable = newCond.call(monitor);
      let ready = false;
      await adapter.turn!(undefined, async () => {
        const seat = adapter.snapshot!();
        new Thread(() =>
          adapter.turn!(seat, () =>
            monitor.synchronize(() => {
              ready = true;
              cond.broadcast();
            }),
          ),
        );
        await monitor.synchronize(() => cond.waitWhile(() => !ready));
      });
      expect(ready).toBe(true);
    });

    it("Thread#value inside a turn raises what the thread died of", async () => {
      const adapter = getAsyncContext();
      await adapter.turn!(undefined, async () => {
        const seat = adapter.snapshot!();
        const worker = new Thread(() =>
          adapter.turn!(seat, async () => {
            throw new Error("boom");
          }),
        );
        worker.reportOnException = false;
        await expect(worker.value()).rejects.toThrow("boom");
      });
    });
  });
});
