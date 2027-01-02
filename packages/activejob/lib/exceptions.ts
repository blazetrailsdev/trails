import {
  ActiveSupport,
  classAttribute,
  Concern,
  Duration,
  extend,
  seconds,
} from "@blazetrails/activesupport";
import { block, rbBlockGivenP, slice } from "@blazetrails/ruby-compat/hash";
import { Kernel, classModule } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbObjAsString, rbObjClass } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { SetOptions } from "./core.js";
import { ActiveJob } from "./namespaces.js";

type AfterDiscardProc = {
  proc(this: object, job: object, exception: Error): unknown;
}["proc"];
type RetryBlock = (job: unknown, error: unknown) => unknown;

interface ExceptionsJob {
  scheduledAt: unknown;
  queueName: unknown;
  priority: unknown;
  executions: number | null;
  exceptionExecutions: Record<string, number> | null;
  afterDiscardProcs: AfterDiscardProc[];
  instrument(
    operation: string,
    payload?: Record<string, unknown>,
    block?: () => unknown,
  ): Promise<unknown>;
  enqueue(options?: SetOptions): Promise<unknown>;
  retryJob(options?: RetryJobOptions): Promise<unknown>;
  determineDelay(options: {
    secondsOrDurationOrAlgorithm: unknown;
    executions: number;
    jitter?: unknown;
  }): number | Duration;
  determineJitterForDelay(delay: number, jitter: number): number;
  executionsFor(exceptions: unknown): number | null;
  runAfterDiscardProcs(exception: unknown): Promise<void>;
}

interface ExceptionsClass {
  afterDiscardProcs: AfterDiscardProc[];
  retryJitter: number;
  rescueFrom(...args: unknown[]): void;
}

interface RetryOnOptions {
  wait?: unknown;
  attempts?: number | ":unlimited";
  queue?: SetOptions["queue"];
  priority?: SetOptions["priority"];
  jitter?: unknown;
  report?: boolean;
}

const JITTER_DEFAULT = {};

export class ClassMethods {
  static retryOn(this: ExceptionsClass, ...exceptions: unknown[]): void {
    const blk = rbBlockGivenP(exceptions[exceptions.length - 1])
      ? (exceptions.pop() as RetryBlock)
      : undefined;
    const last = exceptions[exceptions.length - 1];
    const options: RetryOnOptions =
      typeof last === "object" && last !== null && Object.getPrototypeOf(last) === Object.prototype
        ? (exceptions.pop() as RetryOnOptions)
        : {};
    const {
      wait = seconds(3),
      attempts = 5,
      queue = null,
      priority = null,
      jitter = JITTER_DEFAULT,
      report = false,
    } = options;
    this.rescueFrom(
      ...exceptions,
      block(async function (this: ExceptionsJob, error: unknown) {
        const executions = this.executionsFor(exceptions);
        if (attempts === ":unlimited" || executions! < attempts) {
          if (report)
            await ActiveSupport.errorReporter.report(error as Error, {
              source: "application.active_job",
            });
          return await this.retryJob({
            wait: this.determineDelay({
              secondsOrDurationOrAlgorithm: wait,
              executions: executions!,
              jitter: jitter,
            }),
            queue: queue,
            priority: priority,
            error: error,
          });
        } else {
          if (blk !== undefined) {
            await this.instrument("retry_stopped", { error: error }, () => blk(this, error));
            return await this.runAfterDiscardProcs(error);
          } else {
            await this.instrument("retry_stopped", { error: error });
            await this.runAfterDiscardProcs(error);
            throw error;
          }
        }
      }),
    );
  }

  static discardOn(this: ExceptionsClass, ...exceptions: unknown[]): void {
    const blk = rbBlockGivenP(exceptions[exceptions.length - 1])
      ? (exceptions.pop() as RetryBlock)
      : undefined;
    const last = exceptions[exceptions.length - 1];
    const { report = false }: { report?: boolean } =
      typeof last === "object" && last !== null && Object.getPrototypeOf(last) === Object.prototype
        ? (exceptions.pop() as { report?: boolean })
        : {};
    this.rescueFrom(
      ...exceptions,
      block(async function (this: ExceptionsJob, error: unknown) {
        return await this.instrument("discard", { error: error }, async () => {
          if (report)
            await ActiveSupport.errorReporter.report(error as Error, {
              source: "application.active_job",
            });
          if (blk !== undefined) await blk(this, error);
          return await this.runAfterDiscardProcs(error);
        });
      }),
    );
  }

