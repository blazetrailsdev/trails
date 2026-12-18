import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { Concurrent } from "@blazetrails/ruby-compat/concurrent/map";
import { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { block } from "@blazetrails/ruby-compat/hash";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import {
  rbObjSingletonClass,
  rbFSend,
  rbObjIvarGet,
  rbObjIvarSet,
} from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import {
  ActiveSupport,
  Dependencies,
  deprecator,
  IsolatedExecutionState,
  Monitor,
  Notifications,
  NullLock,
} from "@blazetrails/activesupport";
import { assertDeprecated } from "@blazetrails/activesupport/testing/deprecation";
import {
  assertInDelta,
  assertNothingRaised,
  assertRaise,
  assertRaises,
  assertRespondTo,
} from "@blazetrails/activesupport/testing/assertions";
import {
  ConnectionNotEstablished,
  ConnectionTimeoutError,
  ExclusiveConnectionTimeoutError,
} from "../../lib/errors.js";
import {
  NullTransaction,
  RealTransaction,
  SavepointTransaction,
} from "../../lib/connection-adapters/abstract/transaction.js";
import { Visitors } from "@blazetrails/arel";
import { ConnectionPool } from "../../lib/connection-adapters/abstract/connection-pool.js";
import { ConnectionDescriptor } from "../../lib/connection-adapters/abstract/connection-handler.js";
import { PoolConfig } from "../../lib/connection-adapters/pool-config.js";
import { SchemaReflection } from "../../lib/connection-adapters/schema-cache.js";
import { HashConfig } from "../../lib/database-configurations/hash-config.js";
import { ambientPoolConfiguration, rawTestAdapterConfiguration } from "../support/test-adapter.js";
import { activePredicate, inMemoryDb, remoteDisconnect } from "../support/adapter-helper.js";
import {
  AbstractAdapter,
  type AbstractAdapter as DatabaseAdapter,
} from "../../lib/connection-adapters/abstract-adapter.js";
import { Base } from "../../lib/base.js";
import { WaitForTestHelper } from "./helper.js";
import { assertNoQueries } from "../../lib/testing/query-assertions.js";

interface AmbientPoolOptions {
  role?: string;
  shard?: string;
}

function makeAmbientDbConfig(overrides: Record<string, unknown> = {}): HashConfig {
  return new HashConfig("test", "primary", {
    ...rawTestAdapterConfiguration(),
    checkoutTimeout: 0.2,
    reapingFrequency: null,
    ...overrides,
  });
}

const pools: ConnectionPool[] = [];

afterEach(async () => {
  for (const pool of pools.splice(0)) await pool.disconnectBang();
});

function makeAmbientPool(
  overrides: Record<string, unknown> = {},
  { role = "writing", shard = "default" }: AmbientPoolOptions = {},
): ConnectionPool {
  const pc = new PoolConfig(
    new ConnectionDescriptor("primary"),
    makeAmbientDbConfig(overrides),
    role,
    shard,
  );
  const pool = new ConnectionPool(pc);
  pools.push(pool);
  return pool;
}

const activeConnections = (pool: ConnectionPool) => pool.connections.filter((c) => c.isInUse());

async function createPosts(pool: ConnectionPool): Promise<void> {
  if (inMemoryDb()) {
    await pool.withConnection(async (connection) => {
      await connection.createTable("posts", (t) => {
        t.integer("cololumn");
      });
    });
  }
}

function makePool(size: number = 5): ConnectionPool {
  return makeAmbientPool({ pool: size });
}

function newThread<R>(block: () => R): Thread<R> {
  return new Thread(block);
}

function stopThread(): Promise<null> {
  return Thread.stop();
}

function passTo(_thread: Thread): Promise<null> {
  return Thread.pass();
}

async function withSingleConnectionPool(
  options: Record<string, unknown>,
  block: (pool: ConnectionPool) => Promise<void>,
) {
  const pool = makeAmbientPool({ maxConnections: 1, ...options });
  try {
    await block(pool);
  } finally {
    await pool.disconnectBang();
  }
}

it("checkout after close", async () => {
  const pool = makePool();
  const connection = await pool.leaseConnection();
  expect(connection.isInUse()).toBeTruthy();

  await connection.close();
  expect(connection.isInUse()).toBeFalsy();

  expect((await pool.leaseConnection()).isInUse()).toBeTruthy();
});

it("released connection moves between threads", async () => {
  const pool = makePool();
  let threadConn: DatabaseAdapter | null = null;

  await newThread(async () => {
    await pool.withConnection((conn) => {
      threadConn = conn;
    });
  }).join();

  expect(threadConn).toBeTruthy();

  await newThread(async () => {
    await pool.withConnection((conn) => {
      expect(conn).toBe(threadConn);
    });
  }).join();
});

it("with connection", async () => {
  const pool = makePool();
  expect(activeConnections(pool).length).toBe(0);

  const mainThread = await pool.leaseConnection();
  expect(activeConnections(pool).length).toBe(1);

  await new Thread(async () => {
    await pool.withConnection(async (conn) => {
      expect(conn).toBeTruthy();
      expect(activeConnections(pool).length).toBe(2);
    });
    expect(activeConnections(pool).length).toBe(1);

    await pool.withConnection(async (conn) => {
      expect(conn).toBeTruthy();
      expect(activeConnections(pool).length).toBe(2);
      await pool.leaseConnection();
    });

    expect(activeConnections(pool).length).toBe(2);
    pool.releaseConnection();
    expect(activeConnections(pool).length).toBe(1);
  }).join();

  await mainThread.close();
  expect(activeConnections(pool).length).toBe(0);
});

it.skipIf(inMemoryDb())("new connection no query", async () => {
  const pool = makePool();
  expect(pool.stat().connections).toBe(0);
  await pool.withConnection(() => {});
  await pool.flush(0);
  expect(pool.stat().connections).toBe(0);

  await assertNoQueries(async () => {
    await pool.withConnection(() => {});
  });
});

it("active connection in use", async () => {
  const pool = makePool();
  expect(pool.isActiveConnection()).toBeFalsy();
  const mainThread = await pool.leaseConnection();

  expect(pool.isActiveConnection()).toBeTruthy();

  await mainThread.close();

  expect(pool.isActiveConnection()).toBeFalsy();
});

it("full pool exception", async () => {
  const pool = makePool();
  pool.checkoutTimeout = 0.001;
  for (let i = 0; i < pool.size!; i++) expect(await pool.checkout()).toBeTruthy();

  const error = await assertRaises([ConnectionTimeoutError], {}, () => pool.checkout());
  expect(error.connectionPool).toBe(pool);
});

it("full pool blocks", async () => {
  const pool = makePool();
  const cs = [];
  for (let i = 0; i < pool.size!; i++) cs.push(await pool.checkout());
  const t = newThread(() => pool.checkout());

  while (pool.numWaitingInQueue() !== 1) await passTo(t);

  const connection = cs[0];
  await connection.close();
  expect(await t.value()).toBe(connection);
});

it("removing releases latch", async () => {
  const pool = makePool();
  const cs = [];
  for (let i = 0; i < pool.size!; i++) cs.push(await pool.checkout());
  const t = newThread(() => pool.checkout());

  while (pool.numWaitingInQueue() !== 1) await passTo(t);

  const connection = cs[0];
  await pool.remove(connection);
  assertRespondTo(await t.value(), "execute");
  await connection.close();
});

it("reap and active", async () => {
  const pool = makePool();
  await pool.checkout();
  await pool.checkout();
  await pool.checkout();
  const count = pool.connections.length;
  await pool.reap();
  expect(pool.connections.length).toBe(count);
  await pool.disconnect();
});

it("reap inactive", async () => {
  const pool = makePool();
  try {
    const ready = new Concurrent.CountDownLatch();
    await pool.checkout();
    const child = newThread(async () => {
      await pool.checkout();
      await pool.checkout();
      ready.countDown();
      await stopThread();
    });
    while (!(await ready.wait(0))) await passTo(child);

    expect(activeConnections(pool).length).toBe(3);

    child.terminate();
    await child.join();
    await pool.reap();

    expect(activeConnections(pool).length).toBe(1);
  } finally {
    for (const conn of pool.connections) if (conn.isInUse()) await conn.close();
  }
});

it("inactive are returned from dead thread", async () => {
  const pool = makePool();
  try {
    const ready = new Concurrent.CountDownLatch();
    rbObjIvarSet(pool, "@max_connections", 1);

    const child = newThread(async () => {
      await pool.checkout();
      ready.countDown();
      await stopThread();
    });

    while (!(await ready.wait(0))) await passTo(child);

    expect(activeConnections(pool).length).toBe(1);

    child.terminate();
    await child.join();

    await pool.checkout();

    expect(activeConnections(pool).length).toBe(1);
  } finally {
    for (const conn of pool.connections) if (conn.isInUse()) await conn.close();
  }
});

it("idle timeout configuration", async () => {
  let pool = makePool();
  await pool.disconnectBang();

  pool = makeAmbientPool({ idleTimeout: 0.02 });
  const idleConn = await pool.checkout();
  pool.checkin(idleConn);

  (idleConn as unknown as { _idleSince: number })._idleSince =
    Process.clockGettime(Process.CLOCK_MONOTONIC) - 0.01;

  await pool.flush();
  expect(pool.connections.length).toBe(1);

  (idleConn as unknown as { _idleSince: number })._idleSince =
    Process.clockGettime(Process.CLOCK_MONOTONIC) - 0.03;

  await pool.flush();
  expect(pool.connections.length).toBe(0);
});

it("disable flush", async () => {
  const pool = makeAmbientPool({ idleTimeout: null });
  const conn = await pool.checkout();
  pool.checkin(conn);
  await pool.flush();
  expect(pool.stat().connections).toBe(1);
});

it("flush", async () => {
  const pool = makePool();
  const idleConn = await pool.checkout();
  const recentConn = await pool.checkout();
  const activeConn = await pool.checkout();

  try {
    pool.checkin(idleConn);
    pool.checkin(recentConn);

    expect(pool.connections.length).toBe(3);

    (idleConn as unknown as { _idleSince: number })._idleSince =
      Process.clockGettime(Process.CLOCK_MONOTONIC) - 1000;

    await pool.flush(30);

    expect(pool.connections.length).toBe(2);

    expect(new Set(pool.connections)).toEqual(new Set([recentConn, activeConn]));
  } finally {
    pool.checkin(activeConn);
  }
});

it("flush bang", async () => {
  const pool = makePool(5);
  const c1 = await pool.checkout();
  const c2 = await pool.checkout();
  pool.checkin(c1);
  pool.checkin(c2);
  expect(pool.stat().idle).toBe(2);
  await pool.flushBang();
  expect(pool.stat().connections).toBe(0);
  expect(pool.stat().idle).toBe(0);
});

it("remove connection", async () => {
  const pool = makePool();
  const conn = await pool.checkout();
  try {
    expect(conn.isInUse()).toBeTruthy();

    const length = pool.connections.length;
    await pool.remove(conn);
    expect(conn.isInUse()).toBeTruthy();
    expect(pool.connections.length).toBe(length - 1);
  } finally {
    await conn.close();
  }
});

it("remove connection for thread", async () => {
  const pool = makePool();
  const conn = await pool.leaseConnection();
  try {
    await pool.remove(conn);
    expect(await pool.leaseConnection()).not.toBe(conn);
  } finally {
    if (conn) await conn.close();
  }
});

it("active connection?", async () => {
  const pool = makePool();
  expect(pool.isActiveConnection()).toBeFalsy();
  expect(await pool.leaseConnection()).toBeTruthy();
  expect(pool.isActiveConnection()).toBeTruthy();
  pool.releaseConnection();
  expect(pool.isActiveConnection()).toBeFalsy();
});

it("checkout behavior", async () => {
  const pool = makePool();
  const mainConnection = await pool.leaseConnection();
  expect(mainConnection).not.toBeNull();
  const threads: Thread[] = [];
  for (let i = 0; i < 4; i++) {
    threads.push(
      new Thread(async () => {
        const threadConnection = await pool.leaseConnection();
        expect(threadConnection).not.toBeNull();
        await threadConnection.close();
      }),
    );
  }

  for (const thread of threads) await thread.join();

  await new Thread(async () => {
    expect(await pool.leaseConnection()).toBeTruthy();
    await (await pool.leaseConnection()).close();
  }).join();
});

it("checkout order is lifo", async () => {
  const pool = makePool(2);
  const c1 = await pool.checkout();
  const c2 = await pool.checkout();
  pool.checkin(c1);
  pool.checkin(c2);
  const c3 = await pool.checkout();
  expect(c3).toBe(c2);
});

it("checkout fairness", async () => {
  const pool = makePool();
  pool.checkoutTimeout = 5;
  rbObjIvarSet(pool, "@max_connections", 10);
  const expected = Array.from({ length: pool.size! }, (_, i) => i + 1);
  const conns = [];
  for (const _ of expected) conns.push(await pool.checkout());
  const mutex = new Mutex();
  const order: number[] = [];
  const errors: unknown[] = [];
  const disposeHeldConnections = new Concurrent.Event();

  const threads = [];
  for (const i of expected) {
    const t = newThread(async () => {
      try {
        await pool.checkout();
        await mutex.synchronize(() => order.push(i));

        await disposeHeldConnections.wait();
      } catch (e) {
        await mutex.synchronize(() => errors.push(e));
      }
    });
    while (pool.numWaitingInQueue() !== i) await passTo(t);
    threads.push(t);
  }

  for (const conn of conns) {
    pool.checkin(conn);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  disposeHeldConnections.set();
  for (const t of threads) await t.join();

  // eslint-disable-next-line blazetrails/no-conditional-in-test -- mirrors Rails' `raise errors.first if errors.any?` (connection_pool_test.rb:462)
  if (errors.length > 0) throw errors[0];

  expect(order).toEqual(expected);
});

it("checkout fairness by group", async () => {
  const pool = makePool();
  const groupWaitTimeout = 5;
  pool.checkoutTimeout = groupWaitTimeout + 1;
  rbObjIvarSet(pool, "@max_connections", 10);
  const conns: DatabaseAdapter[] = [];
  for (let i = 1; i <= 10; i++) conns.push(await pool.checkout());
  const mutex = new Mutex();
  const successes: number[] = [];
  const errors: unknown[] = [];
  const disposeHeldConnections = new Concurrent.Event();

  const makeThread = async (i: number) => {
    const t = newThread(async () => {
      try {
        await pool.checkout();
        await mutex.synchronize(() => successes.push(i));

        await disposeHeldConnections.wait();
      } catch (e) {
        await mutex.synchronize(() => errors.push(e));
      }
    });
    while (pool.numWaitingInQueue() !== i) await passTo(t);
    return t;
  };

  const group1 = [];
  for (let i = 1; i <= 5; i++) group1.push(await makeThread(i));
  const group2 = [];
  for (let i = 6; i <= 10; i++) group2.push(await makeThread(i));

  const checkin = (n: number) => {
    for (let k = 0; k < n; k++) {
      const c = conns.pop()!;
      pool.checkin(c);
    }
  };

  checkin(group1.length);

  await WaitForTestHelper.waitFor(
    { message: "group1 threads did not finish", timeout: groupWaitTimeout, interval: 0.1 },
    () => mutex.synchronize(() => successes.length + errors.length === group1.length),
  );

  const winners = await mutex.synchronize(() => [...successes]);
  checkin(group2.length);

  disposeHeldConnections.set();
  for (const t of group1) await t.join();
  for (const t of group2) await t.join();

  expect(winners.sort((a, b) => a - b)).toEqual(Array.from(group1, (_, i) => i + 1));

  // eslint-disable-next-line blazetrails/no-conditional-in-test -- mirrors Rails' `if errors.any?` (connection_pool_test.rb:528)
  if (errors.length > 0) {
    throw errors[0];
  }
});

it("automatic reconnect restores after disconnect", async () => {
  const pool = makePool();
  expect(pool.automaticReconnect).toBeTruthy();
  expect(await pool.leaseConnection()).toBeTruthy();

  await pool.disconnectBang();
  expect(await pool.leaseConnection()).toBeTruthy();
});

it("automatic reconnect can be disabled", async () => {
  const pool = makePool();
  await pool.disconnectBang();
  pool.automaticReconnect = false;

  await expect(pool.leaseConnection()).rejects.toThrow(ConnectionNotEstablished);
  await expect(pool.withConnection(() => {})).rejects.toThrow(ConnectionNotEstablished);
});

it("pool sets connection visitor", async () => {
  const pool = makePool();
  expect(
    ((await pool.leaseConnection()) as unknown as { visitor: unknown }).visitor instanceof
      Visitors.ToSql,
  ).toBeTruthy();
});

it("anonymous class exception", async () => {
  const makeAnon = (): typeof Base => class extends Base {};
  const Anon = makeAnon();
  await expect(Anon.establishConnection()).rejects.toThrow("Anonymous class is not allowed.");
});

class ConnectionTestModel extends Base {
  static override abstractClass = true;
}

it("connection notification is called", async () => {
  const payloads: Record<string, unknown>[] = [];
  const sub = Notifications.subscribe("!connection.active_record", (event) => {
    payloads.push(event.payload);
  });
  try {
    const dbConfig = new HashConfig("test", "primary", ambientPoolConfiguration());
    await Base.connectionHandler.establishConnection(dbConfig, { ownerName: ConnectionTestModel });
    expect(Object.keys(payloads[0]).sort()).toEqual(["config", "connection_name", "role", "shard"]);
    expect(payloads[0].connection_name).toBe(ConnectionTestModel.name);
    expect(payloads[0].shard).toBe("default");
    expect(payloads[0].role).toBe("writing");
  } finally {
    Notifications.unsubscribe(sub);
    await Base.connectionHandler.removeConnectionPool(ConnectionTestModel.name);
    await Base.connectionHandler.clearAllConnectionsBang();
  }
});

it("connection notification is called for shard", async () => {
  const payloads: Record<string, unknown>[] = [];
  const sub = Notifications.subscribe("!connection.active_record", (event) => {
    payloads.push(event.payload);
  });
  try {
    await ConnectionTestModel.connectsTo({
      shards: { default: { writing: ambientPoolConfiguration() } },
    });
    expect(Object.keys(payloads[0]).sort()).toEqual(["config", "connection_name", "role", "shard"]);
    expect(payloads[0].connection_name).toBe(ConnectionTestModel.name);
    expect(payloads[0].shard).toBe("default");
    expect(payloads[0].role).toBe("writing");
  } finally {
    Notifications.unsubscribe(sub);
    await Base.connectionHandler.removeConnectionPool(ConnectionTestModel.name);
    await Base.connectionHandler.clearAllConnectionsBang();
  }
});

it("sets pool schema reflection", async () => {
  const pool = makePool();
  await createPosts(pool);
  await pool.schemaCache.add("posts");
  expect(await pool.schemaCache.isCached("posts")).toBeTruthy();

  pool.schemaReflection = new SchemaReflection("does-not-exist");
  expect(await pool.schemaCache.isCached("posts")).toBeFalsy();

  await pool.schemaCache.add("posts");
  expect(await pool.schemaCache.isCached("posts")).toBeTruthy();
});

it("pool sets connection schema cache", async () => {
  const pool = makePool();
  await createPosts(pool);
  await pool.schemaCache.add("posts");
  const connection = await pool.checkout();

  await pool.withConnection(async (conn) => {
    expect(conn).not.toBe(connection);

    expect(await connection.schemaCache.size()).toBe(await conn.schemaCache.size());
    expect(await connection.schemaCache.columns("posts")).toBe(
      await conn.schemaCache.columns("posts"),
    );
  });

  pool.checkin(connection);
});

it("concurrent connection establishment", async () => {
  const pool = makePool();
  expect(pool.connections.length).toBeLessThanOrEqual(1);

  const allThreadsInNewConnection = new Concurrent.CountDownLatch(
    pool.size! - pool.connections.length,
  );
  const allGo = new Concurrent.CountDownLatch();

  Object.assign(rbObjSingletonClass(pool).prototype, {
    async newConnection(this: ConnectionPool) {
      allThreadsInNewConnection.countDown();
      await allGo.wait();
      return ConnectionPool.prototype.newConnection.call(this);
    },
  });

  const connectingThreads: Thread<unknown>[] = [];
  for (let i = 0; i < pool.size!; i++) {
    connectingThreads.push(newThread(() => pool.checkout()));
  }

  try {
    await Timeout.timeout(5, undefined, undefined, async () => {
      await allThreadsInNewConnection.wait();
    });
  } catch (error) {
    if (!(error instanceof Timeout.Error)) throw error;
    expect.fail(
      "pool unable to establish connections concurrently or implementation has " +
        "changed, this test then needs to patch a different :new_connection method",
    );
  } finally {
    allGo.countDown();
    for (const thread of connectingThreads) await thread.join();
  }
});

it("non bang disconnect and clear reloadable connections throw exception if threads dont return their conns", async () => {
  const pool = makePool();
  pool.checkoutTimeout = 0.001;
  for (const groupActionMethod of ["disconnect", "clearReloadableConnections"]) {
    await pool.withConnection(async () => {
      const error = await assertRaises([ExclusiveConnectionTimeoutError], {}, () =>
        newThread(() => rbFSend(pool, groupActionMethod)).join(),
      );
      expect(error.connectionPool).toBe(pool);
    });
  }
});

it("disconnect and clear reloadable connections attempt to wait for threads to return their conns", async () => {
  const pool = makePool();
  pool.checkoutTimeout = 1.0;
  for (const groupActionMethod of [
    "disconnect",
    "disconnectBang",
    "clearReloadableConnections",
    "clearReloadableConnectionsBang",
  ]) {
    let thread: Thread<unknown> | null = null;
    let timedJoinResult: Thread<unknown> | null = null;
    try {
      await pool.withConnection(async () => {
        thread = newThread(() => rbFSend(pool, groupActionMethod));

        timedJoinResult = await thread.join(0.3);
        expect(timedJoinResult).toBeNull();

        expect(pool.isActiveConnection()).toBeTruthy();
      });
    } finally {
      if (thread && !timedJoinResult) await (thread as Thread<unknown>).join();
    }
  }
});

it("bang versions of disconnect and clear reloadable connections if unable to acquire all connections proceed anyway", async () => {
  const pool = makePool();
  pool.checkoutTimeout = 0.001;

  await pool.withConnection(async () => {
    await newThread(() => pool.disconnectBang()).join();
    expect(pool.isActiveConnection()).toBeFalsy();

    await pool.leaseConnection();
  });
  pool.releaseConnection();

  await pool.withConnection(async () => {
    await newThread(() => pool.clearReloadableConnectionsBang()).join();
    expect(pool.isActiveConnection()).toBeFalsy();

    await pool.leaseConnection();
  });
});

it("disconnect and clear reloadable connections are able to preempt other waiting threads", async () => {
  await withSingleConnectionPool({ checkoutTimeout: 1.0 }, async (pool) => {
    for (const groupActionMethod of [
      "disconnect",
      "disconnectBang",
      "clearReloadableConnections",
      "clearReloadableConnectionsBang",
    ]) {
      const conn = await pool.leaseConnection();
      const secondThreadDone = new Concurrent.Event();
      let firstThread: Thread<unknown> | undefined;
      let secondThread: Thread<unknown> | undefined;

      try {
        firstThread = newThread(() => pool.withConnection(() => secondThreadDone.wait()));

        while (pool.numWaitingInQueue() !== 1) await passTo(firstThread);

        secondThread = newThread(async () => {
          await rbFSend(pool, groupActionMethod);
          secondThreadDone.set();
        });

        while (pool.numWaitingInQueue() !== 2) await passTo(secondThread);

        pool.checkin(conn);

        expect(
          await secondThread.join(2),
          `${groupActionMethod} is not able to preempt other waiting threads`,
        ).toBeTruthy();
      } finally {
        const failed = !secondThreadDone.isSet();

        if (failed) {
          secondThreadDone.set();

          await firstThread?.join(2);
          await secondThread?.join(2);
        }

        // eslint-disable-next-line no-unsafe-finally -- Ruby's `ensure` raises here (connection_pool_test.rb:772).
        if (!(await firstThread!.join(10))) throw new RuntimeError("first_thread got stuck");
        // eslint-disable-next-line no-unsafe-finally -- Ruby's `ensure` raises here (connection_pool_test.rb:773).
        if (!(await secondThread!.join(10))) throw new RuntimeError("second_thread got stuck");
      }
    }
  });
});

it("clear reloadable connections creates new connections for waiting threads if necessary", async () => {
  await withSingleConnectionPool({ checkoutTimeout: 1.0 }, async (pool) => {
    const conn = await pool.leaseConnection();
    conn.requiresReloading = () => true;

    const stuckThread = newThread(() => pool.withConnection(() => {}));

    while (pool.numWaitingInQueue() !== 1) await passTo(stuckThread);

    await pool.clearReloadableConnections();

    if (!(await stuckThread.join(2))) {
      expect.fail(
        "clear_reloadable_connections must not let other connection waiting threads get stuck in queue",
      );
    }

    expect(pool.numWaitingInQueue()).toBe(0);
  });
});

it("connection pool stat", async () => {
  const pool = makeAmbientPool({ pool: 1 });
  try {
    await pool.withConnection(async () => {
      const stats = pool.stat();
      expect(stats).toEqual({
        size: 1,
        connections: 1,
        busy: 1,
        dead: 0,
        idle: 0,
        waiting: 0,
        checkoutTimeout: 0.2,
      });
    });

    let stats = pool.stat();
    expect(stats).toEqual({
      size: 1,
      connections: 1,
      busy: 0,
      dead: 0,
      idle: 1,
      waiting: 0,
      checkoutTimeout: 0.2,
    });

    await assertRaise([ThreadError], {}, async () => {
      await new Thread(async () => {
        await pool.checkout();
        throw new ThreadError();
      }).join();
    });

    stats = pool.stat();
    expect(stats).toEqual({
      size: 1,
      connections: 1,
      busy: 0,
      dead: 1,
      idle: 0,
      waiting: 0,
      checkoutTimeout: 0.2,
    });
  } finally {
    await pool.disconnectBang();
  }
});

it("public connections access threadsafe", async () => {
  const pool = makePool();
  await pool.checkout();
  const conn2 = await pool.checkout();

  const connections = pool.connections;
  let foundConn: DatabaseAdapter | null = null;

  for (let idx = 0; idx < connections.length; idx++) {
    if (connections[idx] === conn2) {
      await newThread(() => pool.remove(conn2)).join();
    }
    foundConn = connections[idx];
  }

  expect(foundConn).not.toBeNull();
});

it("role and shard is returned", async () => {
  const poolConfig = new PoolConfig(
    new ConnectionDescriptor("primary"),
    makeAmbientDbConfig(),
    "writing",
    "default",
  );
  const pool = new ConnectionPool(poolConfig);
  expect(poolConfig.role).toBe("writing");
  expect(pool.role).toBe("writing");
  expect((await pool.leaseConnection()).role).toBe("writing");

  expect(poolConfig.shard).toBe("default");
  expect(pool.shard).toBe("default");
  expect((await pool.leaseConnection()).shard).toBe("default");

  const readingPoolConfig = new PoolConfig(
    new ConnectionDescriptor("primary"),
    makeAmbientDbConfig(),
    "reading",
    "shard_one",
  );
  const readingPool = new ConnectionPool(readingPoolConfig);

  expect(readingPoolConfig.role).toBe("reading");
  expect(readingPool.role).toBe("reading");
  expect((await readingPool.leaseConnection()).role).toBe("reading");

  expect(readingPoolConfig.shard).toBe("shard_one");
  expect(readingPool.shard).toBe("shard_one");
  expect((await readingPool.leaseConnection()).shard).toBe("shard_one");
});

it("pin connection always returns the same connection", async () => {
  const pool = makePool();
  expect(pool.isActiveConnection()).toBeFalsy();
  await pool.pinConnectionBang(true);
  const pinnedConnection = await pool.checkout();

  expect(pool.isActiveConnection()).toBeFalsy();
  expect(await pool.leaseConnection()).toBe(pinnedConnection);
  expect(pool.isActiveConnection()).toBeTruthy();

  expect(await pool.checkout()).toBe(pinnedConnection);

  pool.releaseConnection();
  expect(pool.isActiveConnection()).toBeFalsy();
  expect(await pool.checkout()).toBe(pinnedConnection);
});

it("pin connection connected?", async () => {
  const pool = makePool();
  expect(pool.isConnected()).toBeFalsy();
  await pool.pinConnectionBang(true);
  expect(pool.isConnected()).toBeTruthy();

  const pinConnection = await pool.checkout();

  await pool.disconnect();
  expect(pool.isConnected()).toBeFalsy();
  expect(await pool.checkout()).toBe(pinConnection);
  expect(pool.isConnected()).toBeTruthy();
});

it("pin connection synchronize the connection", async () => {
  const pool = makePool();
  await pool.pinConnectionBang(true);
  expect((await pool.leaseConnection()).lock).not.toBe(NullLock);
  await pool.unpinConnectionBang();
  expect((await pool.leaseConnection()).lock.constructor).toBe(Monitor);

  await pool.pinConnectionBang(false);
  expect((await pool.leaseConnection()).lock.constructor).toBe(Monitor);
});

it("pin connection opens a transaction", async () => {
  const pool = makePool();
  expect((await pool.leaseConnection()).currentTransaction()).toBeInstanceOf(NullTransaction);
  await pool.pinConnectionBang(true);
  expect((await pool.leaseConnection()).currentTransaction()).toBeInstanceOf(RealTransaction);
  await pool.unpinConnectionBang();
  expect((await pool.leaseConnection()).currentTransaction()).toBeInstanceOf(NullTransaction);
});

it("unpin connection returns whether transaction has been rolledback", async () => {
  const pool = makePool();
  await pool.pinConnectionBang(true);
  expect(await pool.unpinConnectionBang()).toBe(true);

  await pool.pinConnectionBang(true);
  await (await pool.leaseConnection()).commitTransaction();
  expect(await pool.unpinConnectionBang()).toBe(false);

  await pool.pinConnectionBang(true);
  await (await pool.leaseConnection()).rollbackTransaction();
  expect(await pool.unpinConnectionBang()).toBe(false);
});

it("pin connection nesting", async () => {
  const pool = makePool();
  expect((await pool.leaseConnection()).currentTransaction()).toBeInstanceOf(NullTransaction);
  await pool.pinConnectionBang(true);
  expect((await pool.leaseConnection()).currentTransaction()).toBeInstanceOf(RealTransaction);
  await pool.pinConnectionBang(true);
  expect((await pool.leaseConnection()).currentTransaction()).toBeInstanceOf(SavepointTransaction);
  await pool.unpinConnectionBang();
  expect((await pool.leaseConnection()).currentTransaction()).toBeInstanceOf(RealTransaction);
  await pool.unpinConnectionBang();
  expect((await pool.leaseConnection()).currentTransaction()).toBeInstanceOf(NullTransaction);

  await assertRaises([RuntimeError], { match: /There isn't a pinned connection/ }, () =>
    pool.unpinConnectionBang(),
  );
});

it("pin connection nesting lock", async () => {
  const pool = makePool();
  await pool.pinConnectionBang(true);
  const actualLock = (await pool.leaseConnection()).lock;
  expect(actualLock).not.toBe(NullLock);

  await pool.pinConnectionBang(false);
  expect((await pool.leaseConnection()).lock).toBe(actualLock);

  await pool.unpinConnectionBang();
  expect((await pool.leaseConnection()).lock).toBe(actualLock);

  await pool.unpinConnectionBang();
  expect((await pool.leaseConnection()).lock.constructor).toBe(Monitor);
});

it("pin connection nesting lock inverse", async () => {
  const pool = makePool();
  await pool.pinConnectionBang(false);

  await pool.pinConnectionBang(true);
  const actualLock = (await pool.leaseConnection()).lock;
  expect(actualLock).not.toBe(NullLock);

  await pool.unpinConnectionBang();
  expect((await pool.leaseConnection()).lock).toBe(actualLock);

  await pool.unpinConnectionBang();
  expect((await pool.leaseConnection()).lock.constructor).toBe(Monitor);
});

it("inspect does not show secrets", async () => {
  const pool = makePool();
  expect(pool.inspect()).toMatch(
    /#<ActiveRecord::ConnectionAdapters::ConnectionPool env_name="\w+" role=:writing>/,
  );

  const readingPool = makeAmbientPool({}, { role: "reading", shard: "shard_one" });

  expect(readingPool.inspect()).toMatch(
    /#<ActiveRecord::ConnectionAdapters::ConnectionPool env_name="\w+" role=:reading shard=:shard_one>/,
  );
});

it("checkout callback error does not affect permanent lease and active connection state", async () => {
  const pool = makePool();
  const checkoutError = new StandardError("error during checkout");
  const procToRaise = () => {
    throw checkoutError;
  };
  AbstractAdapter.setCallback("checkout", "after", procToRaise);
  try {
    expect(pool.isPermanentLease()).toBeTruthy();
    expect(pool.isActiveConnection()).toBeFalsy();

    const error = await assertRaises([StandardError], {}, () => pool.leaseConnection());
    expect(error).toBe(checkoutError);

    expect(pool.isPermanentLease()).toBeTruthy();
    expect(pool.isActiveConnection()).toBeFalsy();
  } finally {
    (
      AbstractAdapter as unknown as { skipCallback(name: string, ...filterList: unknown[]): void }
    ).skipCallback("checkout", "after", procToRaise);
  }
});

class ErrorSubscriber {
  events: unknown[][] = [];

  report(
    error: unknown,
    {
      handled,
      severity,
      source,
      context,
    }: { handled: boolean; severity: unknown; source: string; context: unknown },
  ): void {
    this.events.push([error, handled, severity, source, context]);
  }
}

function newPoolWithOptions({
  async = true,
  ...options
}: { async?: boolean } & Record<string, unknown> = {}): ConnectionPool {
  const pool = makeAmbientPool(options);
  if (!async) rbObjIvarSet(pool, "@async_executor", null);
  return pool;
}

const now = () => Process.clockGettime(Process.CLOCK_MONOTONIC);

const maintain = (
  pool: ConnectionPool,
  selector: (conn: DatabaseAdapter) => boolean,
  work: (conn: DatabaseAdapter) => unknown,
) =>
  (
    pool as unknown as {
      sequentialMaintenance(
        selector: (conn: DatabaseAdapter) => boolean,
        work: (conn: DatabaseAdapter) => unknown,
      ): Promise<void>;
    }
  ).sequentialMaintenance(selector, work);

it("full pool blocking shares load interlock", async () => {
  const pool = makePool();
  rbObjIvarSet(pool, "@max_connections", 1);

  const loadInterlockLatch = new Concurrent.CountDownLatch();
  const connectionLatch = new Concurrent.CountDownLatch();

  let ableToGetConnection = false;
  let ableToLoad = false;

  const threadWithLoadInterlock = newThread(() =>
    Dependencies.interlock.running(async () => {
      loadInterlockLatch.countDown();
      await connectionLatch.wait();

      await pool.withConnection(() => {
        ableToGetConnection = true;
      });
    }),
  );

  const threadWithLastConnection = newThread(() =>
    pool.withConnection(async () => {
      connectionLatch.countDown();
      await loadInterlockLatch.wait();

      await assertDeprecated(
        /ActiveSupport::Dependencies::Interlock#loading is deprecated/,
        deprecator(),
        () =>
          Dependencies.interlock.loading(() => {
            ableToLoad = true;
          }),
      );
    }),
  );

  await threadWithLoadInterlock.join();
  await threadWithLastConnection.join();

  expect(ableToGetConnection).toBeTruthy();
  expect(ableToLoad).toBeTruthy();
});

it("min connections configuration", async () => {
  const pool = newPoolWithOptions({ minConnections: 1 });

  pool.activate();
  await pool.prepopulate();
  expect(pool.connections.length).toBe(1);
});

it("idle timeout configuration with min connections", async () => {
  const pool = newPoolWithOptions({ idleTimeout: "200", minConnections: 1 });
  const connections = [await pool.checkout(), await pool.checkout()];
  connections.forEach((conn) => pool.checkin(conn));

  connections.forEach((conn) => rbObjIvarSet(conn, "@idle_since", now() - 199));

  await pool.flush();
  expect(pool.connections.length).toBe(2);

  connections.forEach((conn) => rbObjIvarSet(conn, "@idle_since", now() - 201));

  await pool.flush();
  expect(pool.connections.length).toBe(1);
});

it("automatic activation", async () => {
  const pool = makePool();
  expect(pool.isActivated()).toBeFalsy();

  const ownConn = await pool.checkout();

  expect(pool.isActivated()).toBeFalsy();

  await newThread(async () => {
    const conn = await pool.checkout();

    expect(pool.isActivated()).toBeTruthy();
    pool.checkin(conn);
  }).join();

  pool.checkin(ownConn);

  expect(pool.isActivated()).toBeTruthy();

  await pool.flushBang();

  expect(pool.isActivated()).toBeFalsy();

  await newThread(async () => {
    pool.checkin(await pool.checkout());
  }).join();

  expect(pool.isActivated()).toBeTruthy();
});

it("prepopulate", async () => {
  const pool = newPoolWithOptions({ minConnections: 3, maxConnections: 3, async: false });

  expect(pool.connections.length).toBe(0);
  expect(pool.isActivated()).toBeFalsy();

  await pool.prepopulate();

  expect(pool.connections.length).toBe(0);
  pool.activate();

  expect(pool.isActivated()).toBeTruthy();
  await pool.prepopulate();

  expect(pool.connections.length).toBe(3);
});

it("preconnect", async () => {
  const pool = newPoolWithOptions({ minConnections: 3, maxConnections: 3, async: false });
  pool.activate();
  await pool.prepopulate();

  expect(pool.connections.length).toBe(3);
  pool.connections.forEach((conn) => {
    expect(conn.isConnected()).toBeFalsy();
  });

  await pool.preconnect();

  expect(pool.connections.length).toBe(3);
  pool.connections.forEach((conn) => {
    expect(conn.isConnected()).toBeTruthy();
  });
});

it("prepopulated connections have allow preconnect true", async () => {
  const pool = newPoolWithOptions({ minConnections: 2, maxConnections: 5, async: false });
  pool.activate();
  await pool.prepopulate();

  expect(pool.connections.length).toBe(2);
  pool.connections.forEach((conn) => {
    expect(conn.allowPreconnect).toBe(true);
  });
});

it("normal checkout connections have allow preconnect false", async () => {
  const pool = newPoolWithOptions({ minConnections: 0, maxConnections: 5, async: false });
  pool.activate();

  const conn = await pool.checkout();
  try {
    expect(conn.allowPreconnect).toBe(false);
  } finally {
    pool.checkin(conn);
  }
});

it("preconnect only connects allow preconnect connections", async () => {
  const pool = newPoolWithOptions({ minConnections: 2, maxConnections: 5, async: false });
  pool.activate();
  await pool.prepopulate();

  expect(pool.connections.length).toBe(2);

  const conn1 = await pool.checkout();
  const conn2 = await pool.checkout();

  const conn3 = await pool.checkout();
  expect(conn3.allowPreconnect).toBe(false);

  pool.checkin(conn1);
  pool.checkin(conn2);
  pool.checkin(conn3);

  expect(pool.connections.length).toBe(3);

  pool.connections.forEach((c) => {
    expect(c.isConnected()).toBeFalsy();
  });

  await pool.preconnect();

  const connectedCount = pool.connections.filter((c) => c.isConnected()).length;
  expect(connectedCount).toBe(2);

  expect(conn3.isConnected()).toBeFalsy();
});

it("max age", async () => {
  const pool = newPoolWithOptions({ maxAge: 10, poolJitter: 0, async: false });

  const conn = await pool.checkout();

  expect(conn.isConnected()).toBeFalsy();
  expect(conn.connectionAge).toBeNull();

  await conn.connectBang();

  expect(conn.isConnected()).toBeTruthy();
  expect(conn.connectionAge).toBeGreaterThanOrEqual(0);
  expect(conn.connectionAge).toBeLessThan(1);

  rbObjIvarSet(conn, "@connected_since", now() - 11);

  expect(conn.connectionAge).toBeGreaterThan(10);

  pool.checkin(conn);
  await pool.retireOldConnections();

  expect(conn.isConnected()).toBeFalsy();
});

it("max age with jitter", async () => {
  const pool = newPoolWithOptions({ maxAge: 20, poolJitter: 0, async: false });

  const conn = await pool.checkout();
  rbObjIvarSet(conn, "@pool_jitter", 0.5);

  expect(conn.isConnected()).toBeFalsy();
  expect(conn.connectionAge).toBeNull();

  await conn.connectBang();

  expect(conn.isConnected()).toBeTruthy();
  expect(conn.connectionAge).toBeGreaterThanOrEqual(0);
  expect(conn.connectionAge).toBeLessThan(1);

  rbObjIvarSet(conn, "@connected_since", now() - 11);

  expect(conn.connectionAge).toBeGreaterThan(10);

  pool.checkin(conn);
  await pool.retireOldConnections();

  expect(conn.isConnected()).toBeFalsy();
});

it("jitter calculated on new connections", async () => {
  const pool = newPoolWithOptions({ maxAge: 10, poolJitter: 0.5, async: false });

  const conns = [];
  for (let i = 0; i < 4; i++) conns.push(await pool.checkout());

  const observedJitters = conns.map((conn) => rbObjIvarGet(conn, "@pool_jitter") as number);

  expect(Math.min(...observedJitters)).toBeGreaterThanOrEqual(0.0);
  expect(Math.max(...observedJitters)).toBeGreaterThan(0.0);
  expect(Math.max(...observedJitters)).toBeLessThanOrEqual(0.5);
});

it("jitter evaluation", async () => {
  const pool = newPoolWithOptions({ maxAge: 10, poolJitter: 0.5, async: false });
  const conn = await pool.checkout();

  rbObjIvarSet(conn, "@pool_jitter", 0.25);

  expect(conn.poolJitter(100)).toBe(75);
});

it("explicit retirement", async () => {
  const pool = newPoolWithOptions({ maxAge: null, async: false });

  const conn = await pool.checkout();

  expect(conn.isConnected()).toBeFalsy();
  expect(conn.connectionAge).toBeNull();

  await conn.connectBang();

  expect(conn.isConnected()).toBeTruthy();
  expect(conn.connectionAge).toBeGreaterThanOrEqual(0);
  expect(conn.connectionAge).toBeLessThan(1);

  await pool.recycleBang();

  expect(conn.connectionAge).toBe(Infinity);

  pool.checkin(conn);
  await pool.retireOldConnections();

  expect(conn.isConnected()).toBeFalsy();
});

it("keepalive", async () => {
  const pool = newPoolWithOptions({ keepalive: 100, poolJitter: 0, async: false });
  const conn = await pool.checkout();
  await conn.connectBang();
  pool.checkin(conn);

  expect(conn.secondsSinceLastActivity).toBeLessThan(5);

  rbObjIvarSet(conn, "@last_activity", now() - 50);

  assertInDelta(50, conn.secondsSinceLastActivity!, 500);

  await pool.keepAlive();

  assertInDelta(50, conn.secondsSinceLastActivity!, 500);

  rbObjIvarSet(conn, "@last_activity", now() - 150);

  await pool.keepAlive();

  expect(conn.secondsSinceLastActivity).toBeLessThan(5);
});

it("keepalive with jitter", async () => {
  const pool = newPoolWithOptions({ keepalive: 200, poolJitter: 0, async: false });
  const conn = await pool.checkout();
  rbObjIvarSet(conn, "@pool_jitter", 0.5);
  await conn.connectBang();
  pool.checkin(conn);

  expect(conn.secondsSinceLastActivity).toBeLessThan(5);

  rbObjIvarSet(conn, "@last_activity", now() - 50);

  assertInDelta(50, conn.secondsSinceLastActivity!, 500);

  await pool.keepAlive();

  assertInDelta(50, conn.secondsSinceLastActivity!, 500);

  rbObjIvarSet(conn, "@last_activity", now() - 150);

  await pool.keepAlive();

  expect(conn.secondsSinceLastActivity).toBeLessThan(5);
});

it("keepalive notices problems", async (ctx) => {
  const pool = newPoolWithOptions({ keepalive: 100, poolJitter: 0, async: false });
  const conn = await pool.checkout();
  await conn.connectBang();
  pool.checkin(conn);

  const originalBrokenConnection = rbObjIvarGet(conn, "@raw_connection");

  expect(conn.isConnected()).toBeTruthy();

  await remoteDisconnect(conn, ctx);

  expect(rbObjIvarGet(conn, "@raw_connection")).toBe(originalBrokenConnection);

  await pool.keepAlive();

  expect(rbObjIvarGet(conn, "@raw_connection")).toBe(originalBrokenConnection);
  expect(conn.isConnected()).toBeTruthy();
  expect(await activePredicate(conn)).toBeFalsy();

  rbObjIvarSet(conn, "@last_activity", now() - 200);
  await pool.keepAlive();

  expect(conn.isConnected()).toBeFalsy();

  await pool.preconnect();

  expect(rbObjIvarGet(conn, "@raw_connection")).not.toBe(originalBrokenConnection);
  expect(conn.isConnected()).toBeTruthy();
  expect(await activePredicate(conn)).toBeTruthy();
});

it("idle through keepalive", async () => {
  let monotonicTime = now();
  const realClockGettime = Process.clockGettime.bind(Process);

  const stub = vi
    .spyOn(Process, "clockGettime")
    .mockImplementation((clockId: string, ...args: []) =>
      clockId === Process.CLOCK_MONOTONIC ? monotonicTime : realClockGettime(clockId, ...args),
    );
  try {
    const pool = newPoolWithOptions({
      keepalive: 0.1,
      poolJitter: 0,
      idleTimeout: 0.5,
      async: false,
      reapingFrequency: null,
    });
    const conn = await pool.checkout();
    await conn.connectBang();
    pool.checkin(conn);

    expect(conn.isConnected()).toBeTruthy();
    expect(conn.secondsSinceLastActivity).toBeLessThan(0.1);
    expect(conn.secondsIdle).toBeLessThan(0.1);

    monotonicTime += 0.2;

    expect(conn.secondsSinceLastActivity).toBeGreaterThan(0.1);
    expect(conn.secondsIdle).toBeGreaterThan(0.1);
    expect(conn.secondsIdle).toBeLessThan(0.5);

    await pool.keepAlive();
    await pool.flush();

    expect(conn.isConnected()).toBeTruthy();
    expect(conn.secondsSinceLastActivity).toBeLessThan(0.1);
    expect(conn.secondsIdle).toBeGreaterThan(0.1);
    expect(conn.secondsIdle).toBeLessThan(0.5);

    monotonicTime += 0.4;

    expect(conn.isConnected()).toBeTruthy();
    expect(conn.secondsSinceLastActivity).toBeGreaterThan(0.1);
    expect(conn.secondsIdle).toBeGreaterThan(0.5);

    await pool.keepAlive();
    await pool.flush();

    expect(conn.isConnected()).toBeFalsy();
  } finally {
    stub.mockRestore();
  }
});

it("disconnect closes in use connections when checkin fails", async () => {
  const pool = makePool();
  const connection = await pool.leaseConnection();
  await connection.connectBang();

  const checkinError = new StandardError("error during checkin");
  const procToRaise = () => {
    throw checkinError;
  };
  const subscriber = new ErrorSubscriber();
  ActiveSupport.errorReporter.subscribe(subscriber);
  AbstractAdapter.setCallback("checkin", "before", procToRaise);
  try {
    await assertNothingRaised(() => pool.disconnectBang());

    expect(connection.isConnected()).toBeFalsy();
    expect(pool.connections).toBeEmpty();
    expect(subscriber.events).toEqual([
      [checkinError, true, "warning", "active_record.connection_pool", {}],
    ]);
  } finally {
    (
      AbstractAdapter as unknown as { skipCallback(name: string, ...filterList: unknown[]): void }
    ).skipCallback("checkin", "before", procToRaise);
    ActiveSupport.errorReporter.unsubscribe(subscriber);
    await connection.disconnectBang().catch(() => null);
  }
});

it("disconnect continues when connection disconnect fails", async () => {
  const pool = makePool();
  const firstConnection = await pool.checkout();
  const secondConnection = await pool.checkout();
  const disconnectError = new StandardError("error during disconnect");
  const disconnected: DatabaseAdapter[] = [];
  const subscriber = new ErrorSubscriber();
  ActiveSupport.errorReporter.subscribe(subscriber);

  firstConnection.disconnectBang = async () => {
    disconnected.push(firstConnection);
    throw disconnectError;
  };
  secondConnection.disconnectBang = async () => {
    disconnected.push(secondConnection);
  };
  try {
    await assertNothingRaised(() => pool.disconnectBang());

    expect(disconnected).toEqual([firstConnection, secondConnection]);
    expect(pool.connections).toBeEmpty();
    expect(subscriber.events).toEqual([
      [disconnectError, true, "warning", "active_record.connection_pool", {}],
    ]);
  } finally {
    ActiveSupport.errorReporter.unsubscribe(subscriber);
    delete (firstConnection as Partial<DatabaseAdapter>).disconnectBang;
    delete (secondConnection as Partial<DatabaseAdapter>).disconnectBang;
    await firstConnection.disconnectBang();
    await secondConnection.disconnectBang();
  }
});

it("sequential maintenance loop is incremental", async () => {
  const pool = makePool();
  const workQueue: (() => unknown)[] = [];
  const workCollector = { post: (block: () => unknown) => workQueue.push(block) };

  const completionList: DatabaseAdapter[] = [];
  const selectionList: DatabaseAdapter[] = [];

  rbObjIvarSet(pool, "@max_connections", 3);
  rbObjIvarSet(pool, "@async_executor", workCollector);

  const conns = [await pool.checkout(), await pool.checkout(), await pool.checkout()];
  conns.forEach((conn) => pool.checkin(conn));

  const selector = (conn: DatabaseAdapter) => {
    expect(conn.isInUse()).toBeFalsy();
    expect(pool.numAvailableInQueue()).toBe(3);

    selectionList.push(conn);
    return true;
  };

  await maintain(pool, selector, (conn) => {
    expect(conn.isInUse()).toBeTruthy();
    expect(pool.numAvailableInQueue()).toBe(2);

    completionList.push(conn);
  });

  for (let i = 0; i < 4; i++) {
    expect(workQueue.length).toBe(1);
    await workQueue.shift()!();
    expect(pool.numAvailableInQueue()).toBe(3);
  }
  expect(workQueue.length).toBe(0);

  expect(completionList.length).toBe(3);
  expect(selectionList.length).toBe(3 * 4);
});

it("sequential maintenance can run inline", async () => {
  const pool = makePool();
  const completionList: DatabaseAdapter[] = [];
  const selectionList: DatabaseAdapter[] = [];

  rbObjIvarSet(pool, "@max_connections", 3);
  rbObjIvarSet(pool, "@async_executor", null);

  const conns = [await pool.checkout(), await pool.checkout(), await pool.checkout()];
  conns.forEach((conn) => pool.checkin(conn));

  const selector = (conn: DatabaseAdapter) => {
    expect(conn.isInUse()).toBeFalsy();
    expect(pool.numAvailableInQueue()).toBe(3);

    selectionList.push(conn);
    return true;
  };

  await maintain(pool, selector, (conn) => {
    expect(conn.isInUse()).toBeTruthy();
    expect(pool.numAvailableInQueue()).toBe(2);

    completionList.push(conn);
  });

  expect(pool.numAvailableInQueue()).toBe(3);

  expect(completionList.length).toBe(3);

  expect(selectionList.length).toBe(3 * 4);
});

it("unlimited connections with nil", async () => {
  const pool = newPoolWithOptions({ maxConnections: null });

  expect(pool.maxConnections).toBeNull();
  expect(pool.size).toBeNull();

  const connections: DatabaseAdapter[] = [];
  for (let i = 0; i < 10; i++) {
    connections.push(await pool.checkout());
  }

  expect(connections.length).toBe(10);
  connections.forEach((conn) => pool.checkin(conn));
});

it("unlimited connections with negative one", async () => {
  const pool = newPoolWithOptions({ maxConnections: -1 });

  expect(pool.maxConnections).toBeNull();
  expect(pool.size).toBeNull();

  const connections: DatabaseAdapter[] = [];
  for (let i = 0; i < 10; i++) {
    connections.push(await pool.checkout());
  }

  expect(connections.length).toBe(10);
  connections.forEach((conn) => pool.checkin(conn));
});

it("zero connections means zero limit", async () => {
  const pool = newPoolWithOptions({ maxConnections: 0 });

  expect(pool.maxConnections).toBe(0);
  expect(pool.size).toBe(0);

  const error = await assertRaises([ConnectionTimeoutError], {}, () => pool.checkout());
  expect(error.message).toMatch(/could not obtain a connection from the pool/);
});

it("unlimited connections stat reports nil size", () => {
  const pool = newPoolWithOptions({ maxConnections: null });

  const stat = pool.stat();
  expect(stat.size).toBeNull();
  expect(stat.connections).toBe(0);
  expect(stat.busy).toBe(0);
  expect(stat.idle).toBe(0);
});

it("checkout queues behind maintenance connections", async () => {
  const pool = newPoolWithOptions({ maxConnections: 3, reapingFrequency: null, async: false });

  const conn1 = await pool.checkout();
  const conn2 = await pool.checkout();
  pool.checkin(conn1);

  const maintenanceStarted = new Concurrent.Event();
  const maintenanceContinuing = new Concurrent.Event();
  const checkoutComplete = new Concurrent.Event();

  const maintenanceThread = newThread(async () => {
    let n = 0;

    await maintain(
      pool,
      () => true,
      async () => {
        maintenanceStarted.set();
        await maintenanceContinuing.wait();

        n += 1;
      },
    );

    return n;
  });

  await maintenanceStarted.wait();

  const checkoutThread = newThread(async () => {
    const conn = await pool.checkout();

    checkoutComplete.set();
    pool.checkin(conn);
    return conn;
  });

  await new Promise((resolve) => setTimeout(resolve, 10));

  expect(pool.numWaitingInQueue()).toBe(1);
  expect(checkoutComplete.isSet()).toBeFalsy();

  maintenanceContinuing.set();

  expect(await checkoutThread.value()).toBe(conn1);

  expect(pool.connections.length).toBe(2);

  expect(await maintenanceThread.value()).toBe(1);

  pool.checkin(conn2);
});

describe("ConnectionPoolThreadTest", () => {
  const previousIsolationLevel = IsolatedExecutionState.isolationLevel!;
  beforeEach(() => {
    IsolatedExecutionState.isolationLevel = "thread";
  });
  afterEach(() => {
    IsolatedExecutionState.isolationLevel = previousIsolationLevel;
  });

  it("lock thread allow fiber reentrency", async () => {
    const pool = makePool();
    const connection = await pool.checkout();
    connection.setLockThread(IsolatedExecutionState.context());
    await connection.transaction(async () => {
      const enumerator = new Enumerator(
        block(async (yielder: { yield(value: number): unknown }) => {
          await connection.transaction(async () => {
            await yielder.yield(1);
          });
        }),
      );
      expect(await enumerator.next()).toEqual(1);
    });
  });

  it("disconnect and clear reloadable connections are able to preempt other waiting threads", async () => {
    await withSingleConnectionPool({ checkoutTimeout: 1.0 }, async (pool) => {
      for (const groupActionMethod of [
        "disconnect",
        "disconnectBang",
        "clearReloadableConnections",
        "clearReloadableConnectionsBang",
      ]) {
        const conn = await pool.leaseConnection();
        const secondThreadDone = new Concurrent.Event();
        let firstThread: Thread<unknown> | undefined;
        let secondThread: Thread<unknown> | undefined;

        try {
          firstThread = newThread(() => pool.withConnection(() => secondThreadDone.wait()));

          while (pool.numWaitingInQueue() !== 1) await passTo(firstThread);

          secondThread = newThread(async () => {
            await rbFSend(pool, groupActionMethod);
            secondThreadDone.set();
          });

          while (pool.numWaitingInQueue() !== 2) await passTo(secondThread);

          pool.checkin(conn);

          expect(
            await secondThread.join(2),
            `${groupActionMethod} is not able to preempt other waiting threads`,
          ).toBeTruthy();
        } finally {
          const failed = !secondThreadDone.isSet();

          if (failed) {
            secondThreadDone.set();

            await firstThread?.join(2);
            await secondThread?.join(2);
          }

          // eslint-disable-next-line no-unsafe-finally -- Ruby's `ensure` raises here (connection_pool_test.rb:772).
          if (!(await firstThread!.join(10))) throw new RuntimeError("first_thread got stuck");
          // eslint-disable-next-line no-unsafe-finally -- Ruby's `ensure` raises here (connection_pool_test.rb:773).
          if (!(await secondThread!.join(10))) throw new RuntimeError("second_thread got stuck");
        }
      }
    });
  });

  it("clear reloadable connections creates new connections for waiting threads if necessary", async () => {
    await withSingleConnectionPool({ checkoutTimeout: 1.0 }, async (pool) => {
      const conn = await pool.leaseConnection();
      conn.requiresReloading = () => true;

      const stuckThread = newThread(() => pool.withConnection(() => {}));

      while (pool.numWaitingInQueue() !== 1) await passTo(stuckThread);

      await pool.clearReloadableConnections();

      if (!(await stuckThread.join(2))) {
        expect.fail(
          "clear_reloadable_connections must not let other connection waiting threads get stuck in queue",
        );
      }

      expect(pool.numWaitingInQueue()).toBe(0);
    });
  });

  it("full pool blocks", async () => {
    const pool = makePool();
    const cs = [];
    for (let i = 0; i < pool.size!; i++) cs.push(await pool.checkout());
    const t = newThread(() => pool.checkout());

    while (pool.numWaitingInQueue() !== 1) await passTo(t);

    const connection = cs[0];
    await connection.close();
    expect(await t.value()).toBe(connection);
  });

  it("full pool blocking shares load interlock", async () => {
    const pool = makePool();
    rbObjIvarSet(pool, "@max_connections", 1);

    const loadInterlockLatch = new Concurrent.CountDownLatch();
    const connectionLatch = new Concurrent.CountDownLatch();

    let ableToGetConnection = false;
    let ableToLoad = false;

    const threadWithLoadInterlock = newThread(() =>
      Dependencies.interlock.running(async () => {
        loadInterlockLatch.countDown();
        await connectionLatch.wait();

        await pool.withConnection(() => {
          ableToGetConnection = true;
        });
      }),
    );

    const threadWithLastConnection = newThread(() =>
      pool.withConnection(async () => {
        connectionLatch.countDown();
        await loadInterlockLatch.wait();

        await assertDeprecated(
          /ActiveSupport::Dependencies::Interlock#loading is deprecated/,
          deprecator(),
          () =>
            Dependencies.interlock.loading(() => {
              ableToLoad = true;
            }),
        );
      }),
    );

    await threadWithLoadInterlock.join();
    await threadWithLastConnection.join();

    expect(ableToGetConnection).toBeTruthy();
    expect(ableToLoad).toBeTruthy();
  });

  it("removing releases latch", async () => {
    const pool = makePool();
    const cs = [];
    for (let i = 0; i < pool.size!; i++) cs.push(await pool.checkout());
    const t = newThread(() => pool.checkout());

    while (pool.numWaitingInQueue() !== 1) await passTo(t);

    const connection = cs[0];
    await pool.remove(connection);
    assertRespondTo(await t.value(), "execute");
    await connection.close();
  });

  it("checkout fairness", async () => {
    const pool = makePool();
    pool.checkoutTimeout = 5;
    rbObjIvarSet(pool, "@max_connections", 10);
    const expected = Array.from({ length: pool.size! }, (_, i) => i + 1);
    const conns = [];
    for (const _ of expected) conns.push(await pool.checkout());
    const mutex = new Mutex();
    const order: number[] = [];
    const errors: unknown[] = [];
    const disposeHeldConnections = new Concurrent.Event();

    const threads = [];
    for (const i of expected) {
      const t = newThread(async () => {
        try {
          await pool.checkout();
          await mutex.synchronize(() => order.push(i));

          await disposeHeldConnections.wait();
        } catch (e) {
          await mutex.synchronize(() => errors.push(e));
        }
      });
      while (pool.numWaitingInQueue() !== i) await passTo(t);
      threads.push(t);
    }

    for (const conn of conns) {
      pool.checkin(conn);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    disposeHeldConnections.set();
    for (const t of threads) await t.join();

    // eslint-disable-next-line blazetrails/no-conditional-in-test -- mirrors Rails' `raise errors.first if errors.any?` (connection_pool_test.rb:462)
    if (errors.length > 0) throw errors[0];

    expect(order).toEqual(expected);
  });

  it("checkout fairness by group", async () => {
    const pool = makePool();
    const groupWaitTimeout = 5;
    pool.checkoutTimeout = groupWaitTimeout + 1;
    rbObjIvarSet(pool, "@max_connections", 10);
    const conns: DatabaseAdapter[] = [];
    for (let i = 1; i <= 10; i++) conns.push(await pool.checkout());
    const mutex = new Mutex();
    const successes: number[] = [];
    const errors: unknown[] = [];
    const disposeHeldConnections = new Concurrent.Event();

    const makeThread = async (i: number) => {
      const t = newThread(async () => {
        try {
          await pool.checkout();
          await mutex.synchronize(() => successes.push(i));

          await disposeHeldConnections.wait();
        } catch (e) {
          await mutex.synchronize(() => errors.push(e));
        }
      });
      while (pool.numWaitingInQueue() !== i) await passTo(t);
      return t;
    };

    const group1 = [];
    for (let i = 1; i <= 5; i++) group1.push(await makeThread(i));
    const group2 = [];
    for (let i = 6; i <= 10; i++) group2.push(await makeThread(i));

    const checkin = (n: number) => {
      for (let k = 0; k < n; k++) {
        const c = conns.pop()!;
        pool.checkin(c);
      }
    };

    checkin(group1.length);

    await WaitForTestHelper.waitFor(
      { message: "group1 threads did not finish", timeout: groupWaitTimeout, interval: 0.1 },
      () => mutex.synchronize(() => successes.length + errors.length === group1.length),
    );

    const winners = await mutex.synchronize(() => [...successes]);
    checkin(group2.length);

    disposeHeldConnections.set();
    for (const t of group1) await t.join();
    for (const t of group2) await t.join();

    expect(winners.sort((a, b) => a - b)).toEqual(Array.from(group1, (_, i) => i + 1));

    // eslint-disable-next-line blazetrails/no-conditional-in-test -- mirrors Rails' `if errors.any?` (connection_pool_test.rb:528)
    if (errors.length > 0) {
      throw errors[0];
    }
  });

  it("concurrent connection establishment", async () => {
    const pool = makePool();
    expect(pool.connections.length).toBeLessThanOrEqual(1);

    const allThreadsInNewConnection = new Concurrent.CountDownLatch(
      pool.size! - pool.connections.length,
    );
    const allGo = new Concurrent.CountDownLatch();

    Object.assign(rbObjSingletonClass(pool).prototype, {
      async newConnection(this: ConnectionPool) {
        allThreadsInNewConnection.countDown();
        await allGo.wait();
        return ConnectionPool.prototype.newConnection.call(this);
      },
    });

    const connectingThreads: Thread<unknown>[] = [];
    for (let i = 0; i < pool.size!; i++) {
      connectingThreads.push(newThread(() => pool.checkout()));
    }

    try {
      await Timeout.timeout(5, undefined, undefined, async () => {
        await allThreadsInNewConnection.wait();
      });
    } catch (error) {
      if (!(error instanceof Timeout.Error)) throw error;
      expect.fail(
        "pool unable to establish connections concurrently or implementation has " +
          "changed, this test then needs to patch a different :new_connection method",
      );
    } finally {
      allGo.countDown();
      for (const thread of connectingThreads) await thread.join();
    }
  });

  it("checkout queues behind maintenance connections", async () => {
    const pool = newPoolWithOptions({ maxConnections: 3, reapingFrequency: null, async: false });

    const conn1 = await pool.checkout();
    const conn2 = await pool.checkout();
    pool.checkin(conn1);

    const maintenanceStarted = new Concurrent.Event();
    const maintenanceContinuing = new Concurrent.Event();
    const checkoutComplete = new Concurrent.Event();

    const maintenanceThread = newThread(async () => {
      let n = 0;

      await maintain(
        pool,
        () => true,
        async () => {
          maintenanceStarted.set();
          await maintenanceContinuing.wait();

          n += 1;
        },
      );

      return n;
    });

    await maintenanceStarted.wait();

    const checkoutThread = newThread(async () => {
      const conn = await pool.checkout();

      checkoutComplete.set();
      pool.checkin(conn);
      return conn;
    });

    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(pool.numWaitingInQueue()).toBe(1);
    expect(checkoutComplete.isSet()).toBeFalsy();

    maintenanceContinuing.set();

    expect(await checkoutThread.value()).toBe(conn1);

    expect(pool.connections.length).toBe(2);

    expect(await maintenanceThread.value()).toBe(1);

    pool.checkin(conn2);
  });

  it("checkout queued behind maintenance respects checkout timeout", async () => {
    const pool = newPoolWithOptions({
      maxConnections: 3,
      checkoutTimeout: 0.1,
      reapingFrequency: null,
      async: false,
    });

    const conn1 = await pool.checkout();
    const conn2 = await pool.checkout();
    pool.checkin(conn1);

    const maintenanceStarted = new Concurrent.Event();
    const maintenanceContinuing = new Concurrent.Event();

    const maintenanceThread = newThread(() =>
      maintain(
        pool,
        () => true,
        async () => {
          maintenanceStarted.set();
          await maintenanceContinuing.wait();
        },
      ),
    );
    try {
      await maintenanceStarted.wait();

      const checkoutThread = newThread(() => pool.checkout());
      checkoutThread.reportOnException = false;

      await assertRaises([ConnectionTimeoutError], {}, async () => {
        if (!(await checkoutThread.join(1))) {
          expect.fail(
            "checkout blocked well beyond the pool's configured checkout_timeout of 0.1s",
          );
        }
      });
    } finally {
      maintenanceContinuing.set();
      await maintenanceThread.join(2);
      pool.checkin(conn2);
    }
  });

  it("disconnect and clear reloadable connections attempt to wait for threads to return their conns", async () => {
    const pool = makePool();
    pool.checkoutTimeout = 1.0;
    for (const groupActionMethod of [
      "disconnect",
      "disconnectBang",
      "clearReloadableConnections",
      "clearReloadableConnectionsBang",
    ]) {
      let thread: Thread<unknown> | null = null;
      let timedJoinResult: Thread<unknown> | null = null;
      try {
        await pool.withConnection(async () => {
          thread = newThread(() => rbFSend(pool, groupActionMethod));

          timedJoinResult = await thread.join(0.3);
          expect(timedJoinResult).toBeNull();

          expect(pool.isActiveConnection()).toBeTruthy();
        });
      } finally {
        if (thread && !timedJoinResult) await (thread as Thread<unknown>).join();
      }
    }
  });
});
