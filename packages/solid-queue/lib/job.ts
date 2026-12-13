import { SolidQueue } from "./solid-queue.js";
import { ActiveRecordError, type Base, type Relation } from "@blazetrails/activerecord";
import { include, indexBy } from "@blazetrails/activesupport";
import type { Base as ActiveJobBase } from "@blazetrails/activejob";
import { Time } from "@blazetrails/date";
import { excBacktrace, excSetBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { constSet } from "@blazetrails/ruby-compat/include";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbInspect, rbModName } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Record } from "./record.js";
import type { Execution } from "./execution.js";
import type { FailedExecution } from "./failed-execution.js";
import { Executable, type ClassMethods as ExecutableClassMethods } from "./job/executable.js";
import type { ClassMethods as SchedulableClassMethods } from "./job/schedulable.js";
import { Clearable, type ClassMethods as ClearableClassMethods } from "./job/clearable.js";
import {
  ConcurrencyControls,
  type ClassMethods as ConcurrencyControlsClassMethods,
} from "./job/concurrency-controls.js";
import { Recurrable } from "./job/recurrable.js";
import { Batchable, type ClassMethods as BatchableClassMethods } from "./job/batchable.js";
import type { Retryable } from "./job/retryable.js";

export class EnqueueError extends StandardError {}

export class ClassMissingError extends NameError {
  static for(job: { class_name: string }): ClassMissingError {
    return new this(`Job class ${rbInspect(job.class_name)} could not be resolved`);
  }
}

type ActiveJob = ActiveJobBase & { concurrencyKey(): string | null; batchId?: number | null };

export class Job extends Record {
  static ClassMissingError = ClassMissingError;
  static EnqueueError = EnqueueError;
  declare static prepareAllForExecution: typeof ExecutableClassMethods.prepareAllForExecution;
  declare static dispatchAll: typeof ExecutableClassMethods.dispatchAll;
  declare static scheduleAll: typeof SchedulableClassMethods.scheduleAll;
  declare queue_name: string;
  declare class_name: string;
  declare arguments: { [key: string]: unknown };
  declare priority: number;
  declare active_job_id: string | null;
  declare scheduled_at: Time | null;
  declare finished_at: Time | null;
  declare concurrency_key: string | null;
  declare scheduledExecution: Promise<Base | null>;
  declare readyExecution: Promise<Base | null>;
  declare isDue: () => boolean;
  declare isReady: typeof Executable.prototype.isReady;
  declare prepareForExecution: typeof Executable.prototype.prepareForExecution;
  declare dispatch: typeof Executable.prototype.dispatch;
  declare dispatchBypassingConcurrencyLimits: typeof Executable.prototype.dispatchBypassingConcurrencyLimits;
  declare finishedBang: typeof Executable.prototype.finishedBang;
  declare isFinished: typeof Executable.prototype.isFinished;
  declare status: typeof Executable.prototype.status;
  declare discard: typeof Executable.prototype.discard;
  declare isScheduled: () => Promise<boolean>;
  declare isClaimed: typeof Executable.prototype.isClaimed;
  declare isFailed: typeof Executable.prototype.isFailed;
  declare static finished: () => Relation<Job>;
  declare static failed: () => Relation<Job>;
  declare static clearable: (options?: {
    finishedBefore?: unknown;
    className?: string | null;
  }) => Relation<Job>;
  declare static clearFinishedInBatches: typeof ClearableClassMethods.clearFinishedInBatches;
  declare static unblockNextBlockedJobs: typeof ConcurrencyControlsClassMethods.unblockNextBlockedJobs;
  declare claimedExecution: Promise<Base | null>;
  declare failedExecution: Promise<FailedExecution | null>;
  declare recurringExecution: Promise<import("./recurring-execution.js").RecurringExecution | null>;
  declare blockedExecution: Promise<Base | null>;
  declare concurrencyLimit: typeof ConcurrencyControls.prototype.concurrencyLimit;
  declare concurrencyDuration: typeof ConcurrencyControls.prototype.concurrencyDuration;
  declare acquiredSemaphoreId: typeof ConcurrencyControls.prototype.acquiredSemaphoreId;
  declare acquiredConcurrencyLimit: typeof ConcurrencyControls.prototype.acquiredConcurrencyLimit;
  declare unblockNextBlockedJob: typeof ConcurrencyControls.prototype.unblockNextBlockedJob;
  declare isConcurrencyLimited: typeof ConcurrencyControls.prototype.isConcurrencyLimited;
  declare acquireConcurrencyLock: typeof ConcurrencyControls.prototype.acquireConcurrencyLock;
  declare jobClass: typeof ConcurrencyControls.prototype.jobClass;
  declare isBlocked: typeof ConcurrencyControls.prototype.isBlocked;
  declare releaseConcurrencyLock: typeof ConcurrencyControls.prototype.releaseConcurrencyLock;
  declare isHoldsConcurrencySlot: typeof ConcurrencyControls.prototype.isHoldsConcurrencySlot;
  declare isConcurrencyLockRecorded: typeof ConcurrencyControls.prototype.isConcurrencyLockRecorded;
  declare releaseNextBlockedJob: typeof ConcurrencyControls.prototype.releaseNextBlockedJob;
  declare recordConcurrencyLock: typeof ConcurrencyControls.prototype.recordConcurrencyLock;
  declare concurrencyLock: typeof ConcurrencyControls.prototype.concurrencyLock;
  declare handleConcurrencyConflict: typeof ConcurrencyControls.prototype.handleConcurrencyConflict;
  declare concurrencyOnConflict: typeof ConcurrencyControls.prototype.concurrencyOnConflict;
  declare block: typeof ConcurrencyControls.prototype.block;
  declare retry: typeof Retryable.prototype.retry;
  declare failedWith: typeof Retryable.prototype.failedWith;
  declare resetExecutionCounters: typeof Retryable.prototype.resetExecutionCounters;
  declare batch_id: number | null;
  declare batchExecution: Promise<import("./batch-execution.js").BatchExecution | null>;
  declare isBatched: typeof Batchable.prototype.isBatched;
  declare static batchAll: typeof BatchableClassMethods.batchAll;

