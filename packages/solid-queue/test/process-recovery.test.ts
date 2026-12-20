import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import "./support/dummy-application.js";
import {
  permanentConnectionCheckout,
  setPermanentConnectionCheckout,
} from "@blazetrails/activerecord/active-record";
import { isPresent, seconds } from "@blazetrails/activesupport";
import { TopLevel, constSet } from "@blazetrails/ruby-compat";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { SolidQueue } from "../lib/solid-queue.js";
import { ClaimedExecution, FailedExecution, Process, SolidQueueAdapter } from "../lib/index.js";
import { ApplicationJob } from "./support/application-job.js";
import { JobResult, StoreResultJob } from "./support/job-result.js";
import { loadAppSchema } from "./support/queue-schema.js";
import {
  runSupervisorAsFork,
  skipActiveRecordQueryCache,
  terminateProcess,
  waitForRegisteredProcesses,
  waitWhileWithTimeout,
} from "./support/processes-test-helper.js";
import "./test-helper.js";

class ProcessRecoveryTest extends TestCase {
  static {
    (this as unknown as { useTransactionalTests: boolean }).useTransactionalTests = false;
  }
}
constSet(TopLevel, "ProcessRecoveryTest", ProcessRecoveryTest);

describe("ProcessRecoveryTest", () => {
  let oldPermanentConnectionCheckout: ReturnType<typeof permanentConnectionCheckout>;
  let pid: number | null;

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
    pid = null;
    await JobResult.deleteAll();
  });

  afterEach(async () => {
    if (pid) await terminateProcess(pid);
    await JobResult.deleteAll();
  });

  it(
    "alive scheduler whose registration is pruned is torn down and replaced",
    { timeout: 30_000 },
    async () => {
      const oldHeartbeatInterval = SolidQueue.processHeartbeatInterval;
      SolidQueue.processHeartbeatInterval = seconds(1);
      try {
        pid = runSupervisorAsFork({ skipRecurring: false });
        await waitForRegisteredProcesses(5, { timeout: 10 });

        const schedulerProcess = (await Process.findBy({ kind: "Scheduler" }))!;
        expect(isPresent(schedulerProcess)).toBeTruthy();

        await schedulerProcess.delete();

        await waitWhileWithTimeout(10, async () =>
          skipActiveRecordQueryCache(() =>
            Process.where({ kind: "Scheduler" }).where().not({ id: schedulerProcess.id }).isNone(),
          ),
        );

        await skipActiveRecordQueryCache(async () => {
          const newSchedulerProcess = await Process.where({ kind: "Scheduler" }).last();
          expect(isPresent(newSchedulerProcess)).toBeTruthy();
          expect(newSchedulerProcess!.id).not.toEqual(schedulerProcess.id);
        });
      } finally {
        SolidQueue.processHeartbeatInterval = oldHeartbeatInterval;
      }
    },
  );

  it(
    "supervisor handles missing process record and fails claimed executions properly",
    { timeout: 30_000 },
    async () => {
      pid = runSupervisorAsFork({ workers: [{ queues: "*", pollingInterval: 0.1, processes: 1 }] });
      await waitForRegisteredProcesses(2, { timeout: 10 });

      const supervisorProcess = await Process.findBy({ kind: "Supervisor(fork)", pid });
      expect(supervisorProcess).toBeTruthy();

      const workerProcess = await Process.findBy({
        kind: "Worker",
        supervisor_id: supervisorProcess!.id,
      });
      expect(workerProcess).toBeTruthy();

      await StoreResultJob.performLater(42, { pause: 10 });
      await waitWhileWithTimeout(3, () => ClaimedExecution.isNone());

      const claimedExecution = await ClaimedExecution.last();
      expect(isPresent(claimedExecution)).toBeTruthy();
      expect(claimedExecution!.process_id).toEqual(workerProcess!.id);

      await supervisorProcess!.delete();
      expect(await Process.findBy({ id: supervisorProcess!.id })).toBeNull();

      const workerPid = workerProcess!.pid;
      await terminateProcess(workerPid, { signal: "KILL" });

      await waitWhileWithTimeout(10, () => FailedExecution.isNone());

      const failedExecution = await FailedExecution.last();
      expect(isPresent(failedExecution)).toBeTruthy();
      expect(failedExecution!.exceptionClass()).toEqual("SolidQueue::Processes::ProcessExitError");

      await waitForRegisteredProcesses(2, { timeout: 10 });
      expect(await Process.where({ kind: "Worker" }).count()).toBeGreaterThanOrEqual(1);
    },
  );
});
