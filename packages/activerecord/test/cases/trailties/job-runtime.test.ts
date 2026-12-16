import { describe, it, expect } from "vitest";
import { Base as JobBase } from "@blazetrails/activejob";
import { assertNotification } from "@blazetrails/activesupport/testing/notification-assertions";
import { include } from "@blazetrails/ruby-compat/include";
import { JobRuntime } from "../../../lib/trailties/job-runtime.js";
import * as RuntimeRegistry from "../../../lib/runtime-registry.js";

class TestJob extends JobBase {
  async perform(): Promise<void> {
    RuntimeRegistry.stats().sqlRuntime += 42.0;
  }
}
include(TestJob, JobRuntime);

describe("JobRuntimeTest", () => {
  it("job notification payload includes db_runtime", async () => {
    RuntimeRegistry.stats().sqlRuntime = 0.0;

    await assertNotification("perform.active_job", { dbRuntime: 42.0 }, () => TestJob.performNow());
  });

  it("db_runtime tracks database runtime for job only", async () => {
    RuntimeRegistry.stats().sqlRuntime = 100.0;

    await assertNotification("perform.active_job", { dbRuntime: 42.0 }, () => TestJob.performNow());

    expect(RuntimeRegistry.stats().sqlRuntime).toBe(142.0);
  });
});
