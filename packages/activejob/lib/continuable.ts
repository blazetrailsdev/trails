import { classAttribute, Concern, extend, runLoadHooks, seconds } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { classModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { rtest, toS } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { Continuation, ContinuableJob, StepBlock } from "./continuation.js";
import "./continuation.js";
import { ActiveJob } from "./namespaces.js";

type JobData = Record<string, unknown>;

interface StepOptions {
  start?: unknown;
  isolated?: boolean;
}

interface Host extends ContinuableJob {
  queueAdapter: { isStopping(): unknown };
  executionsFor(exceptions: unknown): number | null;
  retryJob(options?: Record<string, unknown>): Promise<unknown>;
}

interface ContinuableClass {
  aroundPerform(...filters: unknown[]): void;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Continuable extends Host {}

export class Continuable {
  static readonly [classModule] = true;

  declare readonly maxResumptions: number | null;
  declare readonly resumeOptions: Record<string, unknown>;
  declare readonly resumeErrorsAfterAdvancing: boolean;
  declare readonly isResumeErrorsAfterAdvancing: boolean;

  /** @internal */
  declare _resumptions: number;
  /** @internal */
  declare _continuation: Continuation;

  get resumptions(): number {
    return this._resumptions;
  }
  set resumptions(value: number) {
    this._resumptions = value;
  }

  get continuation(): Continuation {
    return this._continuation;
  }
  set continuation(value: Continuation) {
    this._continuation = value;
  }

  async step(
    stepName: string,
    options: StepOptions | StepBlock = {},
    block: StepBlock | null = null,
  ): Promise<void> {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    const { start = null, isolated = false } = options;

    if (block == null) {
      const stepMethod = rbObjMethod(this, stepName);

      if (stepMethod.arity() > 1) {
        throw new ArgumentError(
          `Step method '${symbolToS(stepName)}' must accept 0 or 1 arguments`,
        );
      }

      if (stepMethod.parameters().some(([type]) => type === ":key" || type === ":keyreq")) {
        throw new ArgumentError(
          `Step method '${symbolToS(stepName)}' must not accept keyword arguments`,
        );
      }

      block = stepMethod.arity() === 0 ? (_) => stepMethod.call() : (step) => stepMethod.call(step);
    }
    if (this.continuation.isAdvanced()) await this.checkpointBang();
    await this.continuation.step(stepName, { start, isolated }, block);
  }

  serialize(): JobData {
    return {
      ...(rbCallSuper(this, Continuable.prototype.serialize) as JobData),
      continuation: this.continuation.toH(),
      resumptions: this.resumptions,
    };
  }

  deserialize(jobData: JobData): void {
    rbCallSuper(this, Continuable.prototype.deserialize, jobData);
    this.continuation = new ActiveJob.Continuation(
      this,
      Object.hasOwn(jobData, "continuation") ? (jobData["continuation"] as JobData) : {},
    );
    this.resumptions = Object.hasOwn(jobData, "resumptions")
      ? (jobData["resumptions"] as number)
      : 0;
  }

  async checkpointBang(): Promise<void> {
    if (rtest(await this.queueAdapter.isStopping())) {
      await this.interruptBang({ reason: ":stopping" });
    }
  }

  async interruptBang({ reason }: { reason: string }): Promise<never> {
    await this.instrument("interrupt", { reason, ...this.continuation.instrumentation() });
    throw new ActiveJob.Continuation.Interrupt(
      `Interrupted ${this.continuation.description()} (${isSymbol(reason) ? symbolToS(reason) : toS(reason)})`,
    );
  }

  /** @internal */
  async continue(block: () => unknown): Promise<unknown> {
    try {
      if (this.continuation.isStarted()) {
        this.resumptions += 1;
        await this.instrument("resume", this.continuation.instrumentation());
      }

      return await block();
    } catch (e) {
      if (e instanceof ActiveJob.Continuation.Interrupt) {
        return await this.resumeJob(e);
      } else if (e instanceof ActiveJob.Continuation.Error) {
        throw e;
      } else if (e instanceof Exception && !(e instanceof StandardError)) {
        throw e;
      } else if (this.isResumeErrorsAfterAdvancing && this.continuation.isAdvanced()) {
        return await this.resumeJob(e);
      } else {
        throw e;
      }
    }
  }

  /** @internal */
  async resumeJob(exception: unknown): Promise<unknown> {
    this.executionsFor(exception);
    if (this.maxResumptions == null || this.resumptions < this.maxResumptions) {
      return await this.retryJob({ ...this.resumeOptions });
    } else {
      throw new ActiveJob.Continuation.ResumeLimitError(
        `Job was resumed a maximum of ${this.maxResumptions} times`,
      );
    }
  }
}
extend(Continuable, Concern);
(Continuable as unknown as { included(base: null, block: (this: object) => void): void }).included(
  null,
  function (this: object) {
    classAttribute.call(this, "maxResumptions", { instanceWriter: false });
    classAttribute.call(this, "resumeOptions", {
      instanceWriter: false,
      default: { wait: seconds(5) },
    });
    classAttribute.call(this, "resumeErrorsAfterAdvancing", {
      instanceWriter: false,
      default: true,
    });

    (this as ContinuableClass).aroundPerform(":continue");
  },
);
ActiveJob.Continuable = Continuable;

runLoadHooks("active_job_continuable", Continuable);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Continuable, null, "ActiveJob::Continuable"]]);
