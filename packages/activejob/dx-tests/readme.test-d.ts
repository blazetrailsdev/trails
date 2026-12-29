import { Base } from "@blazetrails/activejob";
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
});
