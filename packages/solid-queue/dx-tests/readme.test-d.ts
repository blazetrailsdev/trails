import { Job, ReadyExecution, SolidQueue } from "@blazetrails/solid-queue";
import { describe, expectTypeOf, it } from "vitest";

describe("Job", () => {
  it("is a record", () => {
    expectTypeOf(Job.findBy({ activeJobId: "1" })).toEqualTypeOf<Promise<Job | null>>();
    expectTypeOf(ReadyExecution.count()).toEqualTypeOf<Promise<number>>();
    expectTypeOf(SolidQueue.preserveFinishedJobs).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'nope'
    Job.nope();
  });
});
