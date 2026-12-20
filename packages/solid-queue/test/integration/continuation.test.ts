import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import "../support/dummy-application.js";
import {
  permanentConnectionCheckout,
  setPermanentConnectionCheckout,
} from "@blazetrails/activerecord/active-record";
import type { Base as ActiveJobBase } from "@blazetrails/activejob";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { TopLevel, constSet } from "@blazetrails/ruby-compat";
import { SolidQueueAdapter } from "../../lib/index.js";
import { ApplicationJob } from "../support/application-job.js";
import { ContinuableJob } from "../support/continuable-job.js";
import { JobResult } from "../support/job-result.js";
import {
  assertNoClaimedJobs,
  assertNoUnfinishedJobs,
  assertUnfinishedJobs,
  waitForJobsToBeReleasedFor,
  waitForJobsToFinishFor,
} from "../support/jobs-test-helper.js";
import { loadAppSchema } from "../support/queue-schema.js";
import {
  isProcessExists,
  runSupervisorAsFork,
  signalProcess,
  terminateProcess,
  waitForRegisteredProcesses,
  waitWhileWithTimeout,
} from "../support/processes-test-helper.js";
import "../test-helper.js";

class ContinuationTest extends TestCase {
  static {
    (this as unknown as { useTransactionalTests: boolean }).useTransactionalTests = false;
  }
}
constSet(TopLevel, "ContinuationTest", ContinuationTest);

describe("ContinuationTest", () => {
  let oldPermanentConnectionCheckout: ReturnType<typeof permanentConnectionCheckout>;
  let pid: number;
  let result: JobResult;

  async function assertLastStep(step: string) {
    await result.reload();
    expect(result.status).toEqual("stepped");
    expect(result.value).toEqual(step);
  }

  async function startProcesses() {
    const defaultWorker = { queues: "default", pollingInterval: 0.1, processes: 3, threads: 2 };
    const dispatcher = { pollingInterval: 0.1, batchSize: 200, concurrencyMaintenanceInterval: 1 };
    pid = runSupervisorAsFork({ workers: [defaultWorker], dispatchers: [dispatcher] });
    await waitForRegisteredProcesses(5, { timeout: 5 });
  }

  beforeAll(async () => {
    await loadAppSchema();
    ApplicationJob.queueAdapter = new SolidQueueAdapter();
    oldPermanentConnectionCheckout = permanentConnectionCheckout();
    setPermanentConnectionCheckout(true);
  });

  afterAll(() => {
    setPermanentConnectionCheckout(oldPermanentConnectionCheckout);
  });

  beforeEach(async () => {
    await startProcesses();
    result = await JobResult.createBang();
  });

  afterEach(async () => {
    if (isProcessExists(pid)) await terminateProcess(pid);
  });

  it("continuable job completes", { timeout: 20_000 }, async () => {
    await ContinuableJob.performLater(result);

    await waitForJobsToFinishFor(5);

    await assertNoUnfinishedJobs();
    await assertLastStep("step_two");
  });

  it("continuable job can be interrupted and resumed", { timeout: 30_000 }, async () => {
    const job = (await ContinuableJob.performLater(result, { pause: 0.5 })) as ActiveJobBase;

    await waitWhileWithTimeout(
      3,
      async () => !(await JobResult.where({ status: "started", value: "step_one" }).isExists()),
    );
    signalProcess(pid, "TERM");

    await waitForJobsToBeReleasedFor(2);

    await assertNoClaimedJobs();
    await assertUnfinishedJobs(job);
    await assertLastStep("step_one");

    SolidQueueAdapter.stopping = false;
    await startProcesses();
    await waitForJobsToFinishFor(10);

    await assertNoUnfinishedJobs();
    await assertLastStep("step_two");
  });
});
