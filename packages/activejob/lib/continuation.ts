import { Exception } from "@blazetrails/ruby-compat/exception";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { stringToSym, symbolToS } from "@blazetrails/ruby-compat/symbol";
import "./continuable.js";
import { Step } from "./continuation/step.js";
import { Validation } from "./continuation/validation.js";
import { ActiveJob } from "./namespaces.js";

type Payload = Record<string, unknown>;
export type StepBlock = (step: Step) => unknown;

export interface ContinuableJob {
  checkpointBang(): Promise<void>;
  interruptBang(options: { reason: string }): Promise<never>;
  instrument(
    operation: string,
    payload?: Payload,
    block?: (payload: Payload) => unknown,
  ): Promise<unknown>;
}

export class Interrupt extends Exception {}

export class Error extends StandardError {}

export class InvalidStepError extends Error {}

export class CheckpointError extends Error {}

export class UnadvanceableCursorError extends Error {}

export class ResumeLimitError extends Error {}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Continuation extends Included<typeof Validation> {}

export class Continuation {
  static Step = Step;
  static Validation = Validation;
  static Interrupt = Interrupt;
  static Error = Error;
  static InvalidStepError = InvalidStepError;
  static CheckpointError = CheckpointError;
  static UnadvanceableCursorError = UnadvanceableCursorError;
  static ResumeLimitError = ResumeLimitError;

  static {
    include(this, Validation);
  }

  /** @internal */
  private _job: ContinuableJob;
  /** @internal */
  private _completed: string[];
  /** @internal */
  private _current: Step | null = null;
  /** @internal */
  private _encountered: string[];
  /** @internal */
  private _advanced: boolean;
  /** @internal */
  private _runningStep: boolean;
  /** @internal */
  private _isolating: boolean;

  constructor(job: ContinuableJob, serializedProgress: Payload) {
    this._job = job;
    this._completed = (
      Object.hasOwn(serializedProgress, "completed")
        ? (serializedProgress["completed"] as string[])
        : []
    ).map(stringToSym);
    if (Object.hasOwn(serializedProgress, "current")) {
      const [name, cursor] = serializedProgress["current"] as [string, unknown];
      this._current = this.newStep(stringToSym(name), cursor, { resumed: true });
    }
    this._encountered = [];
    this._advanced = false;
    this._runningStep = false;
    this._isolating = false;
  }

  async step(
    name: string,
    options: { start: unknown; isolated: boolean },
    block: StepBlock,
  ): Promise<void> {
    this.validateStepBang(name);
    this.encountered.push(name);

    if (this.isCompleted(name)) {
      await this.skipStep(name);
    } else {
      await this.runStep(name, options, block);
    }
  }

  toH(): Payload {
    return Object.fromEntries(
      Object.entries({
        completed: this.completed.map(symbolToS),
        current: this.current?.toA(),
      }).filter(([, value]) => value != null),
    );
  }

  description(): string {
    if (this.current) {
      return this.current.description();
    } else if (this.completed.length > 0) {
      return `after '${symbolToS(this.completed.at(-1)!)}'`;
    } else {
      return "not started";
    }
  }

  isStarted(): boolean {
    return this.completed.length > 0 || this.current != null;
  }

  isAdvanced(): boolean {
    return this._advanced;
  }

  instrumentation(): Payload {
    return {
      description: this.description(),
      completedSteps: this.completed,
      currentStep: this.current,
    };
  }

  /** @internal */
  private get job(): ContinuableJob {
    return this._job;
  }

  /** @internal */
  get encountered(): string[] {
    return this._encountered;
  }

  /** @internal */
  get completed(): string[] {
    return this._completed;
  }

  /** @internal */
  get current(): Step | null {
    return this._current;
  }

  /** @internal */
  isRunningStep(): boolean {
    return this._runningStep;
  }

  /** @internal */
  private isIsolating(): boolean {
    return this._isolating;
  }

  /** @internal */
  isCompleted(name: string): boolean {
    return this.completed.includes(name);
  }

  /** @internal */
  private newStep(name: string, cursor: unknown, options: { resumed: boolean }): Step {
    return new Step(name, cursor, { job: this.job, ...options });
  }

  /** @internal */
  private async skipStep(name: string): Promise<void> {
    await this.instrument("step_skipped", { step: name });
  }

  /** @internal */
  private async runStep(
    name: string,
    { start, isolated }: { start: unknown; isolated: boolean },
    block: StepBlock,
  ): Promise<void> {
    this._isolating ||= isolated;

    if (this.isIsolating() && this.isAdvanced()) {
      await this.job.interruptBang({ reason: ":isolating" });
    } else {
      await this.runStepInline(name, { start }, block);
    }
  }

  /** @internal */
  private async runStepInline(
    name: string,
    { start }: { start: unknown },
    block: StepBlock,
  ): Promise<void> {
    try {
      this._runningStep = true;
      this._current ??= this.newStep(name, start, { resumed: false });

      await this.instrumentingStep(this.current!, () => block(this.current!));

      this._completed.push(this._current.name);
      this._current = null;
      this._advanced = true;
    } finally {
      this._runningStep = false;
      this._advanced ||= this.current?.isAdvanced() ?? false;
    }
  }

  /** @internal */
  private async instrumentingStep(step: Step, block: () => unknown): Promise<unknown> {
    return await this.instrument("step", { step, interrupted: false }, async (payload) => {
      try {
        await this.instrument("step_started", { step });

        return await block();
      } catch (e) {
        if (!(e instanceof Interrupt)) throw e;
        payload["interrupted"] = true;
        throw e;
      }
    });
  }

  /** @internal */
  private async instrument(...args: Parameters<ContinuableJob["instrument"]>): Promise<unknown> {
    return await this.job.instrument(...args);
  }
}
ActiveJob.Continuation = Continuation;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Continuation, null, "ActiveJob::Continuation"],
  [() => CheckpointError, null, "ActiveJob::Continuation::CheckpointError"],
  [() => Error, null, "ActiveJob::Continuation::Error"],
  [() => Interrupt, null, "ActiveJob::Continuation::Interrupt"],
  [() => InvalidStepError, null, "ActiveJob::Continuation::InvalidStepError"],
  [() => ResumeLimitError, null, "ActiveJob::Continuation::ResumeLimitError"],
  [() => UnadvanceableCursorError, null, "ActiveJob::Continuation::UnadvanceableCursorError"],
]);
