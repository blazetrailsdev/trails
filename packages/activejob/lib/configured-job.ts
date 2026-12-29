import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { ActiveJob } from "./namespaces.js";

interface ConfiguredJobClass {
  new (...args: unknown[]): {
    set(options: Record<string, unknown>): { performNow(): Promise<unknown> };
    enqueue(options: Record<string, unknown>): Promise<unknown>;
  };
}

export class ConfiguredJob<T = unknown> {
  private _options: Record<string, unknown>;
  private _jobClass: ConfiguredJobClass;

  constructor(jobClass: unknown, options: Record<string, unknown> = {}) {
    this._options = options;
    this._jobClass = jobClass as ConfiguredJobClass;
  }

  async performNow(...args: unknown[]): Promise<unknown> {
    return await new this._jobClass(...args).set(this._options).performNow();
  }

  async performLater(...args: unknown[]): Promise<T | false> {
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