  static afterDiscard<K extends ExceptionsClass & (abstract new (...args: never[]) => object)>(
    this: K,
    blk: (this: InstanceType<K>, job: InstanceType<K>, exception: Error) => unknown,
  ): void {
    this.afterDiscardProcs = [...this.afterDiscardProcs, blk];
  }
}

export type RetryJobOptions = SetOptions & { error?: unknown };

export class Exceptions {
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;
  declare afterDiscardProcs: AfterDiscardProc[];

  async retryJob(this: ExceptionsJob, options: RetryJobOptions = {}): Promise<unknown> {
    return await this.instrument("enqueue_retry", slice(options, "error", "wait"), async () => {
      const [scheduledAt, queueName, priority] = [this.scheduledAt, this.queueName, this.priority];
      try {
        return await this.enqueue(options);
      } finally {
        [this.scheduledAt, this.queueName, this.priority] = [scheduledAt, queueName, priority];
      }
    });
  }

  /** @internal */
  determineDelay(
    this: ExceptionsJob,
    {
      secondsOrDurationOrAlgorithm,
      executions,
      jitter = JITTER_DEFAULT,
    }: {
      secondsOrDurationOrAlgorithm: unknown;
      executions: number;
      jitter?: unknown;
    },
  ): number | Duration {
    jitter =
      jitter === JITTER_DEFAULT
        ? (rbObjClass(this) as unknown as ExceptionsClass).retryJitter
        : jitter != null && jitter !== false
          ? jitter
          : 0.0;

    if (secondsOrDurationOrAlgorithm === ":polynomially_longer") {
      const delay = executions ** 4;
      const delayJitter = this.determineJitterForDelay(delay, jitter as number);
      return delay + delayJitter + 2;
    } else if (
      secondsOrDurationOrAlgorithm instanceof Duration ||
      Number.isInteger(secondsOrDurationOrAlgorithm)
    ) {
      const delay =
        secondsOrDurationOrAlgorithm instanceof Duration
          ? secondsOrDurationOrAlgorithm.toI()
          : (secondsOrDurationOrAlgorithm as number);
      const delayJitter = this.determineJitterForDelay(delay, jitter as number);
      return delay + delayJitter;
    } else if (typeof secondsOrDurationOrAlgorithm === "function") {
      const algorithm = secondsOrDurationOrAlgorithm as (executions: number) => number | Duration;
      return algorithm(executions);
    } else {
      throw new RuntimeError(
        `Couldn't determine a delay based on ${rbInspect(secondsOrDurationOrAlgorithm)}`,
      );
    }
  }

  /** @internal */
  determineJitterForDelay(delay: number, jitter: number): number {
    if (jitter === 0) return 0.0;
    return (Kernel.rand() as number) * delay * jitter;
  }

  /** @internal */
  executionsFor(this: ExceptionsJob, exceptions: unknown): number | null {
    const exceptionExecutions = this.exceptionExecutions;
    if (exceptionExecutions != null) {
      const key = rbObjAsString(exceptions);
      return (exceptionExecutions[key] = (exceptionExecutions[key] ?? 0) + 1);
    } else {
      return this.executions;
    }
  }

  /** @internal */
  async runAfterDiscardProcs(exception: unknown): Promise<void> {
    const exceptions: unknown[] = [];
    for (const blk of this.afterDiscardProcs) {
      try {
        await blk.call(this, this, exception as Error);
      } catch (e) {
        if (!(e instanceof StandardError)) throw e;
        exceptions.push(e);
      }
    }
    if (exceptions.length !== 0) throw exceptions[exceptions.length - 1];
  }
}
extend(Exceptions, Concern);
(Exceptions as unknown as { included(base: null, block: (this: object) => void): void }).included(
  null,
  function (this: object) {
    classAttribute.call(this, "retryJitter", {
      instanceAccessor: false,
      instancePredicate: false,
      default: 0.0,
    });
    classAttribute.call(this, "afterDiscardProcs", { default: [] });
  },
);
Object.defineProperty(Exceptions, "ClassMethods", { value: ClassMethods });

ActiveJob.Exceptions = Exceptions;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Exceptions, null, "ActiveJob::Exceptions"],
  [() => ClassMethods, null, "ActiveJob::Exceptions::ClassMethods"],
]);
