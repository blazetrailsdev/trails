import { createServer } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import {
  permanentConnectionCheckout,
  setPermanentConnectionCheckout,
} from "@blazetrails/activerecord/active-record";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { TopLevel, constSet } from "@blazetrails/ruby-compat";
import { Process as RbProcess, rbFFork, setEnv } from "@blazetrails/ruby-compat";
import { SolidQueueAdapter } from "../../lib/index.js";
import { ApplicationJob } from "./application-job.js";
import { JobResult, StoreResultJob } from "./job-result.js";
import { waitForJobsToFinishFor } from "./jobs-test-helper.js";
import {
  isProcessExists,
  terminateProcess,
  waitForRegisteredProcesses,
} from "./processes-test-helper.js";
import { loadAppSchema } from "./queue-schema.js";

const dummyRoot = `${import.meta.dirname}/dummy`;

export function pluginTesting(
  name: string,
  solidQueueMode: string,
  pid: { value: number },
  { restartBlockedBy = null }: { restartBlockedBy?: string | null } = {},
): void {
  class PluginTest extends TestCase {
    static {
      (this as unknown as { useTransactionalTests: boolean }).useTransactionalTests = false;
    }
  }
  constSet(TopLevel, name, PluginTest);

  let oldPermanentConnectionCheckout: ReturnType<typeof permanentConnectionCheckout>;

  beforeAll(async () => {
    await loadAppSchema();
    ApplicationJob.queueAdapter = new SolidQueueAdapter();
    oldPermanentConnectionCheckout = permanentConnectionCheckout();
    setPermanentConnectionCheckout(true);
  });

  afterAll(() => setPermanentConnectionCheckout(oldPermanentConnectionCheckout));

  beforeEach(async () => {
    // BLOCKED: solid-queue-recurring-schedule-serializes-symbol-keys
    setEnv("SOLID_QUEUE_SKIP_RECURRING", "true");
    setEnv("PORT", String(await findAvailablePort()));
    pid.value = rbFFork(`${import.meta.dirname}/puma-fork-entry.js`, {
      boot: `${dummyRoot}/config/environment.ts`,
      solidQueueMode,
    });
    setEnv("SOLID_QUEUE_SKIP_RECURRING", undefined);
    setEnv("PORT", undefined);

    await waitForRegisteredProcesses(4, { timeout: 5 });
  });

  afterEach(async () => {
    if (isProcessExists(pid.value)) await terminateProcess(pid.value, { signal: "INT" });
    await waitForRegisteredProcesses(0, { timeout: 5 });
  });

  it("perform jobs inside puma's process", async () => {
    await StoreResultJob.performLater("puma_plugin");

    await waitForJobsToFinishFor(5);
    expect(
      await JobResult.where({
        queue_name: "background",
        status: "completed",
        value: "puma_plugin",
      }).count(),
    ).toEqual(1);
  });

  (restartBlockedBy == null ? it : it.skip)("stop the queue on puma's restart", async () => {
    RbProcess.kill("SIGUSR2", pid.value);
    await waitForRegisteredProcesses(0, { timeout: 5 });
    await waitForRegisteredProcesses(4, { timeout: 5 });

    await StoreResultJob.performLater("puma_plugin");
    await waitForJobsToFinishFor(2);
    expect(
      await JobResult.where({
        queue_name: "background",
        status: "completed",
        value: "puma_plugin",
      }).count(),
    ).toEqual(1);
  });
}

async function findAvailablePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}
