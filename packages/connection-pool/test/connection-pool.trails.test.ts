import {
  asyncContextAdapterConfig,
  getAsyncContext,
  registerAsyncContextAdapter,
} from "@blazetrails/ruby-compat/async-context-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { rbFSleep, Thread } from "@blazetrails/ruby-compat/thread";
import { describe, expect, it, vi } from "vitest";
import { ConnectionPool, ForkTracker } from "@blazetrails/connection-pool";

describe("ConnectionPool (trails)", () => {
  it("gives sibling blocks on one thread their own connections", async () => {
    let n = 0;
    const pool = new ConnectionPool({ size: 2 }, () => ({ id: ++n }));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const seen: unknown[] = [];

    const siblings = Promise.all([
      pool.with(async (conn) => {
        seen.push(conn);
        await gate;
      }),
      pool.with(async (conn) => {
        seen.push(conn);
        await gate;
      }),
    ]);
    while (seen.length < 2) await Promise.resolve();
    release();
    await siblings;

    expect(seen[0]).not.toBe(seen[1]);
    expect(pool.available()).toBe(2);
  });

  it("reuses the block's connection in a nested with", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => new Object());

    await pool.with(async (outer) => {
      await pool.with((inner) => expect(inner).toBe(outer));
    });
  });

  it("rejects an awaited pool whose checkout times out", async () => {
    const pool = new ConnectionPool({ size: 0, timeout: 0 }, () => new Object());

    await expect(Promise.resolve(pool)).rejects.toThrow(ConnectionPool.TimeoutError);
  });

  it("does not count a connection whose async create rejects", async () => {
    let fail = true;
    const pool = new ConnectionPool({ size: 1, timeout: 0 }, async () => {
      if (fail) throw new RuntimeError("connect failed");
      return new Object();
    });

    await expect(pool.with(() => null)).rejects.toThrow("connect failed");
    fail = false;

    expect(await pool.with((conn) => conn)).toBeInstanceOf(Object);
  });

  it("awaits an async shutdown block", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => ({ closed: false }));
    const conn = await pool.with((c) => c);

    await pool.shutdown(async (c) => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      c.closed = true;
    });

    expect(conn.closed).toBe(true);
  });
});

