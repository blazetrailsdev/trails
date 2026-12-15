import { describe, expect, it } from "vitest";
import { TopLevel } from "@blazetrails/activesupport";
import { assertDifference } from "@blazetrails/activesupport/testing/assertions";
import { assertNotification } from "@blazetrails/activesupport/testing/notification-assertions";
import { Time } from "@blazetrails/date";
import { stubConst } from "@blazetrails/activesupport/testing/constant-stubbing";
import { block, constSet, constGet } from "@blazetrails/ruby-compat";
import { Base } from "../lib/base.js";
import { ActiveJob } from "../lib/namespaces.js";
import { EnqueueError } from "../lib/enqueuing.js";
import "./helper.js";
import { EnqueueErrorJob } from "./jobs/enqueue-error-job.js";

class FakeActiveRecord {
  calls: number;
  private _yield: boolean;
  private _callbacks: (() => unknown)[];

  constructor(shouldYield = true) {
    this.calls = 0;
    this._yield = shouldYield;
    this._callbacks = [];
  }

  afterAllTransactionsCommit(block: () => unknown): unknown {
    this.calls += 1;
    if (this._yield) {
      return block();
    } else {
      this._callbacks.push(block);
    }
  }

  async runAfterCommitCallbacks(): Promise<void> {
    const callbacks = this._callbacks;
    this._callbacks = [];
    for (const callback of callbacks) await callback();
  }
}

class EnqueueAfterCommitJob extends Base {
  static toString(): string {
    return "EnqueueAfterTransactionCommitTest::EnqueueAfterCommitJob";
  }

  perform(): void {}
}
EnqueueAfterCommitJob.enqueueAfterTransactionCommit = true;
constSet(TopLevel, "EnqueueAfterTransactionCommitTest", {});
constSet(
  constGet(Object, "EnqueueAfterTransactionCommitTest") as object,
  "EnqueueAfterCommitJob",
  EnqueueAfterCommitJob,
);

class EnqueueErrorAdapter {
  enqueue(..._args: unknown[]): never {
    throw new EnqueueError("There was an error enqueuing the job");
  }

  enqueueAt(..._args: unknown[]): never {
    throw new EnqueueError("There was an error enqueuing the job");
  }
}

class ErrorEnqueueAfterCommitJob extends EnqueueErrorJob {
  static toString(): string {
    return "EnqueueAfterTransactionCommitTest::ErrorEnqueueAfterCommitJob";
  }

  override perform(): void {}
}
constSet(
  constGet(Object, "EnqueueAfterTransactionCommitTest") as object,
  "ErrorEnqueueAfterCommitJob",
  ErrorEnqueueAfterCommitJob,
);
constSet(ErrorEnqueueAfterCommitJob, "EnqueueErrorAdapter", EnqueueErrorAdapter);
ErrorEnqueueAfterCommitJob.queueAdapter = new EnqueueErrorAdapter();
ErrorEnqueueAfterCommitJob.enqueueAfterTransactionCommit = true;
constSet(
  constGet(Object, "EnqueueAfterTransactionCommitTest") as object,
  "EnqueueAfterCommitJob",
  EnqueueAfterCommitJob,
);

class ImmediateJob extends Base {
  static toString(): string {
    return "EnqueueAfterTransactionCommitTest::ImmediateJob";
  }

  perform(): void {}
}
ImmediateJob.enqueueAfterTransactionCommit = false;

class EnqueueAfterCommitCallbackJob extends Base {
  static toString(): string {
    return "EnqueueAfterTransactionCommitTest::EnqueueAfterCommitCallbackJob";
  }

  declare _aroundEnqueueCalled: unknown;

  get aroundEnqueueCalled(): unknown {
    return this._aroundEnqueueCalled;
  }

  perform(): void {}
}
EnqueueAfterCommitCallbackJob.enqueueAfterTransactionCommit = true;
EnqueueAfterCommitCallbackJob.aroundEnqueue(
  block(async (job: EnqueueAfterCommitCallbackJob, block: () => unknown) => {
    job._aroundEnqueueCalled = true;
    await block();
  }),
);

class CapturingAdapter {
  enqueued: Record<string, unknown>[];
  scheduled: Record<string, unknown>[];

  constructor() {
    this.enqueued = [];
    this.scheduled = [];
  }

  enqueue(job: Base): void {
    this.enqueued.push({ job: job, queueName: job.queueName, priority: job.priority });
  }

  enqueueAt(job: Base, timestamp: number): void {
    this.scheduled.push({
      job: job,
      timestamp: timestamp,
      queueName: job.queueName,
      priority: job.priority,
    });
  }
}

class CapturingJob extends Base {
  static toString(): string {
    return "EnqueueAfterTransactionCommitTest::CapturingJob";
  }

  perform(): void {}
}
CapturingJob.queueAdapter = new CapturingAdapter();

const enqueueAfterTransactionCommitTest = constGet(
  Object,
  "EnqueueAfterTransactionCommitTest",
) as object;
constSet(enqueueAfterTransactionCommitTest, "ImmediateJob", ImmediateJob);
constSet(
  enqueueAfterTransactionCommitTest,
  "EnqueueAfterCommitCallbackJob",
  EnqueueAfterCommitCallbackJob,
);
constSet(enqueueAfterTransactionCommitTest, "CapturingJob", CapturingJob);

const topLevel = TopLevel as Record<string, unknown>;

