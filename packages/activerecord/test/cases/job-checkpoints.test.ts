import { describe, expect, it } from "vitest";
import { Base as ActiveJobBase, Continuable } from "@blazetrails/activejob";
import type { Step } from "@blazetrails/activejob/continuation/step.js";
import { assertNothingRaised, assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { include } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Base } from "../../lib/base.js";
import { JobCheckpoints } from "../../lib/trailties/job-checkpoints.js";
import { fixtures } from "../support/use-fixtures.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface CheckpointInTransactionJob extends Pick<Continuable, "step"> {}
class CheckpointInTransactionJob extends ActiveJobBase {
  static {
    include(this, Continuable);
    include(this, JobCheckpoints);
  }

  override async perform(): Promise<void> {
    await this.step(":checkpoint_in_transaction", async (step: Step) => {
      await Base.transaction(async () => {
        await step.checkpointBang();
      });
    });
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface CheckpointOutsideTransactionJob extends Pick<Continuable, "step"> {}
class CheckpointOutsideTransactionJob extends ActiveJobBase {
  static {
    include(this, Continuable);
    include(this, JobCheckpoints);
  }

  override async perform(): Promise<void> {
    await this.step(":checkpoint_outside_transaction", async (step: Step) => {
      await Base.transaction(async () => {});
      await step.checkpointBang();
    });
  }
}

describe("JobCheckpointTest", () => {
  fixtures([]);

  it("checkpoints in transactions raise", async () => {
    const exception = await assertRaises([StandardError], {}, () =>
      CheckpointInTransactionJob.performNow(),
    );
    expect(exception.message).toBe("Cannot checkpoint job with open transactions");
  });

  it("checkpoints outside transactions complete", async () => {
    await assertNothingRaised(() => CheckpointOutsideTransactionJob.performNow());
  });
});
