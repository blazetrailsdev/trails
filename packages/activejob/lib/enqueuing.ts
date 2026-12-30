import { classAttribute, Concern, extend } from "@blazetrails/activesupport";
import { type Block, type block, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { classModule, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import type { Execution } from "./execution.js";
import { ActiveJob } from "./namespaces.js";

export class EnqueueError extends StandardError {}
ActiveJob.EnqueueError = EnqueueError;

export interface QueueAdapterLike {
  enqueue(job: unknown): unknown;
  enqueueAt(job: unknown, timestamp: number): unknown;
  enqueueAll?(jobs: unknown[]): unknown;
}

export interface EnqueuingJob {
  queueAdapter: unknown;
  scheduledAt: unknown;
  successfullyEnqueued: unknown;
  enqueueError: unknown;
  isSuccessfullyEnqueued(): unknown;
  set(options: Record<string, unknown>): unknown;
  runCallbacks(kind: string, block?: () => unknown): unknown;
  enqueue(options?: Record<string, unknown>): Promise<unknown>;
}

type PerformLaterBlock<T> = ReturnType<typeof block<(job: T) => unknown>> | Block<unknown>;

type WithBlock<A extends unknown[], B, Given extends unknown[] = []> = A extends []
  ? [...Given, B]
  : A[number][] extends A
    ? [...Given, ...A, B]
    : A extends [infer H, ...infer R]
      ? WithBlock<R, B, [...Given, H]>
      : A extends [(infer H)?, ...infer R]
        ? [...Given, B] | WithBlock<R, B, [...Given, H | undefined]>
        : [...Given, ...A, B];

export type PerformLaterArguments<T, A extends unknown[]> = A | WithBlock<A, PerformLaterBlock<T>>;

export class ClassMethods {
  static async performLater<T extends Pick<Execution, "perform">>(
    this: { prototype: T; jobOrInstantiate(...args: unknown[]): unknown },
    ...args: PerformLaterArguments<NoInfer<T>, Parameters<T["perform"]> | [job: NoInfer<T>]>
  ): Promise<T | false> {
    const blk = rbBlockGivenP(args[args.length - 1])
      ? (args.pop() as (job: unknown) => unknown)
      : undefined;
    const job = this.jobOrInstantiate(...args) as EnqueuingJob;
    const enqueueResult = await job.enqueue();

    if (blk !== undefined) await blk(job);

    return enqueueResult as T | false;
  }

  /** @internal */
  static jobOrInstantiate(this: new (...args: unknown[]) => unknown, ...args: unknown[]): unknown {
    return rbObjIsKindOf(args[0], this) ? args[0] : new this(...args);
  }
}

export class Enqueuing {
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;

  async enqueue(
    this: Enqueuing & EnqueuingJob,
    options: Record<string, unknown> = {},
  ): Promise<unknown> {
    this.set(options);
    this.successfullyEnqueued = false;
    this.enqueueError = null;

    await this.rawEnqueue();

    const successfullyEnqueued = this.isSuccessfullyEnqueued();
    if (successfullyEnqueued != null && successfullyEnqueued !== false) {
      return this;
    } else {
      return false;
    }
  }

  /** @internal */
  private async rawEnqueue(this: Enqueuing & EnqueuingJob): Promise<unknown> {
    return await this.runCallbacks("enqueue", () => this._rawEnqueue());
  }

  /** @internal */
  private async _rawEnqueue(this: Enqueuing & EnqueuingJob): Promise<unknown> {
    try {
      if (this.scheduledAt != null && this.scheduledAt !== false) {
        await (this.queueAdapter as QueueAdapterLike).enqueueAt(this, toF(this.scheduledAt));
      } else {
        await (this.queueAdapter as QueueAdapterLike).enqueue(this);
      }

      return (this.successfullyEnqueued = true);
    } catch (e) {
      if (!(e instanceof EnqueueError)) throw e;
      return (this.enqueueError = e);
    }
  }
}
extend(Enqueuing, Concern);
(Enqueuing as unknown as { included(base: null, block: (this: object) => void): void }).included(
  null,
  function (this: object) {
    classAttribute.call(this, "enqueueAfterTransactionCommit", {
      instanceAccessor: false,
      instancePredicate: false,
      default: false,
    });
  },
);
Object.defineProperty(Enqueuing, "ClassMethods", { value: ClassMethods });

ActiveJob.Enqueuing = Enqueuing;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => EnqueueError, null, "ActiveJob::EnqueueError"],
  [() => Enqueuing, null, "ActiveJob::Enqueuing"],
  [() => ClassMethods, null, "ActiveJob::Enqueuing::ClassMethods"],
]);
