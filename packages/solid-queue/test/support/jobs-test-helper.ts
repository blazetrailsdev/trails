import { expect } from "vitest";
import type { Base as ActiveJobBase } from "@blazetrails/activejob";
import {
  Process as RbProcess,
  globalIoExecutor,
  rbFSleep as sleep,
} from "@blazetrails/ruby-compat";
import { skipActiveRecordQueryCache, waitWhileWithTimeout } from "./processes-test-helper.js";
import { ClaimedExecution } from "../../lib/claimed-execution.js";
import { Job } from "../../lib/job.js";
import { Batch } from "../../lib/batch.js";

export async function waitForJobsToFinishFor(
  timeout = 1,
  { except = [] }: { except?: ActiveJobBase | ActiveJobBase[] } = {},
) {
  await waitWhileWithTimeout(
    timeout,
    async () =>
      await skipActiveRecordQueryCache(() =>
        Job.where()
          .not({ active_job_id: [except].flat().map((job) => job.jobId) })
          .where({ finished_at: null })
          .isAny(),
      ),
  );
}

export async function waitForJobsToBeReleasedFor(timeout = 1) {
  await waitWhileWithTimeout(
    timeout,
    async () => await skipActiveRecordQueryCache(async () => (await ClaimedExecution.count()) > 0),
  );
}

export async function assertUnfinishedJobs(...jobs: ActiveJobBase[]) {
  await skipActiveRecordQueryCache(async () => {
    expect(
      (await Job.where({ finished_at: null }).toArray()).map((job) => job.active_job_id).sort(),
    ).toEqual(jobs.map((job) => job.jobId).sort());
  });
}

export async function assertNoUnfinishedJobs() {
  await skipActiveRecordQueryCache(async () => {
    expect(await Job.where({ finished_at: null }).isNone()).toBeTruthy();
  });
}

export async function assertNoClaimedJobs() {
  await skipActiveRecordQueryCache(async () => {
    expect(await ClaimedExecution.isNone()).toBeTruthy();
  });
}

export async function waitForJobsToBeEnqueued(count: number, { timeout = 1 } = {}) {
  await waitWhileWithTimeout(
    timeout,
    async () => await skipActiveRecordQueryCache(async () => (await Job.count()) < count),
  );
}

export function silentOnThreadErrorFor(
  exceptions: object | object[],
  onThreadError: ((error: unknown) => unknown) | null,
) {
  return (exception: unknown) => {
    if (![exceptions].flat().some((e) => (exception as object)?.constructor === e)) {
      onThreadError?.(exception);
    }
  };
}

export async function waitForBatchesToFinishFor(timeout = 1) {
  await waitWhileWithTimeout(
    timeout,
    async () => await skipActiveRecordQueryCache(() => Batch.where({ finished_at: null }).isAny()),
  );
}

export async function waitForTimerTasksToFinish({ timeout = 5 } = {}) {
  const executor = globalIoExecutor();
  const deadline = RbProcess.clockGettime(RbProcess.CLOCK_MONOTONIC) + timeout;
  while (
    executor.completedTaskCount !== executor.scheduledTaskCount &&
    RbProcess.clockGettime(RbProcess.CLOCK_MONOTONIC) < deadline
  ) {
    await sleep(0.01);
  }
}
