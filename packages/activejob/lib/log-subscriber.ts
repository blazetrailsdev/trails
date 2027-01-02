import {
  any,
  BacktraceCleaner,
  classAttribute,
  isPresent,
  LogSubscriber as BaseLogSubscriber,
  NotificationEvent as Event,
  pluralize,
  type BroadcastLogger,
  type Logger,
} from "@blazetrails/activesupport";
import { GlobalID } from "@blazetrails/globalid";
import { Time } from "@blazetrails/date";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { sortBy, tally } from "@blazetrails/ruby-compat/enumerable";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { Hash, transformValues } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { round, toI } from "@blazetrails/ruby-compat/numeric";
import {
  rbInspect,
  rbModName,
  rbModToS,
  rbObjAsString,
  rbObjClass,
  rtest,
  toS,
} from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { verboseEnqueueLogs } from "./active-job.js";
import { Base } from "./base.js";
import { ActiveJob } from "./namespaces.js";

interface LoggedStep {
  name: string;
  cursor: unknown;
  isResumed(): unknown;
}

interface LoggedJob {
  jobId: string | null;
  queueName: string;
  arguments: unknown[];
  executions: number | null;
  enqueuedAt: { utc(): { iso8601(fractionDigits: number): string } } | null;
  scheduledAt: unknown;
  enqueueError: unknown;
  isSuccessfullyEnqueued(): unknown;
}

export class LogSubscriber extends BaseLogSubscriber {
  static override toString(): string {
    return "ActiveJob::LogSubscriber";
  }

  declare static backtraceCleaner: BacktraceCleaner;
  declare backtraceCleaner: BacktraceCleaner;

  enqueue(event: Event): void {
    const job = event.payload.job as LoggedJob;
    const ex = (event.payload.exception_object as Error | null) || (job.enqueueError as Error);

    if (ex) {
      this.error(null, () => {
        return `Failed enqueuing ${rbModName(rbObjClass(job))} to ${this._queueName(event)}: ${rbObjAsString(rbObjClass(ex))} (${rbObjAsString(ex.message)})`;
      });
    } else if (rtest(event.payload.aborted)) {
      this.info(null, () => {
        return `Failed enqueuing ${rbModName(rbObjClass(job))} to ${this._queueName(event)}, a before_enqueue callback halted the enqueuing execution.`;
      });
    } else {
      this.info(null, () => {
        return (
          `Enqueued ${rbModName(rbObjClass(job))} (Job ID: ${job.jobId}) to ${this._queueName(event)}` +
          this._argsInfo(job)
        );
      });
    }
  }

  enqueueAt(event: Event): void {
    const job = event.payload.job as LoggedJob;
    const ex = (event.payload.exception_object as Error | null) || (job.enqueueError as Error);

    if (ex) {
      this.error(null, () => {
        return `Failed enqueuing ${rbModName(rbObjClass(job))} to ${this._queueName(event)}: ${rbObjAsString(rbObjClass(ex))} (${rbObjAsString(ex.message)})`;
      });
    } else if (rtest(event.payload.aborted)) {
      this.info(null, () => {
        return `Failed enqueuing ${rbModName(rbObjClass(job))} to ${this._queueName(event)}, a before_enqueue callback halted the enqueuing execution.`;
      });
    } else {
      this.info(null, () => {
        return (
          `Enqueued ${rbModName(rbObjClass(job))} (Job ID: ${job.jobId}) to ${this._queueName(event)} at ${rbObjAsString(this._scheduledAt(event))}` +
          this._argsInfo(job)
        );
      });
    }
  }

  enqueueAll(event: Event): void {
    this.info(null, () => {
      const jobs = event.payload.jobs as LoggedJob[];
      const adapter = event.payload.adapter;
      const enqueuedCount = Number(toI(event.payload.enqueued_count ?? null));

      if (enqueuedCount === jobs.length) {
        return this._enqueuedJobsMessage(adapter, jobs);
      } else if (any(jobs, (job) => job.isSuccessfullyEnqueued())) {
        const enqueuedJobs = jobs.filter((job) => rtest(job.isSuccessfullyEnqueued()));

        const failedEnqueueCount = jobs.length - enqueuedCount;
        if (failedEnqueueCount === 0) {
          return this._enqueuedJobsMessage(adapter, enqueuedJobs);
        } else {
          return (
            `${this._enqueuedJobsMessage(adapter, enqueuedJobs)}. ` +
            `Failed enqueuing ${failedEnqueueCount} ${pluralize("job", failedEnqueueCount)}`
          );
        }
      } else {
        const failedEnqueueCount = jobs.length - enqueuedCount;
        return (
          `Failed enqueuing ${failedEnqueueCount} ${pluralize("job", failedEnqueueCount)} ` +
          `to ${ActiveJob.adapterName(adapter)}`
        );
      }
    });
  }

