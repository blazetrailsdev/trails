import { Continuable } from "@blazetrails/activejob";
import { constSet, include, rbFSleep as sleep, TopLevel } from "@blazetrails/ruby-compat";
import { ApplicationJob } from "./application-job.js";
import type { JobResult } from "./job-result.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ContinuableJob extends Pick<Continuable, "step"> {}

export class ContinuableJob extends ApplicationJob {
  static {
    include(this, Continuable);
  }

  async perform(result: JobResult, { pause = 0 }: { pause?: number } = {}): Promise<void> {
    await this.step(":step_one", async () => {
      await result.updateBang({ queue_name: this.queueName, status: "started", value: "step_one" });
      if (pause > 0) await sleep(pause);
      await result.updateBang({ queue_name: this.queueName, status: "stepped", value: "step_one" });
    });
    await this.step(":step_two", async () => {
      if (pause > 0) await sleep(pause);
      await result.updateBang({ queue_name: this.queueName, status: "stepped", value: "step_two" });
    });
  }
}
constSet(TopLevel, "ContinuableJob", ContinuableJob);
