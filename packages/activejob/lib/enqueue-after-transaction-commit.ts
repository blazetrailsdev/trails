import { TopLevel } from "@blazetrails/activesupport";
import { included, prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { partition } from "@blazetrails/ruby-compat/enumerable";
import { flatten } from "@blazetrails/ruby-compat/array";
import { rbObjClass, rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { ActiveJob } from "./namespaces.js";

interface EnqueueAfterTransactionCommitJob {
  successfullyEnqueued: unknown;
  scheduledAt: unknown;
  queueName: unknown;
  priority: unknown;
}

/** @internal */
async function performAllLater(this: object, ...jobs: unknown[]): Promise<null> {
  jobs.splice(0, jobs.length, ...flatten(jobs));
  const [deferredJobs, immediateJobs] = partition(
    jobs,
    (job) =>
      (rbObjClass(job) as unknown as { enqueueAfterTransactionCommit: unknown })
        .enqueueAfterTransactionCommit,
  ) as [unknown[], unknown[]];
  if (immediateJobs.length > 0) await rbCallSuper(this, performAllLater, immediateJobs);
  if (deferredJobs.length > 0) {
    await TopLevel.ActiveRecord!.afterAllTransactionsCommit(
      async () => await rbCallSuper(this, performAllLater, deferredJobs),
    );
  }
  return null;
}

export const ActiveJobMethods = { performAllLater };

/** @internal */
async function rawEnqueue(this: EnqueueAfterTransactionCommitJob): Promise<unknown> {
  const enqueueAfterTransactionCommit = (
    rbObjClass(this) as unknown as { enqueueAfterTransactionCommit: unknown }
  ).enqueueAfterTransactionCommit;
  if (enqueueAfterTransactionCommit != null && enqueueAfterTransactionCommit !== false) {
    this.successfullyEnqueued = true;
    const deferredScheduledAt = this.scheduledAt;
    const deferredQueueName = this.queueName;
    const deferredPriority = this.priority;
    await TopLevel.ActiveRecord!.afterAllTransactionsCommit(async () => {
      const [previousScheduledAt, previousQueueName, previousPriority] = [
        this.scheduledAt,
        this.queueName,
        this.priority,
      ];
      try {
        this.scheduledAt = deferredScheduledAt;
        this.queueName = deferredQueueName;
        this.priority = deferredPriority;
        this.successfullyEnqueued = false;
        return await rbCallSuper(this, rawEnqueue);
      } finally {
        this.scheduledAt = previousScheduledAt;
        this.queueName = previousQueueName;
        this.priority = previousPriority;
      }
    });
    return this;
  } else {
    return await rbCallSuper(this, rawEnqueue);
  }
}

export const EnqueueAfterTransactionCommit = {
  rawEnqueue,
  [included](_base: unknown): void {
    prepend(rbObjSingletonClass(ActiveJob), ActiveJobMethods);
  },
};
ActiveJob.EnqueueAfterTransactionCommit = EnqueueAfterTransactionCommit;