  performStart(event: Event): void {
    this.info(null, () => {
      const job = event.payload.job as LoggedJob;
      const enqueueInfo = isPresent(job.enqueuedAt)
        ? ` enqueued at ${job.enqueuedAt!.utc().iso8601(9)}`
        : "";

      return (
        `Performing ${rbModName(rbObjClass(job))} (Job ID: ${job.jobId}) from ${this._queueName(event)}` +
        enqueueInfo +
        this._argsInfo(job)
      );
    });
  }

  perform(event: Event): void {
    const job = event.payload.job as LoggedJob;
    const ex = event.payload.exception_object as Error | null | undefined;
    if (ex) {
      const cleanedBacktrace = this.backtraceCleaner.clean(excBacktrace(ex) as string[]);
      this.error(null, () => {
        return (
          `Error performing ${rbModName(rbObjClass(job))} (Job ID: ${job.jobId}) from ${this._queueName(event)} in ${rbObjAsString(new Number(round(event.duration, 2)))}ms: ${rbObjAsString(rbObjClass(ex))} (${rbObjAsString(ex.message)}):\n` +
          rbFArray(cleanedBacktrace).join("\n")
        );
      });
    } else if (rtest(event.payload.aborted)) {
      this.error(null, () => {
        return `Error performing ${rbModName(rbObjClass(job))} (Job ID: ${job.jobId}) from ${this._queueName(event)} in ${rbObjAsString(new Number(round(event.duration, 2)))}ms: a before_perform callback halted the job execution`;
      });
    } else {
      this.info(null, () => {
        return `Performed ${rbModName(rbObjClass(job))} (Job ID: ${job.jobId}) from ${this._queueName(event)} in ${rbObjAsString(new Number(round(event.duration, 2)))}ms`;
      });
    }
  }

  enqueueRetry(event: Event): void {
    const job = event.payload.job as LoggedJob;
    const ex = event.payload.error as Error | null | undefined;
    const wait = event.payload.wait;

    this.info(null, () => {
      if (ex) {
        return `Retrying ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId}) after ${job.executions} attempts in ${toI(wait)} seconds, due to a ${rbObjAsString(rbObjClass(ex))} (${rbObjAsString(ex.message)}).`;
      } else {
        return `Retrying ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId}) after ${job.executions} attempts in ${toI(wait)} seconds.`;
      }
    });
  }

  retryStopped(event: Event): void {
    const job = event.payload.job as LoggedJob;
    const ex = event.payload.error as Error;

    this.error(null, () => {
      return `Stopped retrying ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId}) due to a ${rbObjAsString(rbObjClass(ex))} (${rbObjAsString(ex.message)}), which reoccurred on ${job.executions} attempts.`;
    });
  }

  discard(event: Event): void {
    const job = event.payload.job as LoggedJob;
    const ex = event.payload.error as Error;

    this.error(null, () => {
      return `Discarded ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId}) due to a ${rbObjAsString(rbObjClass(ex))} (${rbObjAsString(ex.message)}).`;
    });
  }

  interrupt(event: Event): void {
    const job = event.payload.job as LoggedJob;
    this.info(null, () => {
      return `Interrupted ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId}) ${rbObjAsString(event.payload.description)} (${isSymbol(event.payload.reason) ? symbolToS(event.payload.reason) : toS(event.payload.reason)})`;
    });
  }

  resume(event: Event): void {
    const job = event.payload.job as LoggedJob;
    this.info(null, () => {
      return `Resuming ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId}) ${rbObjAsString(event.payload.description)}`;
    });
  }

  stepSkipped(event: Event): void {
    const job = event.payload.job as LoggedJob;
    this.info(null, () => {
      return `Step '${symbolToS(event.payload.step as string)}' skipped ${rbObjAsString(rbObjClass(job))}`;
    });
  }

  stepStarted(event: Event): void {
    const job = event.payload.job as LoggedJob;
    const step = event.payload.step as LoggedStep;
    this.info(null, () => {
      if (rtest(step.isResumed())) {
        return `Step '${symbolToS(step.name)}' resumed from cursor '${rbObjAsString(step.cursor)}' for ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId})`;
      } else {
        return `Step '${symbolToS(step.name)}' started for ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId})`;
      }
    });
  }

