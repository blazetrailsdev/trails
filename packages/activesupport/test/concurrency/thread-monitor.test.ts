import { describe, it, beforeEach } from "vitest";
import { Concurrent } from "@blazetrails/ruby-compat/concurrent/map";
import { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { block } from "@blazetrails/ruby-compat/hash";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { ThreadMonitor } from "../../lib/concurrency/thread-monitor.js";
import { assert, assertEqual, assertNot, assertRaises } from "../../lib/testing/assertions.js";

describe("ThreadMonitorTest", () => {
  let monitor: ThreadMonitor;

  beforeEach(() => {
    monitor = new ThreadMonitor();
  });

  it("synchronize blocks other threads", async () => {
    let blocked = false;
    const readyLatch = new Concurrent.CountDownLatch();
    const blockedLatch = new Concurrent.CountDownLatch();

    const thread1 = new Thread(() =>
      monitor.synchronize(async () => {
        readyLatch.countDown();
        await blockedLatch.wait();
        await new Promise((resolve) => setTimeout(resolve, 100));
      }),
    );

    const thread2 = new Thread(async () => {
      await readyLatch.wait();
      await monitor.synchronize(() => {
        blocked = true;
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    assertNot(blocked, "Thread should be blocked waiting for monitor");

    blockedLatch.countDown();
    await thread1.join();
    await thread2.join();

    assert(blocked, "Thread should have acquired monitor after first thread released it");
  });

  it("reentrant locking", async () => {
    let count = 0;
    await monitor.synchronize(async () => {
      count += 1;
      await monitor.synchronize(async () => {
        count += 1;
        await monitor.synchronize(() => {
          count += 1;
        });
      });
    });
    assertEqual(3, count);
  });

  // PERMANENT-SKIP: packages/activesupport/CLAUDE.md, "A thread-owned lock is owned by the Fiber (`ThreadMonitor`)".
  it.skip("lock owned by current thread", async () => {
    await monitor.synchronize(async () => {
      const enumerator = new Enumerator(
        block(async (yielder: { yield(value: number): unknown }) => {
          await monitor.synchronize(async () => {
            await yielder.yield(42);
          });
        }),
      );
      assertEqual(42, await enumerator.next());
    });
  });

  it("exception handling releases lock", async () => {
    let exceptionRaised = false;
    let subsequentLockAcquired = false;

    try {
      await monitor.synchronize(() => {
        throw new Error("test exception");
      });
    } catch {
      exceptionRaised = true;
    }

    assert(exceptionRaised);

    await monitor.synchronize(() => {
      subsequentLockAcquired = true;
    });

    assert(subsequentLockAcquired);
  });

  it("thread error on wrong thread unlock", async () => {
    await monitor.synchronize(async () => {
      const thread = new Thread(() =>
        assertRaises([ThreadError], {}, () =>
          (monitor as unknown as { monExit(): void }).monExit(),
        ),
      );
      await thread.join();
    });
  });
});
