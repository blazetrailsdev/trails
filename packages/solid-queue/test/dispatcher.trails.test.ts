import { rbFSleep as sleep } from "@blazetrails/ruby-compat";
import { Event } from "@blazetrails/ruby-compat/concurrent/event";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import "./support/dummy-application.js";
import "./test-helper.js";
import {
  permanentConnectionCheckout,
  setPermanentConnectionCheckout,
} from "@blazetrails/activerecord/active-record";
import { seconds } from "@blazetrails/activesupport";
import { Dispatcher, Job, Process, Semaphore, SolidQueueAdapter, Worker } from "../lib/index.js";
import { ApplicationJob } from "./support/application-job.js";
import { AddToBufferJob, JobBuffer } from "./support/add-to-buffer-job.js";
import { loadAppSchema } from "./support/queue-schema.js";

describe("SolidQueue::Dispatcher (trails)", () => {
  let oldPermanentConnectionCheckout: ReturnType<typeof permanentConnectionCheckout>;

  beforeAll(async () => {
    await loadAppSchema();
    ApplicationJob.queueAdapter = new SolidQueueAdapter();
    oldPermanentConnectionCheckout = permanentConnectionCheckout();
    setPermanentConnectionCheckout(true);
  });

  afterAll(async () => {
    setPermanentConnectionCheckout(oldPermanentConnectionCheckout);
    JobBuffer.values.length = 0;
    await Job.destroyAll();
    await Process.destroyAll();
  });

  it("performs a job enqueued with wait: only after its time", async () => {
    const dispatcher = new Dispatcher({ pollingInterval: 0.05, batchSize: 10 });
    const worker = new Worker({ queues: "background", threads: 1, pollingInterval: 0.05 });
    try {
      await AddToBufferJob.set({ wait: seconds(2) }).performLater("later");
      await dispatcher.start();
      await worker.start();

      await sleep(0.2);
      expect(JobBuffer.values).toEqual([]);

      const end = Date.now() + 4000;
      while (Date.now() < end && JobBuffer.values.length === 0) await sleep(0.05);
      expect(JobBuffer.values).toEqual(["later"]);
    } finally {
      await worker.stop();
      await dispatcher.stop();
    }
  });

  it("a maintenance run that outlives stop holds no connection when the test ends", async () => {
    const pool = Semaphore.connectionPool();
    const unpin = pool.unpinConnectionBang.bind(pool);
    const unpinned = new Event();
    const leased = new Event();
    const running = new Event();
    onTestFinished(() => {
      vi.restoreAllMocks();
      expect([unpinned.isSet(), leased.isSet()]).toEqual([true, true]);
    });
    vi.spyOn(Semaphore, "expired").mockReturnValueOnce({
      inBatches: async () => {
        running.set();
        await unpinned.wait(0.5);
        await Semaphore.leaseConnection();
        leased.set();
        await sleep(0.2);
      },
    } as unknown as ReturnType<typeof Semaphore.expired>);
    vi.spyOn(pool, "unpinConnectionBang").mockImplementationOnce(async () => {
      const clean = await unpin();
      unpinned.set();
      await leased.wait();
      return clean;
    });

    const dispatcher = new Dispatcher({ pollingInterval: 0.05, batchSize: 10 });
    await dispatcher.start();
    await running.wait();
    await dispatcher.stop();
  });
});
