import {
  NotificationEvent as Event,
  StructuredEventSubscriber as BaseStructuredEventSubscriber,
} from "@blazetrails/activesupport";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { tally } from "@blazetrails/ruby-compat/enumerable";
import { round, toI } from "@blazetrails/ruby-compat/numeric";
import { rbModName, rbObjClass, rtest } from "@blazetrails/ruby-compat/object";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { Base } from "./base.js";
import type { Step } from "./continuation/step.js";
import { ActiveJob } from "./namespaces.js";

type Payload = Record<string, unknown>;

export class StructuredEventSubscriber extends BaseStructuredEventSubscriber {
  enqueue(event: Event): void {
    const job = event.payload.job as Base;
    const adapter = event.payload.adapter;
    const exception = (event.payload.exception_object ?? job.enqueueError) as Error | null;
    const payload: Payload = {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      queue: job.queueName,
      adapter: ActiveJob.adapterName(adapter),
      aborted: event.payload.aborted,
    };

    if (exception) {
      payload.exceptionClass = rbModName(rbObjClass(exception));
      payload.exceptionMessage = exception.message;
    }

    if ((rbObjClass(job) as unknown as typeof Base).isLogArguments) {
      payload.arguments = job.arguments;
    }

    this.emitEvent("active_job.enqueued", payload);
  }

  enqueueAt(event: Event): void {
    const job = event.payload.job as Base;
    const adapter = event.payload.adapter;
    const exception = (event.payload.exception_object ?? job.enqueueError) as Error | null;
    const payload: Payload = {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      queue: job.queueName,
      scheduledAt: job.scheduledAt,
      adapter: ActiveJob.adapterName(adapter),
      aborted: event.payload.aborted,
    };

    if (exception) {
      payload.exceptionClass = rbModName(rbObjClass(exception));
      payload.exceptionMessage = exception.message;
    }

    if ((rbObjClass(job) as unknown as typeof Base).isLogArguments) {
      payload.arguments = job.arguments;
    }

    this.emitEvent("active_job.enqueued_at", payload);
  }

  /**
   * @missingRailsName tally — PERMANENT
   * @missingRailsName size — PERMANENT
   */
  enqueueAll(event: Event): void {
    const jobs = event.payload.jobs as Base[];
    const adapter = event.payload.adapter;
    const enqueuedCount = Number(toI(event.payload.enqueued_count ?? null));
    const failedCount = jobs.length - enqueuedCount;

    this.emitEvent("active_job.bulk_enqueued", {
      adapter: ActiveJob.adapterName(adapter),
      jobCount: jobs.length,
      enqueuedCount,
      failedEnqueueCount: failedCount,
      enqueuedClasses: Object.fromEntries(
        tally(
          jobs
            .filter((job) => jobs.length === enqueuedCount || rtest(job.isSuccessfullyEnqueued()))
            .map((job) => rbModName(rbObjClass(job))),
        ),
      ),
    });
  }

  performStart(event: Event): void {
    const job = event.payload.job as Base;
    const payload: Payload = {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      queue: job.queueName,
      enqueuedAt: job.enqueuedAt?.utc().iso8601(9),
    };
    if ((rbObjClass(job) as unknown as typeof Base).isLogArguments) {
      payload.arguments = job.arguments;
    }
    this.emitEvent("active_job.started", payload);
  }

  perform(event: Event): void {
    const job = event.payload.job as Base;
    const exception = event.payload.exception_object as Error | null | undefined;
    const adapter = event.payload.adapter;
    const payload: Payload = {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      queue: job.queueName,
      adapter: ActiveJob.adapterName(adapter),
      aborted: event.payload.aborted,
      duration: round(event.duration, 2),
    };

    if (exception) {
      payload.exceptionClass = rbModName(rbObjClass(exception));
      payload.exceptionMessage = exception.message;
      payload.exceptionBacktrace = excBacktrace(exception);
    }

    this.emitEvent("active_job.completed", payload);
  }

  enqueueRetry(event: Event): void {
    const job = event.payload.job as Base;
    const exception = event.payload.error as Error | null | undefined;
    const wait = event.payload.wait;

    this.emitEvent("active_job.retry_scheduled", {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      executions: job.executions,
      waitSeconds: toI(wait),
      exceptionClass: exception && rbModName(rbObjClass(exception)),
      exceptionMessage: exception?.message,
    });
  }

  retryStopped(event: Event): void {
    const job = event.payload.job as Base;
    const exception = event.payload.error as Error;

    this.emitEvent("active_job.retry_stopped", {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      executions: job.executions,
      exceptionClass: rbModName(rbObjClass(exception)),
      exceptionMessage: exception.message,
    });
  }

  discard(event: Event): void {
    const job = event.payload.job as Base;
    const exception = event.payload.error as Error;

    this.emitEvent("active_job.discarded", {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      exceptionClass: rbModName(rbObjClass(exception)),
      exceptionMessage: exception.message,
    });
  }

  interrupt(event: Event): void {
    const job = event.payload.job as Base;
    const description = event.payload.description;
    const reason = event.payload.reason;

    this.emitEvent("active_job.interrupt", {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      description,
      reason,
    });
  }

  resume(event: Event): void {
    const job = event.payload.job as Base;
    const description = event.payload.description;

    this.emitEvent("active_job.resume", {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      description,
    });
  }

  /**
   * @missingRailsName name — PERMANENT
   * @missingRailsName name — PERMANENT
   */
  stepSkipped(event: Event): void {
    const job = event.payload.job as Base;
    const step = event.payload.step as string;

    this.emitEvent("active_job.step_skipped", {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      step: symbolToS(step),
    });
  }

  stepStarted(event: Event): void {
    const job = event.payload.job as Base;
    const step = event.payload.step as Step;

    this.emitEvent("active_job.step_started", {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      step: step.name,
      cursor: step.cursor,
      resumed: step.isResumed(),
    });
  }

  step(event: Event): void {
    const job = event.payload.job as Base;
    const step = event.payload.step as Step;
    const exception = event.payload.exception_object as Error | null | undefined;
    const payload: Payload = {
      jobClass: rbModName(rbObjClass(job)),
      jobId: job.jobId,
      step: step.name,
      cursor: step.cursor,
      interrupted: event.payload.interrupted,
      duration: round(event.duration, 2),
    };

    if (exception) {
      payload.exceptionClass = rbModName(rbObjClass(exception));
      payload.exceptionMessage = exception.message;
    }

    this.emitEvent("active_job.step", payload);
  }
}

StructuredEventSubscriber.attachTo("active_job");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StructuredEventSubscriber, null, "ActiveJob::StructuredEventSubscriber"]]);
