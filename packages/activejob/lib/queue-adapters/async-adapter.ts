import { getEnv } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { ImmediateExecutor } from "@blazetrails/ruby-compat/immediate-executor";
import { toF, toI } from "@blazetrails/ruby-compat/numeric";
import { ScheduledTask } from "@blazetrails/ruby-compat/scheduled-task";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { ThreadPoolExecutor } from "@blazetrails/ruby-compat/thread-pool-executor";
import { Base } from "../base.js";
import { QueueAdapters } from "../namespaces.js";
import { AbstractAdapter } from "./abstract-adapter.js";

interface AsyncAdapterJob {
  queueName: unknown;
  providerJobId: unknown;
  serialize(): Record<string, unknown>;
}

type ExecutorOptions = Partial<ConstructorParameters<typeof ThreadPoolExecutor>[0]>;

export class AsyncAdapter extends AbstractAdapter {
  declare static JobWrapper: typeof JobWrapper;
  declare static Scheduler: typeof Scheduler;

  private _scheduler: Scheduler;

  constructor(executorOptions: ExecutorOptions = {}) {
    super();
    this._scheduler = new Scheduler(executorOptions);
  }

  override async enqueue(job: AsyncAdapterJob): Promise<unknown> {
    return await this._scheduler.enqueue(new JobWrapper(job), { queueName: job.queueName });
  }

  override async enqueueAt(job: AsyncAdapterJob, timestamp: number): Promise<unknown> {
    return await this._scheduler.enqueueAt(new JobWrapper(job), timestamp, {
      queueName: job.queueName,
    });
  }

  async shutdown({ wait = true }: { wait?: boolean } = {}): Promise<boolean | null> {
    return await this._scheduler.shutdown({ wait });
  }

  set immediate(immediate: boolean) {
    this._scheduler.immediate = immediate;
  }
}

export class JobWrapper {
  private _jobData: Record<string, unknown>;

  constructor(job: AsyncAdapterJob) {
    job.providerJobId = SecureRandom.uuid();
    this._jobData = job.serialize();
  }

  perform(): Promise<unknown> {
    return Base.execute(this._jobData);
  }
}

export class Scheduler {
  static readonly DEFAULT_EXECUTOR_OPTIONS = Object.freeze({
    minThreads: 0,
    maxThreads: Number(toI(getEnv("TRAILS_MAX_THREADS", "5"))),
    autoTerminate: true,
    idletime: 60,
    maxQueue: 0,
    fallbackPolicy: "caller_runs" as const,
  });

  immediate: boolean;
  private _immediateExecutor: ImmediateExecutor;
  private _asyncExecutor: ThreadPoolExecutor;

  constructor(options: ExecutorOptions = {}) {
    this.immediate = false;
    this._immediateExecutor = new ImmediateExecutor();
    this._asyncExecutor = new ThreadPoolExecutor({
      ...Scheduler.DEFAULT_EXECUTOR_OPTIONS,
      ...options,
    });
  }

  enqueue(job: JobWrapper, { queueName: _queueName }: { queueName: unknown }): unknown {
    return this.executor().post(job, (job: JobWrapper) => job.perform());
  }

  enqueueAt(job: JobWrapper, timestamp: number, { queueName }: { queueName: unknown }): unknown {
    const delay = timestamp - toF(Time.current());
    if (!this.immediate && delay > 0) {
      return ScheduledTask.execute(
        delay,
        { args: [job], executor: this.executor() },
        (job: JobWrapper) => job.perform(),
      );
    } else {
      return this.enqueue(job, { queueName });
    }
  }

  async shutdown({ wait = true }: { wait?: boolean } = {}): Promise<boolean | null> {
    this._asyncExecutor.shutdown();
    return wait ? await this._asyncExecutor.waitForTermination() : null;
  }

  executor(): ImmediateExecutor | ThreadPoolExecutor {
    return this.immediate ? this._immediateExecutor : this._asyncExecutor;
  }
}
QueueAdapters.AsyncAdapter = AsyncAdapter;
AsyncAdapter.JobWrapper = JobWrapper;
AsyncAdapter.Scheduler = Scheduler;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => AsyncAdapter, null, "ActiveJob::QueueAdapters::AsyncAdapter"],
  [() => JobWrapper, null, "ActiveJob::QueueAdapters::AsyncAdapter::JobWrapper"],
  [() => Scheduler, null, "ActiveJob::QueueAdapters::AsyncAdapter::Scheduler"],
]);
