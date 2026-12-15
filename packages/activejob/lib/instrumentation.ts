import { Concern, extend, Notifications } from "@blazetrails/activesupport";
import { block } from "@blazetrails/ruby-compat/hash";
import { defineModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { ActiveJob } from "./namespaces.js";

interface InstrumentationJob {
  scheduledAt: unknown;
  queueAdapter: unknown;
  _haltedCallbackHookCalled?: unknown;
  instrument(
    operation: string,
    payload?: Record<string, unknown>,
    block?: (payload: Record<string, unknown>) => unknown,
  ): Promise<unknown>;
}

interface InstrumentationClass {
  aroundEnqueue(...filters: unknown[]): void;
}

/** @internal */
export async function instrumentEnqueueAll(
  queueAdapter: unknown,
  jobs: unknown[],
  block: (payload: Record<string, unknown>) => Promise<unknown>,
): Promise<unknown> {
  const payload: Record<string, unknown> = { adapter: queueAdapter, jobs: jobs };
  return await Notifications.instrument("enqueue_all.active_job", payload, async () => {
    const result = await block(payload);
    payload["enqueued_count"] = result;
    return result;
  });
}
Object.assign(ActiveJob, { instrumentEnqueueAll });

async function performNow(this: InstrumentationJob): Promise<unknown> {
  return await this.instrument("perform", {}, () => rbCallSuper(this, performNow));
}

/** @internal */
async function _performJob(this: InstrumentationJob): Promise<unknown> {
  await this.instrument("perform_start");
  return await rbCallSuper(this, _performJob);
}

async function instrument(
  this: InstrumentationJob,
  operation: string,
  payload: Record<string, unknown> = {},
  block?: (payload: Record<string, unknown>) => unknown,
): Promise<unknown> {
  payload["job"] = this;
  payload["adapter"] = this.queueAdapter;

  return await Notifications.instrument(
    `${operation}.active_job`,
    payload,
    async (payload: Record<string, unknown>) => {
      const value = block ? await block(payload) : null;
      if (Object.hasOwn(this, "_haltedCallbackHookCalled"))
        payload["aborted"] = this._haltedCallbackHookCalled;
      this._haltedCallbackHookCalled = null;
      return value;
    },
  );
}

/** @internal */
function haltedCallbackHook(this: InstrumentationJob, ...args: unknown[]): void {
  rbCallSuper(this, haltedCallbackHook, ...args);
  this._haltedCallbackHookCalled = true;
}

export const Instrumentation = defineModule(
  { performNow, instrument },
  {},
  { _performJob, haltedCallbackHook },
);
extend(Instrumentation, Concern);

Concern.included.call(Instrumentation, null, function (this: InstrumentationClass) {
  this.aroundEnqueue(
    block(function (this: InstrumentationJob, _: unknown, block: () => unknown) {
      return this.scheduledAt != null && this.scheduledAt !== false
        ? this.instrument("enqueue_at", {}, block)
        : this.instrument("enqueue", {}, block);
    }),
  );
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Instrumentation, null, "ActiveJob::Instrumentation"]]);
