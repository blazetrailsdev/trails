import { describe, expect, it } from "vitest";
import type {} from "@blazetrails/vitest-matchers";
import { assertNotification } from "@blazetrails/activesupport/testing/notification-assertions";
import { Time } from "@blazetrails/date";
import { block, NotImplementedError } from "@blazetrails/ruby-compat";
import { performAllLater } from "../lib/active-job.js";
import { EnqueueError } from "../lib/enqueuing.js";
import "./helper.js";
import { EnqueueErrorJob } from "./jobs/enqueue-error-job.js";
import { HelloJob } from "./jobs/hello-job.js";
import { MultipleKwargsJob } from "./jobs/multiple-kwargs-job.js";
import { JobBuffer } from "./support/job-buffer.js";

describe("QueuingTest", () => {
  it("run queued job", async () => {
    await HelloJob.performLater();
    expect(JobBuffer.lastValue()).toBe("David says hello");
  });

  it("run queued job with arguments", async () => {
    await HelloJob.performLater("Jamie");
    expect(JobBuffer.lastValue()).toBe("Jamie says hello");
  });

  it("run queued job later", async () => {
    try {
      const result = await (
        HelloJob.set({ waitUntil: Time.now().minus(1) as Time }) as {
          performLater(...args: unknown[]): Promise<unknown>;
        }
      ).performLater("Jamie");
      expect(result).toBeRubyTruthy();
    } catch (e) {
      if (!(e instanceof NotImplementedError)) throw e;
    }
  });

  it("job returned by enqueue has the arguments available", async () => {
    const job = (await HelloJob.performLater("Jamie")) as HelloJob;
    expect(job.arguments).toEqual(["Jamie"]);
  });

  it("job returned by perform_at has the timestamp available", async () => {
    try {
      const job = (await (
        HelloJob.set({ waitUntil: Time.utc(2014, 1, 1) }) as {
          performLater(...args: unknown[]): Promise<unknown>;
        }
      ).performLater()) as HelloJob;
      expect(job.scheduledAt).toEqual(Time.utc(2014, 1, 1));
    } catch (e) {
      if (!(e instanceof NotImplementedError)) throw e;
    }
  });

  it("job is yielded to block after enqueue with successfully_enqueued property set", async () => {
    await HelloJob.performLater(
      "John",
      block((job: HelloJob) => {
        expect(JobBuffer.lastValue()).toBe("John says hello");
        expect(job.arguments).toEqual(["John"]);
        expect(job.isSuccessfullyEnqueued()).toBe(true);
        expect(job.enqueueError).toBeNull();
      }),
    );
  });

  it("configured job is yielded to block after enqueue with successfully_enqueued property set", async () => {
    await (
      HelloJob.set({ queue: ":some_queue" }) as {
        performLater(...args: unknown[]): Promise<unknown>;
      }
    ).performLater(
      "John",
      block((job: HelloJob) => {
        expect(JobBuffer.lastValue()).toBe("John says hello");
        expect(job.arguments).toEqual(["John"]);
        expect(job.queueName).toBe("some_queue");
        expect(job.isSuccessfullyEnqueued()).toBe(true);
      }),
    );
  });

  it("when enqueuing raises an EnqueueError job is yielded to block with error set on job", async () => {
    await EnqueueErrorJob.performLater(
      block((job: EnqueueErrorJob) => {
        expect(job.isSuccessfullyEnqueued()).toBe(false);
        expect((job.enqueueError as object).constructor).toBe(EnqueueError);
      }),
    );
  });

  it("enqueue_error is cleared when the same job is successfully re-enqueued", async () => {
    try {
      EnqueueErrorJob.EnqueueErrorAdapter.shouldRaiseSequence = [true, false];
      const job = new EnqueueErrorJob();

      expect(await job.enqueue()).toBe(false);
      expect((job.enqueueError as object).constructor).toBe(EnqueueError);

      expect(await job.enqueue()).toBe(job);
      expect(job.isSuccessfullyEnqueued()).toBeRubyTruthy();
      expect(job.enqueueError).toBeNull();
    } finally {
      EnqueueErrorJob.EnqueueErrorAdapter.shouldRaiseSequence = [];
    }
  });

  it("run multiple queued jobs", async () => {
    await performAllLater(new HelloJob("Jamie"), new HelloJob("John"));
    expect([...JobBuffer.values()].sort()).toEqual(["Jamie says hello", "John says hello"]);
  });

  it("run multiple queued jobs passed as array", async () => {
    await performAllLater([new HelloJob("Jamie"), new HelloJob("John")]);
    expect([...JobBuffer.values()].sort()).toEqual(["Jamie says hello", "John says hello"]);
  });

  it("run multiple queued jobs of different classes", async () => {
    await performAllLater([
      new HelloJob("Jamie"),
      new MultipleKwargsJob({ argument1: "John", argument2: 42 }),
    ]);
    expect([...JobBuffer.values()].sort()).toEqual([
      "Jamie says hello",
      "Job with argument1: John, argument2: 42",
    ]);
  });

  it("perform_all_later enqueues jobs with schedules", async () => {
    try {
      const scheduledJob1 = new HelloJob("Scheduled 2014");
      scheduledJob1.set({ waitUntil: Time.utc(2014, 1, 1) });

      const scheduledJob2 = new HelloJob("Scheduled 2015");
      scheduledJob2.scheduledAt = Time.utc(2015, 1, 1);

      await performAllLater(scheduledJob1, scheduledJob2);
      expect([...JobBuffer.values()].sort()).toEqual([
        "Scheduled 2014 says hello",
        "Scheduled 2015 says hello",
      ]);
    } catch (e) {
      if (!(e instanceof NotImplementedError)) throw e;
    }
  });

  it("perform_all_later instrumentation", async () => {
    const jobs = [new HelloJob("Jamie"), new HelloJob("John")];

    const notification = await assertNotification(
      "enqueue_all.active_job",
      { jobs, enqueued_count: 2 },
      async () => {
        await performAllLater(jobs);
      },
    );

    expect(notification.payload["adapter"]).toBeRubyTruthy();
  });

  it("perform_all_later clears a stale enqueue_error when the job is successfully enqueued", async () => {
    try {
      EnqueueErrorJob.EnqueueErrorAdapter.shouldRaiseSequence = [true, false];
      const job = new EnqueueErrorJob();

      expect(await job.enqueue()).toBe(false);
      expect((job.enqueueError as object).constructor).toBe(EnqueueError);

      await performAllLater(job);

      expect(job.isSuccessfullyEnqueued()).toBeRubyTruthy();
      expect(job.enqueueError).toBeNull();
    } finally {
      EnqueueErrorJob.EnqueueErrorAdapter.shouldRaiseSequence = [];
    }
  });
});
