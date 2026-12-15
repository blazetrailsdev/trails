import { beforeEach, describe, expect, it } from "vitest";
import {
  assertNotificationsCount,
  captureNotifications,
} from "@blazetrails/activesupport/testing/notification-assertions";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { include, TopLevel, constSet } from "@blazetrails/ruby-compat";
import { TestHelper } from "../lib/test-helper.js";
import { isAdapterIs } from "./helper.js";
import { HelloJob } from "./jobs/hello-job.js";
import { RetryJob } from "./jobs/retry-job.js";
import { JobBuffer } from "./support/job-buffer.js";

class InstrumentationTest extends TestCase {
  static override toString(): string {
    return "InstrumentationTest";
  }
}
include(InstrumentationTest, TestHelper);
constSet(TopLevel, "InstrumentationTest", InstrumentationTest);

describe("InstrumentationTest", () => {
  beforeEach(() => {
    JobBuffer.clear();
  });

  it("perform_now emits perform events", async () => {
    const events = await captureNotifications(/perform.*\.active_job/, () =>
      HelloJob.performNow("World!"),
    );

    expect(events.length).toBe(2);
    expect(events[0].name).toBe("perform_start.active_job");
    expect(events[1].name).toBe("perform.active_job");
  });

  it("perform_later emits an enqueue event", async () => {
    await assertNotificationsCount("enqueue.active_job", 1, () => HelloJob.performLater("World!"));
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("retry emits an enqueue retry event", async () => {
    await assertNotificationsCount("enqueue_retry.active_job", 1, () =>
      RetryJob.performLater("DefaultsError", 2),
    );
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))(
    "retry exhaustion emits a retry_stopped event",
    async () => {
      await assertNotificationsCount("retry_stopped.active_job", 1, () =>
        RetryJob.performLater("CustomCatchError", 6),
      );
    },
  );

  it("discard emits a discard event", async () => {
    await assertNotificationsCount("discard.active_job", 1, () =>
      RetryJob.performLater("DiscardableError", 6),
    );
  });
});
