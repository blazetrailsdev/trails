import { afterEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { ObjectSpace } from "@blazetrails/ruby-compat/object-space";
import {
  basicObjRespondTo,
  rbInspect,
  rbObjId,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbFSleep, Thread } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { ConnectionPool } from "../lib/index.js";

class NetworkConnection {
  static readonly SLEEP_TIME = 0.02;

  x: number;

  constructor() {
    this.x = 0;
  }

  async pass(): Promise<void> {
    await Thread.pass();
  }

  async doSomething(...args: unknown[]): Promise<number> {
    const last = args.at(-1);
    const { increment = 1 } =
      typeof last === "object" && last !== null ? (last as { increment?: number }) : {};
    this.x += increment;
    await rbFSleep(0.02);
    return this.x;
  }

  async doSomethingWithPositionalHash(options: Record<string, unknown>): Promise<number> {
    this.x += (options.increment as number | undefined) ?? 1;
    await this.pass();
    return this.x;
  }

  fast(): number {
    return (this.x += 1);
  }

  async doSomethingWithBlock(block: () => number): Promise<number> {
    this.x += block();
    await this.pass();
    return this.x;
  }

  isRespondTo(methodId: string, ..._args: unknown[]): boolean {
    return methodId === "doMagic" || basicObjRespondTo(this, methodId);
  }
}

class Recorder {
  calls: string[];

  constructor() {
    this.calls = [];
  }

  doWork(label: string): void {
    this.calls.push(label);
  }
}

type Passthru = {
  doSomething(...args: unknown[]): Promise<number>;
  doSomethingWithBlock(block: () => number): Promise<number>;
  doSomethingWithPositionalHash(options: Record<string, unknown>): Promise<number>;
  fast(): Promise<number>;
  doWork(label: string): Promise<void>;
  eval(arg: unknown): Promise<string>;
};

type Pool = { with(kwargs: Record<string, unknown>, block: () => unknown): Promise<unknown> };

async function usePool(pool: Pool, size: number): Promise<Thread[]> {
  const threads = Array.from(
    { length: size },
    () => new Thread(() => pool.with({}, () => rbFSleep())),
  );
  for (const thread of threads) {
    while (thread.status !== "sleep") await Thread.pass();
  }
  return threads;
}

async function killThreads(threads: Thread[]): Promise<void> {
  threads.forEach((thread) => thread.kill());
  for (const thread of threads) await thread.join();
}

describe("TestConnectionPool", () => {
  afterEach(() => {
    ConnectionPool.INSTANCES = new ObjectSpace.WeakMap();
  });

  it("basic multithreaded usage", async () => {
    const poolSize = 5;
    const pool = new ConnectionPool({ size: poolSize }, () => new NetworkConnection());

    const generations = 3;

    const result = await Promise.all(
      Array.from(
        { length: poolSize * generations },
        () => new Thread(() => pool.with((net) => net.doSomething())),
      ).map((thread) => thread.value()),
    );

    const expected = Array.from({ length: poolSize }, () => [1, 2, 3]).flat();
    expect(result.sort()).toEqual(expected.sort());
  });

  it("timeout", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new NetworkConnection());
    const thread = new Thread(() =>
      pool.with(async (net) => {
        await net.doSomething();
        await rbFSleep(0.01);
      }),
    );

    while (thread.status === "run") await Thread.pass();

    await expect(pool.with((net) => net.doSomething())).rejects.toThrow(Timeout.Error);

    await thread.join();

    await pool.with((conn) => {
      expect(conn).not.toBeNull();
    });
  });

  it("with", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new Object());

    await pool.with(async () => {
      await new Thread(async () => {
        await expect(pool.checkout()).rejects.toThrow(Timeout.Error);
      }).join();
    });

    expect(await new Thread(() => pool.checkout()).join()).toBeTruthy();
  });

  it("then", () => {
    const pool = new ConnectionPool(() => new Object());

    expect(pool.then).toBe(pool.with);
  });

  // PERMANENT-SKIP: ruby-compat's `Timeout.timeout` races the block and cannot interrupt a JS body (packages/ruby-compat/lib/timeout.ts), so the expiry raises before `with`'s `ensure` has checked the connection in.
  it.skip("with timeout", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new Object());

    await expect(
      Timeout.timeout(0.01, null, null, () =>
        pool.with(async () => {
          expect(pool.available()).toBe(0);
          await rbFSleep(0.015);
        }),
      ),
    ).rejects.toThrow(Timeout.Error);
    expect(pool.available()).toBe(1);
  });

  it("invalid size", () => {
    expect(() => new ConnectionPool({ timeout: 0, size: null }, () => new Object())).toThrow(
      TypeError,
    );
    expect(() => new ConnectionPool({ timeout: 0, size: "" }, () => new Object())).toThrow(
      ArgumentError,
    );
  });

  it("handle interrupt ensures checkin", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new Object());
    pool.checkout = async function (this: typeof pool, options = {}) {
      await rbFSleep(0.015);
      return await ConnectionPool.prototype.checkout.call(this, options);
    };

    const action = () =>
      Timeout.timeout(0.01, null, null, () =>
        pool.with((obj) => {
          return rbObjId(obj);
        }),
      );

    await expect(action()).rejects.toThrow(Timeout.Error);
    expect(pool.available()).toBe(1);
  });

  it("explicit return", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => {
      const mock = {
        disconnectBang() {
          throw new RuntimeError("should not disconnect upon explicit return");
        },
      };

      return mock;
    });

    await pool.with(() => true);
  });

  it("with timeout override", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new NetworkConnection());

    const t = new Thread(() =>
      pool.with(async (net) => {
        await net.doSomething();
        await rbFSleep(0.01);
      }),
    );

    while (t.status === "run") await Thread.pass();

    await expect(pool.with((net) => net.doSomething())).rejects.toThrow(Timeout.Error);

    await pool.with({ timeout: 2 * NetworkConnection.SLEEP_TIME }, (conn) => {
      expect(conn).not.toBeNull();
    });
  });

  it("with options", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new Object());
    const stack = (pool as unknown as { _available: { isConnectionStored(o: unknown): never } })
      ._available;

    stack.isConnectionStored = (opts) => {
      throw new RuntimeError(rbInspect(opts));
    };

    const options = { foo: 123 };
    const withed = pool.with(options, () => {});
    await expect(withed).rejects.toThrow();
    const e = await withed.catch((error: unknown) => error);

    expect((e as Error).message).toBe(rbInspect(options));
  });

  it("with options on checkin", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new Object());
    const stack = (
      pool as unknown as {
        _available: { storeConnection(connection: unknown, options: unknown): void };
      }
    )._available;
    const storedOptions: unknown[] = [];

    const storeConnection = stack.storeConnection;
    stack.storeConnection = function (connection, options) {
      storedOptions.push(options);
      storeConnection.call(this, connection, options);
    };

    await pool.with({ role: "replica" }, () => pool.with({ role: "primary" }, () => {}));

    expect(storedOptions).toEqual([{ role: "replica" }]);
  });

  it("checkin", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new NetworkConnection());
    const conn = await pool.checkout();

    await new Thread(async () => {
      await expect(pool.checkout()).rejects.toThrow(Timeout.Error);
    }).join();

    await pool.checkin();

    expect(await new Thread(() => pool.checkout()).value()).toBe(conn);
  });

  it("discard", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new NetworkConnection());
    await pool.checkout();

    await new Thread(async () => {
      await expect(pool.checkout()).rejects.toThrow(Timeout.Error);
    }).join();

    pool.discardCurrentConnection();
    await pool.checkin();

    expect(pool.size).toBe(1);
    expect(pool.idle()).toBe(0);
    expect(pool.available()).toBe(1);
  });

  it("discard with argument", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new NetworkConnection());
    await pool.checkout();

    await new Thread(async () => {
      await expect(pool.checkout()).rejects.toThrow(Timeout.Error);
    }).join();

    pool.discardCurrentConnection((conn) => expect(conn).toBeInstanceOf(NetworkConnection));
    await pool.checkin();

    expect(pool.size).toBe(1);
    expect(pool.idle()).toBe(0);
    expect(pool.available()).toBe(1);
  });

  it("discard with argument and error", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new NetworkConnection());
    await pool.checkout();

    await new Thread(async () => {
      await expect(pool.checkout()).rejects.toThrow(Timeout.Error);
    }).join();

    pool.discardCurrentConnection(() => {
      throw new RuntimeError("boom");
    });
    await pool.checkin();

    expect(pool.size).toBe(1);
    expect(pool.idle()).toBe(0);
    expect(pool.available()).toBe(1);
  });

  it("returns value", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new Object());
    expect(await pool.with(() => 1)).toBe(1);
  });

  it("checkin never checkout", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new Object());

    const checkedIn = pool.checkin();
    await expect(checkedIn).rejects.toThrow(ConnectionPool.Error);
    const e = await checkedIn.catch((error: unknown) => error);
    expect((e as Error).message).toBe("no connections are checked out");
  });

  it("checkin no current checkout", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new Object());

    await pool.checkout();
    await pool.checkin();

    await expect(pool.checkin()).rejects.toThrow(ConnectionPool.Error);
  });

  it("checkin twice", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new Object());

    await pool.checkout();
    await pool.checkout();

    await pool.checkin();

    await new Thread(async () => {
      await expect(pool.checkout()).rejects.toThrow(Timeout.Error);
    }).join();

    await pool.checkin();

    expect(await new Thread(() => pool.checkout()).join()).toBeTruthy();
  });

  it("checkout", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => new NetworkConnection());

    const conn = await pool.checkout();

    expect(conn).toBeInstanceOf(NetworkConnection);

    expect(await pool.checkout()).toBe(conn);
  });

  it("checkout multithread", async () => {
    const pool = new ConnectionPool({ size: 2 }, () => new NetworkConnection());
    const conn = await pool.checkout();

    const t = new Thread(() => pool.checkout());

    expect(await t.value()).not.toBe(conn);
  });

  it("checkout timeout", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 0 }, () => new Object());

    await expect(pool.checkout()).rejects.toThrow(Timeout.Error);
  });

  it("checkout timeout override", async () => {
    const pool = new ConnectionPool({ timeout: 0, size: 1 }, () => new NetworkConnection());

    const thread = new Thread(() =>
      pool.with(async (net) => {
        await net.doSomething();
        await rbFSleep(0.01);
      }),
    );

    while (thread.status === "run") await Thread.pass();

    await expect(pool.checkout()).rejects.toThrow(Timeout.Error);

    expect(await pool.checkout({ timeout: 2 * NetworkConnection.SLEEP_TIME })).toBeTruthy();
  });

  it("passthru", async () => {
    const pool = ConnectionPool.wrap(
      { timeout: 2 * NetworkConnection.SLEEP_TIME, size: 1 },
      () => new NetworkConnection(),
    ) as unknown as Passthru & { with(block: (net: NetworkConnection) => unknown): unknown };
    expect(await pool.doSomething()).toBe(1);
    expect(await pool.doSomething()).toBe(2);
    expect(await pool.doSomethingWithBlock(() => 3)).toBe(5);
    expect(await pool.with((net: NetworkConnection) => net.fast())).toBe(6);
    expect(await pool.doSomething({ increment: 2 })).toBe(8);
    expect(
      await pool.doSomethingWithPositionalHash({
        increment: 2,
        symbolKey: 3,
        string_key: 4,
      }),
    ).toBe(10);
  });

  it("passthru respond to", async () => {
    const pool = ConnectionPool.wrap(
      { timeout: 2 * NetworkConnection.SLEEP_TIME, size: 1 },
      () => new NetworkConnection(),
    );
    expect(await pool.isRespondTo("with")).toBeTruthy();
    expect(await pool.isRespondTo("doSomething")).toBeTruthy();
    expect(await pool.isRespondTo("doMagic")).toBeTruthy();
    expect(await pool.isRespondTo("doLotsOfMagic")).toBeFalsy();
  });

  it("return value", async () => {
    const pool = new ConnectionPool(
      { timeout: 2 * NetworkConnection.SLEEP_TIME, size: 1 },
      () => new NetworkConnection(),
    );
    const result = await pool.with((net) => net.fast());
    expect(result).toBe(1);
  });

  it("heavy threading", async () => {
    const pool = new ConnectionPool({ timeout: 0.5, size: 3 }, () => new NetworkConnection());

    const threads = Array.from(
      { length: 20 },
      () => new Thread(() => pool.with(() => rbFSleep(0.01))),
    );

    for (const thread of threads) await thread.join();
  });

  it("reuses objects when pool not saturated", async () => {
    const pool = new ConnectionPool({ size: 5 }, () => new NetworkConnection());

    const ids: number[] = [];
    for (let i = 0; i < 10; i++) ids.push(await pool.with((c) => rbObjId(c)));

    expect(new Set(ids).size).toBe(1);
  });

  it("nested checkout", async () => {
    const recorder = new Recorder();
    const pool = new ConnectionPool({ size: 1 }, () => recorder);
    let other!: Thread;
    await pool.with(async (rOuter) => {
      other = new Thread(() =>
        pool.with((rOther) => {
          rOther.doWork("other");
        }),
      );

      await pool.with((rInner) => {
        rInner.doWork("inner");
      });

      await Thread.pass();

      rOuter.doWork("outer");
    });

    await other.join();

    expect(recorder.calls).toEqual(["inner", "outer", "other"]);
  });

  it("nested discard", async () => {
    const recorder = new Recorder();
    const pool = new ConnectionPool({ size: 1, timeout: 0.01 }, () => ({ recorder }));
    let other!: Thread;
    let inner!: { recorder: Recorder };
    await pool.with(async (rOuter) => {
      other = new Thread(() =>
        pool.with((rOther) => {
          rOther.recorder.doWork("other");
        }),
      );

      await pool.with((rInner) => {
        inner = rInner;
        rInner.recorder.doWork("inner");
        pool.discardCurrentConnection();
      });

      await Thread.pass();

      rOuter.recorder.doWork("outer");
    });

    await other.join();

    expect(recorder.calls).toEqual(["inner", "outer", "other"]);
    expect(await pool.checkout()).not.toBe(inner);
  });

  it("shutdown is executed for all connections", async () => {
    const recorders: Recorder[] = [];

    const pool = new ConnectionPool({ size: 3 }, () => {
      const r = new Recorder();
      recorders.push(r);
      return r;
    });

    const threads = await usePool(pool, 3);

    await pool.shutdown((recorder) => {
      recorder.doWork("shutdown");
    });

    await killThreads(threads);

    expect(recorders.map((r) => r.calls).flat()).toEqual(["shutdown", "shutdown", "shutdown"]);
  });

  it("checkout after reload cannot create new connections beyond size", async () => {
    const pool = new ConnectionPool({ size: 1, name: "bob" }, () => new Object());
    let threads: Thread[] | undefined;
    try {
      threads = await usePool(pool, 1);
      await pool.reload(() => {});
      await expect(pool.checkout({ timeout: 0 })).rejects.toThrow(ConnectionPool.TimeoutError);
    } finally {
      if (threads) await killThreads(threads);
    }
  });

  it("raises error after shutting down", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => true);

    await pool.shutdown(() => {});

    await expect(pool.checkout()).rejects.toThrow(ConnectionPool.PoolShuttingDownError);
  });

  it("runs shutdown block asynchronously if connection was in use", async () => {
    const recorders: Recorder[] = [];

    const pool = new ConnectionPool({ size: 3 }, () => {
      const r = new Recorder();
      recorders.push(r);
      return r;
    });

    const threads = await usePool(pool, 2);

    await pool.checkout();

    await pool.shutdown((recorder) => {
      recorder.doWork("shutdown");
    });

    await killThreads(threads);

    expect(recorders.map((r) => r.calls)).toEqual([["shutdown"], ["shutdown"], []]);

    await pool.checkin();

    expect(recorders.map((r) => r.calls)).toEqual([["shutdown"], ["shutdown"], ["shutdown"]]);
  });

  it("raises an error if shutdown is called without a block", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => null);

    await expect(pool.shutdown()).rejects.toThrow(ArgumentError);
  });

  it("shutdown is executed for all connections in wrapped pool", async () => {
    const recorders: Recorder[] = [];

    const wrapper = new ConnectionPool.Wrapper({ size: 3 }, () => {
      const r = new Recorder();
      recorders.push(r);
      return r;
    });

    const threads = await usePool(wrapper, 3);

    await wrapper.poolShutdown((recorder) => {
      recorder.doWork("shutdown");
    });

    await killThreads(threads);

    expect(recorders.map((r) => r.calls)).toEqual([["shutdown"], ["shutdown"], ["shutdown"]]);
  });

  it("reap removes idle connections", async () => {
    const recorders: Recorder[] = [];
    const pool = new ConnectionPool({ size: 1 }, () => {
      const r = new Recorder();
      recorders.push(r);
      return r;
    });

    await pool.with((conn) => conn);

    expect(pool.idle()).toBe(1);

    await pool.reap({ idleSeconds: 0 }, (recorder) => recorder.doWork("reap"));

    expect(pool.idle()).toBe(0);
    expect(recorders.map((r) => r.calls)).toEqual([["reap"]]);
  });

  it("reap removes all idle connections", async () => {
    const recorders: Recorder[] = [];
    const pool = new ConnectionPool({ size: 3 }, () => {
      const r = new Recorder();
      recorders.push(r);
      return r;
    });
    const threads = await usePool(pool, 3);
    await killThreads(threads);

    expect(pool.idle()).toBe(3);

    await pool.reap({ idleSeconds: 0 }, (recorder) => recorder.doWork("reap"));

    expect(pool.idle()).toBe(0);
    expect(recorders.map((r) => r.calls)).toEqual([["reap"], ["reap"], ["reap"]]);
  });

  it("reap does not remove connections if outside idle time", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => new Object());

    await pool.with((conn) => conn);

    await pool.reap({ idleSeconds: 1000 }, () => expect.fail("should not reap active connection"));
  });

  it("idle returns number of idle connections", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => new Object());

    expect(pool.idle()).toBe(0);

    await pool.checkout();

    expect(pool.idle()).toBe(0);

    await pool.checkin();

    expect(pool.idle()).toBe(1);
  });

  it("idle with multiple connections", async () => {
    const pool = new ConnectionPool({ size: 3 }, () => new Object());

    expect(pool.idle()).toBe(0);

    const threads = await usePool(pool, 3);

    expect(pool.idle()).toBe(0);

    await killThreads(threads);

    expect(pool.idle()).toBe(3);
  });

  it("reap raises error after shutting down", async () => {
    const pool = new ConnectionPool({ size: 1 }, () => true);

    await pool.shutdown(() => {});

    await expect(pool.reap({ idleSeconds: 0 }, () => {})).rejects.toThrow(
      ConnectionPool.PoolShuttingDownError,
    );
  });

  it("wrapper wrapped pool", () => {
    const wrapper = new ConnectionPool.Wrapper(() => new NetworkConnection());
    expect(wrapper.wrappedPool().constructor).toBe(ConnectionPool);
  });

  it("wrapper method missing", async () => {
    const wrapper = new ConnectionPool.Wrapper(
      () => new NetworkConnection(),
    ) as unknown as Passthru;

    expect(await wrapper.fast()).toBe(1);
  });

  it("wrapper respond to eh", async () => {
    const wrapper = new ConnectionPool.Wrapper(() => new NetworkConnection());

    expect(wrapper).toRespondTo("with");

    expect(await wrapper.isRespondTo("fast")).toBeTruthy();
    expect(await wrapper.isRespondTo("nonexistent method")).toBeFalsy();
  });

  it("wrapper with", async () => {
    const wrapper = new ConnectionPool.Wrapper({ timeout: 0, size: 1 }, () => new Object());

    await wrapper.with(async () => {
      await new Thread(async () => {
        await expect(wrapper.with(() => expect.fail("connection checked out :("))).rejects.toThrow(
          Timeout.Error,
        );
        await expect(
          wrapper.with({ timeout: 0.1 }, () => expect.fail("connection checked out :(")),
        ).rejects.toThrow(Timeout.Error);
      }).join();
    });

    expect(await new Thread(() => wrapper.with(() => {})).join()).toBeTruthy();
  });

  class ConnWithEval {
    eval(arg: unknown): string {
      return `eval'ed ${String(arg)}`;
    }
  }

  it("wrapper kernel methods", async () => {
    const wrapper = new ConnectionPool.Wrapper(
      { timeout: 0, size: 1 },
      () => new ConnWithEval(),
    ) as unknown as Passthru;

    expect(await wrapper.eval(1)).toBe("eval'ed 1");
  });

  it("wrapper with connection pool", async () => {
    const recorder = new Recorder();
    const pool = new ConnectionPool({ size: 1 }, () => recorder);
    const wrapper = new ConnectionPool.Wrapper({ pool }) as unknown as Passthru;

    await pool.with((r) => r.doWork("with"));
    await wrapper.doWork("wrapped");

    expect(recorder.calls).toEqual(["with", "wrapped"]);
  });

  it("stats without active connection", () => {
    const pool = new ConnectionPool({ size: 2 }, () => new NetworkConnection());

    expect(pool.size).toBe(2);
    expect(pool.available()).toBe(2);
  });

  it("stats with active connection", async () => {
    const pool = new ConnectionPool({ size: 2 }, () => new NetworkConnection());

    await pool.with(() => {
      expect(pool.available()).toBe(1);
    });
  });

  it("stats with string size", async () => {
    const pool = new ConnectionPool({ size: "2" }, () => new NetworkConnection());

    await pool.with(() => {
      expect(pool.size).toBe(2);
      expect(pool.available()).toBe(1);
    });
  });

  it.skipIf(!rbObjRespondTo(Process, "fork"))("after fork callback", async () => {
    const pool = new ConnectionPool(
      { size: 2, autoReloadAfterFork: true },
      () => new NetworkConnection(),
    );
    const preforkConnection = await pool.with((c) => c);
    expect(await pool.with((c) => c)).toBe(preforkConnection);
    await ConnectionPool.afterFork();
    expect(await pool.with((c) => c)).not.toBe(preforkConnection);
  });

  it.skipIf(!rbObjRespondTo(Process, "fork"))("after fork callback being skipped", async () => {
    const pool = new ConnectionPool(
      { size: 2, autoReloadAfterFork: false },
      () => new NetworkConnection(),
    );
    const preforkConnection = await pool.with((c) => c);
    expect(await pool.with((c) => c)).toBe(preforkConnection);
    await ConnectionPool.afterFork();
    expect(await pool.with((c) => c)).toBe(preforkConnection);
  });

  it.skipIf(!rbObjRespondTo(Process, "fork"))("after fork callback checkin", async () => {
    const pool = new ConnectionPool(
      { size: 2, autoReloadAfterFork: true },
      () => new NetworkConnection(),
    );
    const preforkConnection = await pool.checkout();
    expect(await pool.checkout()).toBe(preforkConnection);
    await ConnectionPool.afterFork();
    expect(await pool.checkout()).not.toBe(preforkConnection);
  });

  // PERMANENT-SKIP: CLAUDE.md, "Runtime facts Node does not expose" (`fork`) — the child must share the parent's pool and connection, and a Node child starts on a fresh heap.
  it.skip("automatic after fork callback", () => {});

  it("ractors pool usage", (ctx) => {
    ctx.skip("Ractor not available");
  });
});
