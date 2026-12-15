import { describe, it, beforeEach, afterEach, expect, vi } from "vitest";
import {
  assertDifference,
  assertNoDifference,
  assertPredicate,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { captureNotifications } from "@blazetrails/activesupport/testing/notification-assertions";
import { rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { runWithoutConnection } from "../../../support/connection-helper.js";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { leaseMysqlAdapter, Mysql2Adapter } from "./test-helper.js";
import { fixtures } from "../../../support/use-fixtures.js";
import { currentAdapter } from "../../../support/adapter-helper.js";
import { Base } from "../../../../lib/base.js";
import {
  StatementTimeout,
  QueryAborted,
  ConnectionFailed,
  Deadlocked,
  LockWaitTimeout,
  QueryCanceled,
} from "../../../../lib/errors.js";

class Sample extends Base {
  declare id: number;
  declare value: number | null;
  static {
    this.tableName = "samples";
  }
}

function countDownLatch(): { countDown: () => void; wait: () => Promise<void> } {
  let countDown!: () => void;
  const latch = new Promise<void>((r) => {
    countDown = r;
  });
  return { countDown, wait: () => latch };
}

function cyclicBarrier(parties: number): { wait: () => Promise<void> } {
  let count = 0;
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });
  return {
    wait: () => {
      if (++count >= parties) release();
      return gate;
    },
  };
}

