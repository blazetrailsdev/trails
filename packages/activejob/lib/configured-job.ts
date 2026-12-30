import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import type { PerformLaterArguments } from "./enqueuing.js";
import type { Execution } from "./execution.js";
import { ActiveJob } from "./namespaces.js";

interface ConfiguredJobClass {
  new (...args: unknown[]): {
    set(options: Record<string, unknown>): { performNow(): Promise<unknown> };
    enqueue(options: Record<string, unknown>): Promise<unknown>;
  };
}

export class ConfiguredJob<T extends Pick<Execution, "perform"> = Execution> {
  private _options: Record<string, unknown>;
  private _jobClass: ConfiguredJobClass;

  constructor(jobClass: { prototype: T }, options: Record<string, unknown> = {}) {
    this._options = options;
    this._jobClass = jobClass as typeof jobClass & ConfiguredJobClass;
  }

  async performNow(
    ...args: Parameters<T["perform"]>
  ): Promise<Awaited<ReturnType<T["perform"]>> | Error | false | null> {
    return (await new this._jobClass(...args).set(this._options).performNow()) as
      Awaited<ReturnType<T["perform"]>> | Error | false | null;
  }

  async performLater(
    ...args: PerformLaterArguments<T, Parameters<T["perform"]>>
  ): Promise<T | false> {
    const blk = rbBlockGivenP(args[args.length - 1])
      ? (args.pop() as (job: unknown) => unknown)
      : undefined;
    const job = new this._jobClass(...args);
    const enqueueResult = await job.enqueue(this._options);

    if (blk !== undefined) await blk(job);

    return enqueueResult as T | false;
  }
}
ActiveJob.ConfiguredJob = ConfiguredJob;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ConfiguredJob, null, "ActiveJob::ConfiguredJob"]]);
