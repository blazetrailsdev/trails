import { describe, it, expect } from "vitest";
import { Notifications } from "@blazetrails/activesupport";
import { Base as JobBase } from "@blazetrails/activejob";
import { include } from "@blazetrails/ruby-compat/include";
import { JobRuntime } from "../../../lib/trailties/job-runtime.js";
import * as RuntimeRegistry from "../../../lib/runtime-registry.js";

class TestJob extends JobBase {
  async perform(): Promise<void> {
    RuntimeRegistry.stats().sqlRuntime += 42.0;
  }
}
include(TestJob, JobRuntime);

async function notificationPayload(): Promise<Record<string, unknown> | null> {
  let payload: Record<string, unknown> | null = null;
  const subscriber = Notifications.subscribe("perform.active_job", (event: never) => {
    payload = (event as { payload: Record<string, unknown> }).payload;
  });

  await new TestJob().performNow();

  Notifications.unsubscribe(subscriber);

  return payload;
}

describe("JobRuntimeTest", () => {
  it("job notification payload includes db_runtime", async () => {
    RuntimeRegistry.stats().sqlRuntime = 0.0;

    expect((await notificationPayload())!["dbRuntime"]).toBe(42);
  });

  it("db_runtime tracks database runtime for job only", async () => {
    RuntimeRegistry.stats().sqlRuntime = 100.0;

    expect((await notificationPayload())!["dbRuntime"]).toBe(42.0);
    expect(RuntimeRegistry.stats().sqlRuntime).toBe(142.0);
  });
});
