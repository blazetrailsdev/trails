import { describe, it } from "vitest";
import { hours, isPresent, seconds } from "@blazetrails/activesupport";
import { TestCase } from "@blazetrails/activesupport/test-case";
import {
  assert,
  assertEmpty,
  assertNot,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { assertEventReported } from "@blazetrails/activesupport/testing/event-reporter-assertions";
import {
  constSet,
  include,
  kernelThrow,
  rbCNumeric,
  rbModName,
  rbObjIsKindOf,
  RuntimeError,
  StandardError,
} from "@blazetrails/ruby-compat";
import { performAllLater } from "../lib/active-job.js";
import { Base } from "../lib/base.js";
import { Continuable } from "../lib/continuable.js";
import { Continuation } from "../lib/continuation.js";
import { ActiveJob } from "../lib/namespaces.js";
import "../lib/structured-event-subscriber.js";
import { isAdapterIs } from "./helper.js";

class StructuredEventSubscriberTest extends TestCase {}
constSet(ActiveJob, "StructuredEventSubscriberTest", StructuredEventSubscriberTest);

class TestJob extends Base {
  perform(arg: string | null = null): void {
    switch (arg) {
      case "raise_error":
        throw new StandardError("Something went wrong");
      case "discard_error":
        throw new StandardError("Discard this job");
    }
  }
}
constSet(StructuredEventSubscriberTest, "TestJob", TestJob);

class RetryJob extends Base {
  static {
    this.retryOn(StandardError, { wait: seconds(1), attempts: 3 });
  }

  perform(): void {
    throw new StandardError("Retry me");
  }
}
constSet(StructuredEventSubscriberTest, "RetryJob", RetryJob);

class DiscardJob extends Base {
  static {
    this.discardOn(StandardError);
  }

  perform(): void {
    throw new StandardError("Discard me");
  }
}
constSet(StructuredEventSubscriberTest, "DiscardJob", DiscardJob);

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface ContinuationJob extends Pick<
  Continuable,
  "step" | "continuation" | "continue" | "checkpointBang" | "interruptBang" | "resumptions"
> {}

class ContinuationJob extends Base {
  static {
    include(this, Continuable);
  }

  async perform({ action }: { action: string }): Promise<void> {
    switch (action) {
      case ":interrupt":
        if (this.executions === 1) await this.interruptBang({ reason: "Interrupted" });
        break;
      case ":step":
        await this.step(":step", () => {});
        break;
      case ":interrupt_step":
        await this.step(":interrupt_step", async () => {
          if (this.resumptions === 0) await this.interruptBang({ reason: "Interrupted" });
        });
        break;
      case ":error_step":
        await this.step(":error_step", () => {
          throw new RuntimeError("Error");
        });
        break;
      case ":resume":
        this.continuation = new Continuation(this, { completed: ["step"] });
        await this.continue(() => {});
        break;
      case ":skip_step":
        this.continuation = new Continuation(this, { completed: ["step"] });
        await this.step(":step", () => {});
        break;
      case ":resume_step":
        this.continuation = new Continuation(this, {
          completed: [],
          current: ["step", { job: this, resumed: true }],
        });
        await this.step(":step", () => {});
        break;
    }
  }
}
constSet(StructuredEventSubscriberTest, "ContinuationJob", ContinuationJob);

type Reported = Record<string, unknown>;

describe("ActiveJob::StructuredEventSubscriberTest", () => {
  it("enqueue job", async () => {
    const event = await assertEventReported(
      "active_job.enqueued",
      {
        payload: {
          jobClass: rbModName(TestJob),
          queue: "default",
          adapter: ActiveJob.adapterName(Base.queueAdapter),
        },
      },
      () => TestJob.performLater(),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
    assertEmpty(payload.arguments);
  });

  it("enqueue job with arguments", async () => {
    await assertEventReported(
      "active_job.enqueued",
      { payload: { jobClass: rbModName(TestJob), queue: "default", arguments: ["test_arg"] } },
      () => TestJob.performLater("test_arg"),
    );
  });

  it("enqueue job with arguments with log arguments false", async () => {
    try {
      TestJob.logArguments = false;
      const event = await assertEventReported(
        "active_job.enqueued",
        { payload: { jobClass: rbModName(TestJob), queue: "default" } },
        () => TestJob.performLater("test_arg"),
      );

      assertNot("arguments" in (event!.payload as Reported));
    } finally {
      TestJob.logArguments = true;
    }
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("enqueue at job", async () => {
    const scheduledTime = hours(1).fromNow();

    const event = await assertEventReported(
      "active_job.enqueued_at",
      {
        payload: {
          jobClass: rbModName(TestJob),
          adapter: ActiveJob.adapterName(Base.queueAdapter),
          queue: "default",
        },
      },
      () => TestJob.set({ waitUntil: scheduledTime }).performLater(),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
    assert(isPresent(payload.scheduledAt));
  });

  it("perform start job", async () => {
    const event = await assertEventReported(
      "active_job.started",
      { payload: { jobClass: rbModName(TestJob), queue: "default" } },
      () => TestJob.performNow(),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
  });

  it("perform completed job", async () => {
    const event = await assertEventReported(
      "active_job.completed",
      { payload: { jobClass: rbModName(TestJob), queue: "default" } },
      () => TestJob.performNow(),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
    assert(rbObjIsKindOf(payload.duration, rbCNumeric));
  });

  it("perform failed job", async () => {
    const event = await assertEventReported(
      "active_job.completed",
      {
        payload: {
          jobClass: rbModName(TestJob),
          queue: "default",
          exceptionClass: "StandardError",
          exceptionMessage: "Something went wrong",
        },
      },
      () => assertRaises([StandardError], {}, () => TestJob.performNow("raise_error")),
    );
    const payload = event!.payload as Reported;
    assert(Array.isArray(payload.exceptionBacktrace));
    assert(isPresent(payload.jobId));
    assert(rbObjIsKindOf(payload.duration, rbCNumeric));
  });

  it("enqueue failed job", async () => {
    const failingEnqueueJobClass = class extends TestJob {
      static {
        this.beforeEnqueue(() => {
          throw new StandardError("Enqueue failed");
        });
      }
    };

    await assertEventReported(
      "active_job.enqueued",
      {
        payload: {
          jobClass: rbModName(failingEnqueueJobClass),
          queue: "default",
          adapter: ActiveJob.adapterName(Base.queueAdapter),
          exceptionClass: "StandardError",
          exceptionMessage: "Enqueue failed",
        },
      },
      () => assertRaises([StandardError], {}, () => failingEnqueueJobClass.performLater()),
    );
  });

  it("enqueue aborted job", async () => {
    const abortingEnqueueJobClass = class extends TestJob {
      static {
        this.beforeEnqueue(() => {
          kernelThrow(":abort");
        });
      }
    };

    await assertEventReported(
      "active_job.enqueued",
      {
        payload: {
          jobClass: rbModName(abortingEnqueueJobClass),
          queue: "default",
          adapter: ActiveJob.adapterName(Base.queueAdapter),
          aborted: true,
        },
      },
      () => abortingEnqueueJobClass.performLater(),
    );
  });

  it("perform aborted job", async () => {
    const abortingPerformJobClass = class extends TestJob {
      static {
        this.beforePerform(() => {
          kernelThrow(":abort");
        });
      }
    };

    await assertEventReported(
      "active_job.completed",
      {
        payload: { jobClass: rbModName(abortingPerformJobClass), queue: "default", aborted: true },
      },
      () => abortingPerformJobClass.performNow(),
    );
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("retry scheduled job", async () => {
    await assertEventReported(
      "active_job.retry_scheduled",
      {
        payload: {
          jobClass: rbModName(RetryJob),
          executions: 1,
          waitSeconds: 1,
          exceptionClass: "StandardError",
          exceptionMessage: "Retry me",
        },
      },
      () => assertRaises([StandardError], {}, () => RetryJob.performNow()),
    );
  });

  it("discard job", async () => {
    const event = await assertEventReported(
      "active_job.discarded",
      {
        payload: {
          jobClass: rbModName(DiscardJob),
          exceptionClass: "StandardError",
          exceptionMessage: "Discard me",
        },
      },
      () => DiscardJob.performNow(),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
  });

  it("bulk enqueue jobs", async () => {
    const jobs = [new TestJob(), new TestJob("arg1"), new TestJob("arg2")];

    await assertEventReported(
      "active_job.bulk_enqueued",
      {
        payload: {
          adapter: ActiveJob.adapterName(Base.queueAdapter),
          jobCount: 3,
          enqueuedCount: 3,
          failedEnqueueCount: 0,
          enqueuedClasses: { [rbModName(TestJob)!]: 3 },
        },
      },
      () => performAllLater(jobs),
    );
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("interrupt job", async () => {
    const event = await assertEventReported(
      "active_job.interrupt",
      {
        payload: {
          jobClass: rbModName(ContinuationJob),
          description: "not started",
          reason: "Interrupted",
        },
      },
      () => ContinuationJob.performNow({ action: ":interrupt" }),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("resume job", async () => {
    const event = await assertEventReported(
      "active_job.resume",
      { payload: { jobClass: rbModName(ContinuationJob), description: "after 'step'" } },
      () => ContinuationJob.performNow({ action: ":resume" }),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("step skipped job", async () => {
    const event = await assertEventReported(
      "active_job.step_skipped",
      { payload: { jobClass: rbModName(ContinuationJob), step: "step" } },
      () => ContinuationJob.performNow({ action: ":skip_step" }),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("step resumed job", async () => {
    const event = await assertEventReported(
      "active_job.step_started",
      { payload: { jobClass: rbModName(ContinuationJob), step: ":step", resumed: true } },
      () => ContinuationJob.performLater({ action: ":resume_step" }),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("step started job", async () => {
    const event = await assertEventReported(
      "active_job.step_started",
      { payload: { jobClass: rbModName(ContinuationJob), step: ":step" } },
      () => ContinuationJob.performNow({ action: ":step" }),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("step interrupted job", async () => {
    const event = await assertEventReported(
      "active_job.step",
      {
        payload: {
          jobClass: rbModName(ContinuationJob),
          step: ":interrupt_step",
          cursor: null,
          interrupted: true,
        },
      },
      () => ContinuationJob.performNow({ action: ":interrupt_step" }),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
    assert(isPresent(payload.duration));
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("step errored job", async () => {
    const event = await assertEventReported(
      "active_job.step",
      {
        payload: {
          jobClass: rbModName(ContinuationJob),
          step: ":error_step",
          cursor: null,
          exceptionClass: "RuntimeError",
          exceptionMessage: "Error",
        },
      },
      () =>
        assertRaises([StandardError], {}, () =>
          ContinuationJob.performNow({ action: ":error_step" }),
        ),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
    assert(isPresent(payload.duration));
  });

  it.skipIf(isAdapterIs("inline", "sneakers"))("step job", async () => {
    const event = await assertEventReported(
      "active_job.step",
      { payload: { jobClass: rbModName(ContinuationJob), step: ":step" } },
      () => ContinuationJob.performNow({ action: ":step" }),
    );
    const payload = event!.payload as Reported;
    assert(isPresent(payload.jobId));
    assert(isPresent(payload.duration));
  });
});