describe("EnqueueAfterTransactionCommitTest", () => {
  it("#perform_later wait for transactions to complete before enqueuing the job", async () => {
    const fakeActiveRecord = new FakeActiveRecord();
    await stubConst(
      topLevel,
      "ActiveRecord",
      fakeActiveRecord,
      async () => {
        await assertDifference(
          () => fakeActiveRecord.calls,
          +1,
          null,
          async () => {
            await EnqueueAfterCommitJob.performLater();
          },
        );
      },
      { exists: false },
    );
  });

  it("#perform_later returns the Job instance even if it's delayed by `after_all_transactions_commit`", async () => {
    const fakeActiveRecord = new FakeActiveRecord(false);
    await stubConst(
      topLevel,
      "ActiveRecord",
      fakeActiveRecord,
      async () => {
        const job = (await EnqueueAfterCommitJob.performLater()) as EnqueueAfterCommitJob;
        expect(job).toBeInstanceOf(EnqueueAfterCommitJob);
        expect(job.isSuccessfullyEnqueued()).toBeTruthy();
      },
      { exists: false },
    );
  });

  it("#perform_later yields the enqueued Job instance even if it's delayed by `after_all_transactions_commit`", async () => {
    const fakeActiveRecord = new FakeActiveRecord(false);
    await stubConst(
      topLevel,
      "ActiveRecord",
      fakeActiveRecord,
      async () => {
        let called = false;
        const job = (await EnqueueAfterCommitJob.performLater(
          block((yieldedJob: unknown) => {
            called = true;
            expect(yieldedJob).toBeInstanceOf(EnqueueAfterCommitJob);
          }),
        )) as EnqueueAfterCommitJob;
        expect(called, "#perform_later yielded the job").toBeTruthy();
        expect(job).toBeInstanceOf(EnqueueAfterCommitJob);
        expect(job.isSuccessfullyEnqueued()).toBeTruthy();
      },
      { exists: false },
    );
  });

  it("#perform_later assumes successful enqueue, but update status later", async () => {
    const fakeActiveRecord = new FakeActiveRecord(false);
    await stubConst(
      topLevel,
      "ActiveRecord",
      fakeActiveRecord,
      async () => {
        const job = (await ErrorEnqueueAfterCommitJob.performLater()) as ErrorEnqueueAfterCommitJob;
        expect(job).toBeInstanceOf(ErrorEnqueueAfterCommitJob);
        expect(job.isSuccessfullyEnqueued()).toBeTruthy();

        await fakeActiveRecord.runAfterCommitCallbacks();
        expect(job.isSuccessfullyEnqueued()).toBeFalsy();
      },
      { exists: false },
    );
  });

  it("#retry_job preserves scheduled_at, queue_name, and priority when enqueue is deferred", async () => {
    const fakeActiveRecord = new FakeActiveRecord(false);
    await stubConst(
      topLevel,
      "ActiveRecord",
      fakeActiveRecord,
      async () => {
        CapturingJob.enqueueAfterTransactionCommit = true;

        const job = new CapturingJob();
        const scheduledTime = Time.now().utc().plus(60);
        await job.retryJob({ waitUntil: scheduledTime, queue: "retries", priority: 10 });

        expect(job.scheduledAt).toBeNull();
        expect(job.queueName).toBe("default");
        expect(job.priority).toBeNull();

        await fakeActiveRecord.runAfterCommitCallbacks();

        const scheduled = (CapturingJob.queueAdapter as CapturingAdapter).scheduled.at(-1);
        expect(scheduled, "expected job to be scheduled via enqueue_at").not.toBeUndefined();
        expect(scheduled!.job).toBe(job);
        expect(scheduled!.timestamp).toBeCloseTo(scheduledTime.toF(), 3);
        expect(scheduled!.queueName).toBe("retries");
        expect(scheduled!.priority).toBe(10);

        expect(job.scheduledAt).toBeNull();
        expect(job.queueName).toBe("default");
        expect(job.priority).toBeNull();
      },
      { exists: false },
    );
  });

  it("#perform_later defers enqueue callbacks until after commit", async () => {
    const fakeActiveRecord = new FakeActiveRecord(false);
    await stubConst(
      topLevel,
      "ActiveRecord",
      fakeActiveRecord,
      async () => {
        const job =
          (await EnqueueAfterCommitCallbackJob.performLater()) as EnqueueAfterCommitCallbackJob;
        expect(job.aroundEnqueueCalled).toBeFalsy();
        await fakeActiveRecord.runAfterCommitCallbacks();
        expect(job.aroundEnqueueCalled).toBeTruthy();
      },
      { exists: false },
    );
  });

  it("ActiveJob.perform_all_later waits for transactions to complete before enqueuing jobs with `enqueue_after_transaction_commit`", async () => {
    const fakeActiveRecord = new FakeActiveRecord();
    await stubConst(
      topLevel,
      "ActiveRecord",
      fakeActiveRecord,
      async () => {
        await assertDifference(
          () => fakeActiveRecord.calls,
          +1,
          null,
          async () => {
            await ActiveJob.performAllLater(
              new EnqueueAfterCommitJob(),
              new EnqueueAfterCommitJob(),
            );
          },
        );
      },
      { exists: false },
    );
  });

  it("ActiveJob.perform_all_later handles mixed jobs with and without `enqueue_after_transaction_commit`", async () => {
    const fakeActiveRecord = new FakeActiveRecord(false);
    await stubConst(
      topLevel,
      "ActiveRecord",
      fakeActiveRecord,
      async () => {
        const immediateJob = new ImmediateJob();
        const deferredJob = new EnqueueAfterCommitJob();

        await assertNotification(
          "enqueue_all.active_job",
          { jobs: [immediateJob], enqueued_count: 1 },
          async () => {
            await ActiveJob.performAllLater([immediateJob, deferredJob]);
          },
        );

        await assertNotification(
          "enqueue_all.active_job",
          { jobs: [deferredJob], enqueued_count: 1 },
          async () => {
            await fakeActiveRecord.runAfterCommitCallbacks();
          },
        );
      },
      { exists: false },
    );
  });
});
