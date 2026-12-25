import { TopLevel, constSet, rbFSleep as sleep } from "@blazetrails/ruby-compat";
import { specType } from "@blazetrails/activesupport/testing/autorun";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import "./support/dummy-application.js";
import "./test-helper.js";
import {
  permanentConnectionCheckout,
  setPermanentConnectionCheckout,
} from "@blazetrails/activerecord/active-record";
import { seconds } from "@blazetrails/activesupport";
import {
  BlockedExecution,
  Dispatcher,
  Job,
  Process,
  SolidQueueAdapter,
  Worker,
} from "../lib/index.js";
import { ApplicationJob } from "./support/application-job.js";
import { AddToBufferJob, JobBuffer } from "./support/add-to-buffer-job.js";
import { loadAppSchema } from "./support/queue-schema.js";

class DispatcherTeardownTest extends specType("DispatcherTeardownTest") {
  static {
    (this as unknown as { useTransactionalTests: boolean }).useTransactionalTests = false;
  }
}
constSet(TopLevel, "DispatcherTeardownTest", DispatcherTeardownTest);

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
});

describe("DispatcherTeardownTest", () => {
  beforeAll(loadAppSchema);

  it("teardown waits for a maintenance run still in flight when the dispatcher stops", async () => {
    let unblocking!: () => void;
    const started = new Promise<void>((resolve) => (unblocking = resolve));
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const unblock = vi.spyOn(BlockedExecution, "unblock").mockImplementation(async () => {
      await BlockedExecution.withConnection(async () => {
        unblocking();
        await released;
      });
    });
    const dispatcher = new Dispatcher({ pollingInterval: 0.05, batchSize: 10 });
    try {
      await dispatcher.start();
      await started;
      expect(unblock).toHaveBeenCalled();
    } finally {
      await dispatcher.stop();
      setTimeout(release, 300);
      unblock.mockRestore();
    }
  });
});
