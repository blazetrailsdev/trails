import { describe, expect, it, vi } from "vitest";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { assertNotPredicate, assertPredicate } from "@blazetrails/activesupport/testing/assertions";
import { Concurrent } from "@blazetrails/ruby-compat/concurrent/map";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Base } from "../../lib/index.js";
import type { ConnectionPool } from "../../lib/connection-adapters/abstract/connection-pool.js";
import { fixtures } from "../support/use-fixtures.js";
import { WaitForTestHelper } from "./helper.js";

const { waitFor } = WaitForTestHelper;

class FakeAsyncExecutor {
  readonly threads: Thread[] = [];
  private _mutex = new Mutex();
  private _scheduledTaskCount = 0;
  private _completedTaskCount = 0;

  post(block: () => unknown): void {
    this._mutex.synchronize(() => {
      this._scheduledTaskCount += 1;
    });

    this.threads.push(
      new Thread(async () => {
        try {
          await block();
        } finally {
          this._mutex.synchronize(() => {
            this._completedTaskCount += 1;
          });
        }
      }),
    );
  }

  get scheduledTaskCount(): number {
    return this._mutex.synchronize(() => this._scheduledTaskCount) as number;
  }

  get completedTaskCount(): number {
    return this._mutex.synchronize(() => this._completedTaskCount) as number;
  }
}

describe("TestCaseLeakCheckTest", () => {
  const { self } = fixtures({}, { useTransactionalTests: false });

  it("check connection leaks does not report connections held for reaper maintenance", async () => {
    await self().withTemporaryConnectionPool(async () => {
      const pool = Base.connectionPool() as ConnectionPool & Record<string, any>;

      const conn = await pool.checkout();
      let maintenanceThread: Thread | undefined;
      const releaseMaintenance = new Concurrent.Event();
      try {
        await conn.selectValue("SELECT 1");
        pool.checkin(conn);

        expect(conn).not.toBeNull();

        const leakCheckAttempted = new Concurrent.Event();

        maintenanceThread = new Thread(async () => {
          Thread.current().name = "AR Pool Reaper";

          await pool.reaperLock(async () => {
            pool["checkoutForMaintenance"](conn);
            await releaseMaintenance.wait();
            pool["returnFromMaintenance"](conn);
          });
        });

        await waitFor(
          { message: "connection was not checked out for maintenance", timeout: 1 },
          () => conn.isInUse(),
        );
        expect(conn.owner).not.toBe(IsolatedExecutionState.context);

        const originalReaperLockMethod = pool.reaperLock.bind(pool);

        const stub = vi.spyOn(pool, "reaperLock").mockImplementation(((block: () => unknown) => {
          leakCheckAttempted.set();
          return originalReaperLockMethod(block as () => Promise<unknown>);
        }) as typeof pool.reaperLock);
        let leakCheckThread: Thread | undefined;
        try {
          leakCheckThread = new Thread(() => self().checkConnectionLeaks([pool]));

          await waitFor(
            { message: "leak check did not reach the reaper lock", timeout: 1 },
            () => !leakCheckThread!.isAlive() || leakCheckAttempted.wait(0),
          );

          releaseMaintenance.set();
          await expect(Promise.resolve(leakCheckThread.value())).resolves.not.toThrow();
        } finally {
          releaseMaintenance.set();
          await leakCheckThread?.join();
          stub.mockRestore();
        }
      } finally {
        releaseMaintenance.set();
        await maintenanceThread?.join();

        if (conn.isInUse()) {
          conn.stealBang();
          pool.checkin(conn);
        }
      }
    });
  });

  it("check connection leaks does not report connections held for async reaper maintenance", async () => {
    await self().withTemporaryConnectionPool(async () => {
      const pool = Base.connectionPool() as ConnectionPool & Record<string, any>;
      const originalAsyncExecutor = pool.asyncExecutor;

      const asyncExecutor = new FakeAsyncExecutor();
      (pool as { asyncExecutor: unknown }).asyncExecutor = asyncExecutor;

      const conn = await pool.checkout();
      const releaseMaintenance = new Concurrent.Event();
      try {
        await conn.selectValue("SELECT 1");
        pool.checkin(conn);

        const maintenanceStarted = new Concurrent.Event();

        await pool.reaperLock(async () => {
          await pool["sequentialMaintenance"](
            (candidate: unknown) => candidate === conn,
            async () => {
              maintenanceStarted.set();
              await releaseMaintenance.wait();
            },
          );
        });

        await maintenanceStarted.wait();
        assertPredicate(conn, (c) => c.isInUse());
        expect(conn.owner).not.toBe(IsolatedExecutionState.context);

        const testCase = self();
        const originalWaitMethod = testCase.waitForPoolMaintenance.bind(testCase);

        const stub = vi
          .spyOn(testCase, "waitForPoolMaintenance")
          .mockImplementation(async (waitingPool: ConnectionPool) => {
            if (waitingPool === pool) {
              assertPredicate(conn, (c) => c.isInUse());
              releaseMaintenance.set();
              await originalWaitMethod(waitingPool);
              assertNotPredicate(conn, (c) => c.isInUse());
            } else {
              await originalWaitMethod(waitingPool);
            }
          });
        try {
          await testCase.checkConnectionLeaks([pool]);
        } finally {
          stub.mockRestore();
        }
      } finally {
        releaseMaintenance.set();
        for (const thread of asyncExecutor.threads) await thread.join();
        (pool as { asyncExecutor: unknown }).asyncExecutor = originalAsyncExecutor;

        if (conn.isInUse()) {
          conn.stealBang();
          pool.checkin(conn);
        }
      }
    });
  });
});
