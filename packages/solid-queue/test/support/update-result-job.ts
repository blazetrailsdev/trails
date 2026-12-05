import { isBlank } from "@blazetrails/activesupport";
import { constSet, rbFSleep as sleep, TopLevel } from "@blazetrails/ruby-compat";
import { ApplicationJob } from "./application-job.js";
import type { JobResult } from "./job-result.js";

export class UpdateResultJob extends ApplicationJob {
  async perform(
    jobResult: JobResult,
    {
      name,
      pause = null,
      exception = null,
    }: { name: string; pause?: number | null; exception?: (new () => Error) | null },
  ): Promise<void> {
    if (!isBlank(jobResult.status)) jobResult.status += " + ";
    jobResult.status += `s${name}`;
    console.error("TRACE start", name, Date.now());

    if (pause != null) await sleep(pause);
    if (exception != null) throw new exception();

    jobResult.status += `c${name}`;
    await jobResult.saveBang();
    console.error("TRACE done", name, Date.now());
  }
}
constSet(TopLevel, "UpdateResultJob", UpdateResultJob);