  static {
    constSet(SolidQueue, "Job", this);

    include(this, Batchable);
    include(this, Recurrable);
    include(this, Clearable);
    include(this, Executable);

    this.serialize("arguments", { coder: JSON });
  }

  static async enqueueAll(activeJobs: ActiveJob[]): Promise<number> {
    const currentBatchId = SolidQueue.Batch!.currentBatchId();

    for (const job of activeJobs) {
      job.scheduledAt ??= Time.current();
      job.batchId = currentBatchId ?? job.batchId;
    }
    const activeJobsByJobId = indexBy(activeJobs, (activeJob) => activeJob.jobId!);

    await this.transaction(async () => {
      const jobs = await this.createAllFromActiveJobs(activeJobs);
      const enqueuedJobs = await this.prepareAllForExecution(jobs as Job[]);
      for (const enqueuedJob of enqueuedJobs as Job[]) {
        activeJobsByJobId.get(enqueuedJob.active_job_id!)!.providerJobId = enqueuedJob.id;
        activeJobsByJobId.get(enqueuedJob.active_job_id!)!.successfullyEnqueued = true;
      }
      return enqueuedJobs;
    });

    return activeJobs.filter((activeJob) => activeJob.isSuccessfullyEnqueued()).length;
  }

  static async enqueue(
    activeJob: ActiveJob,
    { scheduledAt = Time.current() }: { scheduledAt?: ActiveJob["scheduledAt"] } = {},
  ): Promise<Job> {
    activeJob.scheduledAt = scheduledAt;

    const enqueuedJob = await this.createFromActiveJob(activeJob);
    if (enqueuedJob.isPersisted()) activeJob.providerJobId = enqueuedJob.id;
    activeJob.successfullyEnqueued = enqueuedJob.isPersisted();
    return enqueuedJob;
  }

  /** @internal */
  private static readonly DEFAULT_PRIORITY = 0;
  /** @internal */
  private static readonly DEFAULT_QUEUE_NAME = "default";

  /** @internal */
  private static async createFromActiveJob(activeJob: ActiveJob): Promise<Job> {
    try {
      return await this.createBang(await this.attributesFromActiveJob(activeJob));
    } catch (e) {
      if (!(e instanceof ActiveRecordError)) throw e;
      const enqueueError = new EnqueueError(`${rbModName(e.constructor)}: ${e.message}`);
      excSetBacktrace(enqueueError, excBacktrace(e));
      throw enqueueError;
    }
  }

  /** @internal */
  private static async createAllFromActiveJobs(activeJobs: ActiveJob[]): Promise<Base[]> {
    const jobRows = [];
    for (const job of activeJobs) jobRows.push(await this.attributesFromActiveJob(job));
    await this.insertAll(jobRows);
    return await this.where({ active_job_id: activeJobs.map((job) => job.jobId) })
      .order({ id: "asc" })
      .toArray();
  }

  /** @internal */
  private static async attributesFromActiveJob(
    activeJob: ActiveJob,
  ): Promise<{ [key: string]: unknown }> {
    const attributes: { [key: string]: unknown } = {
      queue_name: activeJob.queueName ?? Job.DEFAULT_QUEUE_NAME,
      active_job_id: activeJob.jobId,
      priority: activeJob.priority ?? Job.DEFAULT_PRIORITY,
      scheduled_at: activeJob.scheduledAt,
      class_name: rbModName(activeJob.constructor),
      arguments: activeJob.serialize(),
      concurrency_key: activeJob.concurrencyKey(),
    };
    if (await SolidQueue.Batch!.isMigrated()) attributes["batch_id"] = activeJob.batchId;
    return attributes;
  }

  /**
   * @internal
   * @inlinedFrom SolidQueue::Job::ConcurrencyControls#execution solid_queue/v1.7.2/app/models/solid_queue/job/concurrency_controls.rb:120-122
   * @inlinedFrom SolidQueue::Job::Schedulable#execution solid_queue/v1.7.2/app/models/solid_queue/job/schedulable.rb:44-46
   * @inlinedFrom SolidQueue::Job::Executable#execution solid_queue/v1.7.2/app/models/solid_queue/job/executable.rb:116-118
   */
  async execution(): Promise<Execution | null> {
    return ((await this.readyExecution) ??
      (await this.claimedExecution) ??
      (await this.failedExecution) ??
      (await this.scheduledExecution) ??
      (await this.blockedExecution)) as Execution | null;
  }
}
