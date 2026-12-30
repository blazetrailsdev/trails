import { Base } from "@blazetrails/activejob";
import { block } from "@blazetrails/ruby-compat/hash";
import { describe, expectTypeOf, it } from "vitest";

class GuestsCleanupJob extends Base {
  static {
    this.queueAs("default");
    this.retryOn(Error, { wait: 5, attempts: 3 });
    this.discardOn(TypeError);
  }

  async perform(...guests: string[]): Promise<number> {
    return guests.length;
  }
}

class InvitationJob extends Base {
  async perform(guest: string, { locale = "en" }: { locale?: string } = {}): Promise<string> {
    return `${guest} ${locale}`;
  }
}

describe("performLater", () => {
  it("answers the job, or false where it was not enqueued", () => {
    expectTypeOf(GuestsCleanupJob.performLater("a")).toEqualTypeOf<
      Promise<GuestsCleanupJob | false>
    >();
    expectTypeOf(GuestsCleanupJob.set({ wait: 60 }).performLater("a")).toEqualTypeOf<
      Promise<GuestsCleanupJob | false>
    >();
  });

  it("rejects options that are not a hash", () => {
    // @ts-expect-error performLater raises TypeError in Ruby: no implicit conversion of Symbol into Integer
    GuestsCleanupJob.set("wait");
  });

  it("takes the arguments of perform, or a job", () => {
    void GuestsCleanupJob.performLater();
    void GuestsCleanupJob.performLater("a", "b");
    void GuestsCleanupJob.performLater(new GuestsCleanupJob("a"));
    void InvitationJob.performLater("a", { locale: "fr" });
    void InvitationJob.set({ wait: 60 }).performLater("a");
    // @ts-expect-error perform takes strings
    void GuestsCleanupJob.performLater(1);
    // @ts-expect-error perform requires a guest
    void InvitationJob.performLater();
    // @ts-expect-error perform takes a locale that is a string
    void InvitationJob.performLater("a", { locale: 1 });
    // @ts-expect-error a job of another class is an argument, which perform does not take
    void InvitationJob.performLater(new GuestsCleanupJob("a"));
    // @ts-expect-error perform takes strings
    void GuestsCleanupJob.set({ wait: 60 }).performLater(1);
    // @ts-expect-error a configured job instantiates its class, so it takes no job
    void InvitationJob.set({ wait: 60 }).performLater(new InvitationJob("a"));
  });

  it("yields the job to a trailing block", () => {
    void GuestsCleanupJob.performLater(
      "a",
      block((job: GuestsCleanupJob) => job.enqueueError),
    );
    void InvitationJob.performLater(
      "a",
      block((job: InvitationJob) => job.enqueueError),
    );
    void InvitationJob.performLater(
      "a",
      { locale: "fr" },
      block((job: InvitationJob) => job.enqueueError),
    );
    void InvitationJob.performLater(
      new InvitationJob("a"),
      block((job: InvitationJob) => job.enqueueError),
    );
    void InvitationJob.set({ wait: 60 }).performLater(
      "a",
      block((job: InvitationJob) => job.enqueueError),
    );
    void InvitationJob.performLater(
      "a",
      block(() => null),
    );
    void InvitationJob.performLater(
      // @ts-expect-error the block is yielded the job
      "a",
      block((job: number) => job),
    );
  });
});

describe("performNow", () => {
  it("answers what perform does", () => {
    expectTypeOf(GuestsCleanupJob.performNow("a")).toEqualTypeOf<Promise<number>>();
    expectTypeOf(GuestsCleanupJob.performNow(new GuestsCleanupJob("a"))).toEqualTypeOf<
      Promise<number>
    >();
    expectTypeOf(InvitationJob.set({ queue: "low" }).performNow("a")).toEqualTypeOf<
      Promise<string>
    >();
  });

  it("takes the arguments of perform, or a job", () => {
    // @ts-expect-error perform takes strings
    void GuestsCleanupJob.performNow(1);
    // @ts-expect-error perform requires a guest
    void InvitationJob.performNow();
    // @ts-expect-error perform takes strings
    void GuestsCleanupJob.set({ queue: "low" }).performNow(1);
  });
});
