import { describe, expect, it } from "vitest";
import { Process as SolidQueueProcess } from "../../../lib/process.js";
import { pluginTesting } from "../../support/plugin-testing.js";
import {
  findProcessesRegisteredAs,
  isProcessExists,
  signalProcess,
  waitForProcessTerminationWithTimeout,
  waitForRegisteredProcesses,
} from "../../support/processes-test-helper.js";
import "../../test-helper.js";

describe("PluginForkTest", { timeout: 30_000 }, () => {
  const pid = { value: 0 };
  // BLOCKED: cluster-restart-reboots-like-puma-exec
  pluginTesting("PluginForkTest", "fork", pid, {
    restartBlockedBy: "cluster-restart-reboots-like-puma-exec",
  });

  it("stop puma when solid queue's supervisor dies", async () => {
    const supervisor = (await findProcessesRegisteredAs("Supervisor(fork)").toArray())[0];

    await signalProcess(supervisor.pid, "KILL").join();
    await waitForProcessTerminationWithTimeout(pid.value);

    expect(isProcessExists(pid.value)).toBeFalsy();

    for (const process of await SolidQueueProcess.all().toArray()) {
      if (isProcessExists(process.pid)) await signalProcess(process.pid, "KILL").join();
    }

    await waitForRegisteredProcesses(0, { timeout: 3 });
  });
});