describe("ConnectionPool#with async context (trails)", () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

  async function interrupted(
    pool: ConnectionPool<object>,
    log: string[],
    body: () => unknown,
  ): Promise<void> {
    const th = new Thread(() => pool.with(body));
    th.reportOnException = false;
    await tick();
    th.raise("stop");
    await expect(th.value()).rejects.toThrow("stop");
    log.push("raised");
    expect(pool.available()).toBe(pool.size);
  }

  it("copies the async context twice for an uncontended pool", async () => {
    const node = getAsyncContext();
    let runs = 0;
    registerAsyncContextAdapter("counting", {
      create<T>() {
        const context = node.create<T>();
        return {
          getStore: () => context.getStore(),
          run: <R>(store: T, fn: () => R) => (runs++, context.run(store, fn)),
        };
      },
    });
    asyncContextAdapterConfig.adapter = "counting";
    try {
      const pool = new ConnectionPool({ size: 1 }, () => new Object());
      await pool.with(tick);
      runs = 0;
      await pool.with(tick);
      expect(runs).toBe(2);
    } finally {
      asyncContextAdapterConfig.adapter = null;
    }
  });

  it("holds an interrupt that arrives during checkout until the block starts", async () => {
    const log: string[] = [];
    const pool = new ConnectionPool({ size: 1 }, async () => {
      await rbFSleep(0.03);
      log.push("created");
      return new Object();
    });
    await interrupted(pool, log, () => log.push("ran"));
    expect(log).toEqual(["created", "raised"]);
    expect(pool.idle()).toBe(1);
  });

  it("delivers an interrupt to a blocked block and checks the connection in", async () => {
    const log: string[] = [];
    const pool = new ConnectionPool({ size: 1 }, () => new Object());
    await pool.with(() => null);
    await interrupted(pool, log, () => rbFSleep(5).then(() => log.push("ran")));
    expect(log).toEqual(["raised"]);
    expect(pool.idle()).toBe(1);
  });

  it("holds an interrupt that arrives during checkin until it is done", async () => {
    const log: string[] = [];
    const pool = new ConnectionPool({ size: 1 }, () => new Object());
    await pool.with(() => null);
    await interrupted(pool, log, () => {
      pool.discardCurrentConnection(async () => {
        await rbFSleep(0.03);
        log.push("discarded");
      });
    });
    expect(log).toEqual(["discarded", "raised"]);
    expect(pool.idle()).toBe(0);
  });

  it("does not show one block's masks to its sibling", async () => {
    const pool = new ConnectionPool({ size: 2 }, () => new Object());
    await pool.with(() => null);
    const slow = new ConnectionPool({ size: 1 }, async () => {
      await rbFSleep(0.03);
      return new Object();
    });
    const th = new Thread(() =>
      Promise.allSettled([slow.with(() => "ran"), pool.with(() => rbFSleep(5))]),
    );
    await tick();
    th.raise("stop");
    const [held, delivered] = await th.value();
    expect(held).toEqual({ status: "fulfilled", value: "ran" });
    expect(delivered).toMatchObject({ status: "rejected", reason: { message: "stop" } });
  });

  it("raises on a create block that uses its own pool, and makes a sibling wait", async () => {
    let recurse = true;
    const pool: ConnectionPool<object> = new ConnectionPool({ size: 2 }, async () => {
      await tick();
      if (recurse) await pool.with(() => null);
      return new Object();
    });
    await expect(pool.with(() => null)).rejects.toThrow(ThreadError);
    recurse = false;
    const conns = await Promise.all([1, 2].map(() => pool.with((conn) => tick().then(() => conn))));
    expect(conns[0]).not.toBe(conns[1]);
  });

  it("raises on a shutdown block that uses its own stack after an await", async () => {
    const stack = new ConnectionPool.TimedStack({ size: 1 }, () => new Object());
    const conn = await stack.pop();
    await stack.shutdown(async () => {
      await tick();
      await stack.pop();
    });
    await expect(stack.push(conn!)).rejects.toThrow(ThreadError);
  });

  it("pops through try_fetch_connection alone, once per checkout", async () => {
    let calls = 0;
    class Stack extends ConnectionPool.TimedStack<object> {
      protected override isConnectionStored(): boolean {
        throw new RuntimeError("cs_called");
      }
      protected override tryFetchConnection(): object | null {
        calls += 1;
        return this.fetchConnection();
      }
    }
    const conn = new Object();
    const stack = new Stack({ size: 1 }, () => conn);
    await stack.push(conn);
    expect(await stack.pop()).toBe(conn);
    expect(calls).toBe(1);
  });

  it("raises on a create block that uses its own stack when a stored connection does not match", async () => {
    class Stack extends ConnectionPool.TimedStack<{ host: string }> {
      protected override tryFetchConnection({ host }: Record<string, unknown> = {}) {
        const i = this._que.findIndex(([conn]) => conn.host === host);
        return i < 0 ? null : this._que.splice(i, 1)[0][0];
      }
    }
    const create = async () => {
      await tick();
      return (await stack.pop({ timeout: 0.1, host: "b" }))!;
    };
    const stack = new Stack({ size: 2 }, create as unknown as () => { host: string });
    await stack.push({ host: "a" });
    await expect(stack.pop({ host: "b" })).rejects.toThrow(ThreadError);
  });

  it("raises on a fetch that uses its own stack, before and after a wait", async () => {
    const inner: Promise<unknown>[] = [];
    class Stack extends ConnectionPool.TimedStack<object> {
      protected override tryFetchConnection(): null {
        inner.push(this.pop().catch((error: unknown) => error));
        return null;
      }
    }
    const stack = new Stack({ size: 0 }, () => new Object());
    expect(await stack.pop({ timeout: 0.01, exception: false })).toBeNull();
    expect(inner.length).toBeGreaterThan(1);
    for (const error of await Promise.all(inner)) expect(error).toBeInstanceOf(ThreadError);
  });

  it("makes a checkout wait for a create block when a connection is stored", async () => {
    const pool = new ConnectionPool({ size: 2 }, async () => {
      await tick();
      return new Object();
    });
    const first = await pool.checkout();
    const creating = pool.with((conn) => conn);
    await pool.checkin();
    const [stored, created] = await Promise.all([pool.with((conn) => conn), creating]);
    expect([stored, created]).toContain(first);
    expect(pool.available()).toBe(2);
  });

  it("keeps a nested with on its connection without AsyncLocalStorage", async () => {
    asyncContextAdapterConfig.adapter = "fallback";
    try {
      const pool = new ConnectionPool({ size: 1, timeout: 0 }, () => new Object());
      const other = new ConnectionPool({ size: 1, timeout: 0 }, () => new Object());
      await pool.with(async (outer) => {
        await tick();
        await other.with(async (conn) => {
          await tick();
          expect(conn).not.toBe(outer);
          await pool.with((inner) => expect(inner).toBe(outer));
        });
      });
      expect(pool.available()).toBe(1);
    } finally {
      asyncContextAdapterConfig.adapter = null;
    }
  });
});

describe("ConnectionPool::ForkTracker (trails)", () => {
  it("is not defined where Process cannot fork", () => {
    expect(ForkTracker).toBeUndefined();
    expect(ConnectionPool.ForkTracker).toBeUndefined();
  });

  it("_fork calls ConnectionPool.after_fork only in the child", async () => {
    let pid = 0;
    const Process = Object.assign(
      Object.create({
        async _fork(): Promise<number> {
          return pid;
        },
      }) as { _fork(): Promise<number> },
      { fork: () => null },
    );
    vi.resetModules();
    vi.doMock("@blazetrails/ruby-compat/process", () => ({ Process }));
    let ForkTracker: typeof import("../lib/fork.js").ForkTracker;
    let ConnectionPool: typeof import("../lib/connection-pool.js").ConnectionPool;
    try {
      ({ ForkTracker } = await import("../lib/fork.js"));
      ({ ConnectionPool } = await import("../lib/connection-pool.js"));
    } finally {
      vi.doUnmock("@blazetrails/ruby-compat/process");
      vi.resetModules();
    }
    expect(ConnectionPool.ForkTracker).toBe(ForkTracker);
    let calls = 0;
    ConnectionPool.afterFork = () => (calls++, null);
    expect(await Process._fork()).toBe(0);
    expect(calls).toBe(1);
    pid = 1234;
    expect(await Process._fork()).toBe(1234);
    expect(calls).toBe(1);
  });
});

describe("ConnectionPool.after_fork (trails)", () => {
  it("is a no-op where Process cannot fork", () => {
    expect(ConnectionPool.INSTANCES).toBeNull();
    expect(ConnectionPool.afterFork()).toBeNull();
  });
});