  step(event: Event): void {
    const job = event.payload.job as LoggedJob;
    const step = event.payload.step as LoggedStep;
    const ex = event.payload.exception_object as Error | null | undefined;

    if (rtest(event.payload.interrupted)) {
      this.info(null, () => {
        return `Step '${symbolToS(step.name)}' interrupted at cursor '${rbObjAsString(step.cursor)}' for ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId}) in ${rbObjAsString(new Number(round(event.duration, 2)))}ms`;
      });
    } else if (ex) {
      this.error(null, () => {
        return `Error during step '${symbolToS(step.name)}' at cursor '${rbObjAsString(step.cursor)}' for ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId}) in ${rbObjAsString(new Number(round(event.duration, 2)))}ms: ${rbObjAsString(rbObjClass(ex))} (${rbObjAsString(ex.message)})`;
      });
    } else {
      this.info(null, () => {
        return `Step '${symbolToS(step.name)}' completed for ${rbObjAsString(rbObjClass(job))} (Job ID: ${job.jobId}) in ${rbObjAsString(new Number(round(event.duration, 2)))}ms`;
      });
    }
  }

  /** @internal */
  private _queueName(event: Event): string {
    return (
      ActiveJob.adapterName(event.payload.adapter) +
      `(${rbObjAsString((event.payload.job as LoggedJob).queueName)})`
    );
  }

  /** @internal */
  private _argsInfo(job: LoggedJob): string {
    const klass = rbObjClass(job) as unknown as { isLogArguments: boolean };
    if (klass.isLogArguments && any(job.arguments)) {
      return (
        " with arguments: " + job.arguments.map((arg) => rbInspect(this._format(arg))).join(", ")
      );
    } else {
      return "";
    }
  }

  /** @internal */
  private _format(arg: unknown): unknown {
    if (rbObjIsKindOf(arg, Hash)) {
      // eslint-disable-next-line blazetrails/ruby-compat-native-required -- arg may be a ruby-compat Hash
      return transformValues(arg as Record<string, unknown>, (value) => this._format(value));
    } else if (Array.isArray(arg)) {
      return arg.map((value) => this._format(value));
    } else if (rbObjIsKindOf(arg, GlobalID.Identification)) {
      try {
        return (arg as { toGlobalId(): unknown }).toGlobalId();
      } catch (error) {
        if (error instanceof Exception && !(error instanceof StandardError)) throw error;
        return arg;
      }
    } else {
      return arg;
    }
  }

  /** @internal */
  private _scheduledAt(event: Event): Time {
    return Time.at((event.payload.job as LoggedJob).scheduledAt).utc();
  }

  /** @internal */
  override get logger(): Logger | BroadcastLogger | null {
    return Base.logger;
  }

  protected override info(progname: string | null = null, block?: () => string): boolean | null {
    if (!super.info(progname, block)) return null;

    if (verboseEnqueueLogs()) {
      return this._logEnqueueSource();
    }
    return null;
  }

  protected override error(progname: string | null = null, block?: () => string): boolean | null {
    if (!super.error(progname, block)) return null;

    if (verboseEnqueueLogs()) {
      return this._logEnqueueSource();
    }
    return null;
  }

  /** @internal */
  private _logEnqueueSource(): boolean | null {
    const source = this._enqueueSourceLocation();

    if (source) {
      return this.logger!.info(`↳ ${source}`);
    }
    return null;
  }

  /** @internal */
  private _enqueueSourceLocation(): string | null {
    return this.backtraceCleaner.firstCleanFrame();
  }

  /** @internal */
  private _enqueuedJobsMessage(adapter: unknown, enqueuedJobs: LoggedJob[]): string {
    const enqueuedCount = enqueuedJobs.length;
    const jobClassesCounts = sortBy(
      tally(enqueuedJobs.map((job) => rbObjClass(job))),
      ([, v]) => -v,
    );
    return (
      `Enqueued ${enqueuedCount} ${pluralize("job", enqueuedCount)} to ${ActiveJob.adapterName(adapter)}` +
      ` (${jobClassesCounts.map(([klass, count]) => `${count} ${rbModToS(klass)}`).join(", ")})`
    );
  }
}

classAttribute.call(LogSubscriber, "backtraceCleaner", { default: new BacktraceCleaner() });

LogSubscriber.subscribeLogLevel("enqueue", "info");
LogSubscriber.subscribeLogLevel("enqueue_at", "info");
LogSubscriber.subscribeLogLevel("enqueue_all", "info");
LogSubscriber.subscribeLogLevel("perform_start", "info");
LogSubscriber.subscribeLogLevel("perform", "info");
LogSubscriber.subscribeLogLevel("enqueue_retry", "info");
LogSubscriber.subscribeLogLevel("retry_stopped", "error");
LogSubscriber.subscribeLogLevel("discard", "error");
LogSubscriber.subscribeLogLevel("interrupt", "info");
LogSubscriber.subscribeLogLevel("resume", "info");
LogSubscriber.subscribeLogLevel("step_skipped", "info");
LogSubscriber.subscribeLogLevel("step_started", "info");
LogSubscriber.subscribeLogLevel("step", "error");

LogSubscriber.attachTo("active_job");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => LogSubscriber, null, "ActiveJob::LogSubscriber"]]);