describe.runIf(currentAdapter("Mysql2Adapter"))("Mysql2Adapter", () => {
  let adapter: Mysql2Adapter;
  beforeEach(async () => {
    adapter = await leaseMysqlAdapter();
  });

  describe("TransactionTest", () => {
    fixtures([], { useTransactionalTests: false });

    beforeEach(async () => {
      await adapter.clearCacheBang();

      await adapter.transaction(async () => {
        await adapter.dropTable("samples", { ifExists: true });
        await adapter.createTable("samples", {}, (t) => {
          t.integer("value");
        });
      });

      await Sample.resetColumnInformation();
    });
    afterEach(async () => {
      await (await Base.leaseConnection()).dropTable("samples", { ifExists: true });
    });

    it("raises Deadlocked when a deadlock is encountered", async () => {
      const connection = await Sample.leaseConnection();
      await assertRaises([Deadlocked], {}, async () => {
        const barrier = cyclicBarrier(2);

        const s1 = await Sample.create({ value: 1 });
        const s2 = await Sample.create({ value: 2 });

        const thread = new Thread(() =>
          Sample.transaction(async () => {
            await s1.lockBang();
            await barrier.wait();
            await s2.update({ value: 1 });
          }),
        );

        try {
          await Sample.transaction(async () => {
            await s2.lockBang();
            await barrier.wait();
            await s1.update({ value: 2 });
          });
        } finally {
          await thread.join();
        }
      });
      assertPredicate(connection, (c) => c.active());
    });

    it("raises LockWaitTimeout when lock wait timeout exceeded", async () => {
      await assertRaises([LockWaitTimeout], {}, async () => {
        const s = await Sample.createBang({ value: 1 });
        const latch1 = countDownLatch();
        const latch2 = countDownLatch();

        const thread = new Thread(() =>
          Sample.transaction(async () => {
            await Sample.lock().find(s.id);
            latch1.countDown();
            await latch2.wait();
          }),
        );

        try {
          await Sample.transaction(async () => {
            await latch1.wait();
            await (await Sample.leaseConnection()).execute("SET innodb_lock_wait_timeout = 1");
            await Sample.lock().find(s.id);
          });
        } finally {
          await (await Sample.leaseConnection()).execute("SET innodb_lock_wait_timeout = DEFAULT");
          latch2.countDown();
          await thread.join();
        }
      });
    });

    it("raises StatementTimeout when statement timeout exceeded", async (ctx) => {
      ctx.skip((await adapter.showVariable("max_execution_time")) == null);
      const error = await assertRaises([StatementTimeout], {}, async () => {
        const s = await Sample.createBang({ value: 1 });
        const latch1 = countDownLatch();
        const latch2 = countDownLatch();

        const thread = new Thread(() =>
          Sample.transaction(async () => {
            await Sample.lock().find(s.id);
            latch1.countDown();
            await latch2.wait();
          }),
        );

        try {
          await Sample.transaction(async () => {
            await latch1.wait();
            await (await Sample.leaseConnection()).execute("SET max_execution_time = 1");
            await Sample.lock().find(s.id);
          });
        } finally {
          await (await Sample.leaseConnection()).execute("SET max_execution_time = DEFAULT");
          latch2.countDown();
          await thread.join();
        }
      });
      expect(error).toBeInstanceOf(QueryAborted);
    });

    it("raises QueryCanceled when canceling statement due to user request", async () => {
      const error = await assertRaises([QueryCanceled], {}, async () => {
        const s = await Sample.createBang({ value: 1 });
        const latch = countDownLatch();

        const thread = new Thread(() =>
          Sample.transaction(async () => {
            await Sample.lock().find(s.id);
            latch.countDown();
            await new Promise<void>((r) => setTimeout(r, 500));
            const conn = await Sample.leaseConnection();
            const pid = await conn.queryValue(
              "SELECT id FROM information_schema.processlist WHERE info LIKE '% FOR UPDATE'",
            );
            await conn.execute(`KILL QUERY ${pid}`);
          }),
        );

        try {
          await Sample.transaction(async () => {
            await latch.wait();
            await Sample.lock().find(s.id);
          });
        } finally {
          await thread.join();
        }
      });
      expect(error).toBeInstanceOf(QueryAborted);
    });

    it("begins isolated transactions with separate queries if multi statement disabled", async () => {
      const connection = (await Sample.leaseConnection()) as unknown as Mysql2Adapter;
      await connection.connectBang();

      vi.spyOn(connection._rawConnection!, "setServerOption").mockImplementation(() => {
        expect.fail("Server option changed!");
      });
      try {
        const queries = (
          await captureNotifications("sql.active_record", () =>
            connection.beginIsolatedDbTransaction(":read_committed"),
          )
        ).map((event) => (event.payload as { sql: string }).sql);

        expect(queries).toEqual(["SET TRANSACTION ISOLATION LEVEL READ COMMITTED", "BEGIN"]);
      } finally {
        vi.restoreAllMocks();
        await connection?.rollbackDbTransaction();
      }
    });

    it("begins isolated transactions with one query if multi statement enabled", async () => {
      await runWithoutConnection(async (origConnection) => {
        await Base.establishConnection({ ...origConnection, flags: ["MULTI_STATEMENTS"] });

        const connection = (await Sample.leaseConnection()) as unknown as Mysql2Adapter;
        await connection.maxAllowedPacket();

        vi.spyOn(connection._rawConnection!, "setServerOption").mockImplementation(() => {
          expect.fail("Server option changed!");
        });
        try {
          const queries = (
            await captureNotifications("sql.active_record", () =>
              connection.beginIsolatedDbTransaction(":read_committed"),
            )
          ).map((event) => (event.payload as { sql: string }).sql);

          expect(queries).toEqual(["SET TRANSACTION ISOLATION LEVEL READ COMMITTED;\nBEGIN"]);
        } finally {
          vi.restoreAllMocks();
          await connection?.rollbackDbTransaction();
        }
      });
    });

    it("reconnect preserves isolation level", async () => {
      const pool = Sample.connectionPool();
      const connection = await Sample.leaseConnection();
      try {
        await Sample.transaction(async () => {
          await connection.materializeTransactions();
          await assertNoDifference(
            () => Sample.count(),
            null,
            async () => void (await new Thread(() => Sample.createBang({ value: 1 })).join()),
          );
        });

        await Sample.transaction(
          async () => {
            await connection.materializeTransactions();
            await assertDifference(
              () => Sample.count(),
              +1,
              null,
              async () => void (await new Thread(() => Sample.createBang({ value: 1 })).join()),
            );
          },
          { isolation: ":read_committed" },
        );

        let firstBeginFailed = false;
        const singletonClass = rbObjSingletonClass(connection) as typeof Mysql2Adapter;
        const superclass = Object.getPrototypeOf(singletonClass.prototype) as Mysql2Adapter;
        singletonClass.prototype.performQuery = async function (rawConnection, sql, ...args) {
          if (sql.includes("BEGIN") && !firstBeginFailed) {
            firstBeginFailed = true;
            throw new ConnectionFailed("Simulated failure");
          }
          return superclass.performQuery.call(this, rawConnection, sql, ...args);
        };

        await Sample.transaction(
          async () => {
            await connection.materializeTransactions();
            await assertDifference(
              () => Sample.count(),
              +1,
              null,
              async () => void (await new Thread(() => Sample.createBang({ value: 1 })).join()),
            );
          },
          { isolation: ":read_committed" },
        );

        expect(firstBeginFailed).toBeTruthy();
      } finally {
        await pool.remove(connection);
        await connection.disconnectBang();
        Sample.releaseConnection();
      }
    });
  });
});
