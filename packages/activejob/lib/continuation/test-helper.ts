import { ExecutionContext, with as with_ } from "@blazetrails/activesupport";
import { classModule, include, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import type { Continuable } from "../continuable.js";
import { Continuation } from "../continuation.js";
import type { TestAdapter } from "../queue-adapters/test-adapter.js";
import { TestHelper as ActiveJobTestHelper } from "../test-helper.js";

type JobClass = abstract new (...args: never[]) => unknown;
type SerializedContinuation = { completed: string[]; current?: [string, unknown] };

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TestHelper extends ActiveJobTestHelper {}

export class TestHelper {
  static readonly [classModule] = true;

  static {
    include(this, ActiveJobTestHelper);
  }

  async interruptJobDuringStep(
    job: JobClass,
    step: string,
    options: { cursor?: unknown } | (() => unknown) = {},
    block: (() => unknown) | null = null,
  ): Promise<unknown> {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    const { cursor = null } = options;
    this.requireActiveJobTestAdapterBang("interrupt_job_during_step");
    return await with_(
      this.queueAdapter() as TestAdapter,
      { stopping: () => this.isDuringStep(job, step, { cursor }) },
      () => block!(),
    );
  }

  async interruptJobAfterStep(job: JobClass, step: string, block: () => unknown): Promise<unknown> {
    this.requireActiveJobTestAdapterBang("interrupt_job_after_step");
    return await with_(
      this.queueAdapter() as TestAdapter,
      { stopping: () => this.isAfterStep(job, step) },
      () => block(),
    );
  }

  /** @internal */
  continuationFor(klass: JobClass): SerializedContinuation | null {
    const job = ExecutionContext.toH()["job"] as Continuable | null;
    if (job && rbObjIsKindOf(job, klass)) {
      return (job.continuation?.toH() as SerializedContinuation | undefined) ?? null;
    }
    return null;
  }

  /** @internal */
  isDuringStep(
    job: JobClass,
    step: string,
    { cursor = null }: { cursor?: unknown } = {},
  ): boolean | null {
    const continuation = this.continuationFor(job);
    if (continuation) {
      return rbEqual(continuation["current"], [symbolToS(step), cursor]);
    }
    return null;
  }

  /** @internal */
  isAfterStep(job: JobClass, step: string): boolean | null {
    const continuation = this.continuationFor(job);
    if (continuation) {
      return (
        continuation["completed"].at(-1) === symbolToS(step) && continuation["current"] == null
      );
    }
    return null;
  }
}
Object.defineProperty(Continuation, "TestHelper", {
  value: TestHelper,
  writable: true,
  enumerable: true,
  configurable: true,
});
