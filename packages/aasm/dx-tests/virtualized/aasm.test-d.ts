import { AASM, type InstanceBase } from "@blazetrails/aasm";
import { Base } from "@blazetrails/activerecord";
import { include } from "@blazetrails/activesupport";
import { describe, expectTypeOf, it } from "vitest";

class Job extends Base {
  static {
    include(this, AASM);

    this.aasm({ timestamps: true }, (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("running", "cleaned_up");
      aasm.event("run", (event) => {
        event.transitions({ from: "sleeping", to: "running" });
      });
    });

    this.aasm("review", { namespace: true, column: "review_state" }, (aasm) => {
      aasm.state("approved");
      aasm.event("approve");
    });
  }
}

class NightJob extends Job {
  static {
    this.aasm("review", (aasm) => {
      aasm.state("rejected");
    });
  }
}

describe("aasm", () => {
  it("types a predicate for each state and the methods of each event", () => {
    const job = new Job();
    expectTypeOf(job.isCleanedUp()).toEqualTypeOf<boolean>();
    expectTypeOf(job.run()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(job.runBang()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(job.mayRun()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(job.aasm("review")).toEqualTypeOf<InstanceBase>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'runing?' for a Job
    job.isRuning();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'rnu' for a Job
    void job.rnu();
  });

  it("names them by the machine's namespace, which a subclass keeps", () => {
    expectTypeOf(new Job().isReviewApproved()).toEqualTypeOf<boolean>();
    expectTypeOf(new Job().approveReview()).toEqualTypeOf<Promise<boolean>>();
    expectTypeOf(new NightJob().isReviewRejected()).toEqualTypeOf<boolean>();
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'review_rejected?' for a Job
    new Job().isReviewRejected();
  });

  it("types the constants and scopes of the class", () => {
    expectTypeOf(Job.STATE_CLEANED_UP).toEqualTypeOf<"cleaned_up">();
    expectTypeOf(Job.where({ id: 1 }).cleanedUp()).toEqualTypeOf(Job.where({ id: 1 }));
    // @ts-expect-error Ruby raises NoMethodError: undefined method 'cleand_up' for class Job
    Job.cleandUp();
  });
});
