import {
  Callbacks as ASCallbacks,
  type Included,
  type BroadcastLogger,
  type Logger,
  Rescuable,
  runLoadHooks,
  zone,
} from "@blazetrails/activesupport";
import { Hash, rbHashSRuby2KeywordsHash } from "@blazetrails/ruby-compat/hash";
import { extend, include, isModuleIncluded, rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { TopLevel, rbObjClass } from "@blazetrails/ruby-compat/object";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Callbacks, ClassMethods as CallbacksClassMethods } from "./callbacks.js";
import { ClassMethods, Core } from "./core.js";
import { Enqueuing, ClassMethods as EnqueuingClassMethods } from "./enqueuing.js";
import { ClassMethods as ExceptionsClassMethods, Exceptions } from "./exceptions.js";
import { ClassMethods as ExecutionClassMethods, Execution } from "./execution.js";
import "./configured-job.js";
import type { Continuable } from "./continuable.js";
import { Instrumentation } from "./instrumentation.js";
import "./log-subscriber.js";
import "./structured-event-subscriber.js";
import { Logging } from "./logging.js";
import { ActiveJob } from "./namespaces.js";
import { ClassMethods as QueueAdapterClassMethods, QueueAdapter } from "./queue-adapter.js";
import "./queue-adapters.js";
import { ClassMethods as QueueNameClassMethods, QueueName } from "./queue-name.js";
import { ClassMethods as QueuePriorityClassMethods, QueuePriority } from "./queue-priority.js";
import { ExecutionState } from "./execution-state.js";

export interface Base
  extends
    Core,
    QueueAdapter,
    Enqueuing,
    Execution,
    Exceptions,
    Rescuable,
    Included<typeof ASCallbacks>,
    Pick<Included<typeof Instrumentation>, "instrument"> {
  get logger(): Logger | BroadcastLogger | null;
  set logger(logger: Logger | BroadcastLogger | null);
}

export class Base {
  declare static deserialize: typeof ClassMethods.deserialize;
  declare static set: typeof ClassMethods.set;
  declare static queueAdapter: unknown;
  declare static queueAdapterName: string;
  declare static _queueAdapterName: string | null;
  declare static _queueAdapter: unknown;
  /** @internal */
  declare static assignAdapter: typeof QueueAdapterClassMethods.assignAdapter;
  /** @internal */
  declare static isQueueAdapter: typeof QueueAdapterClassMethods.isQueueAdapter;
  declare static defaultQueueName: unknown;
  declare static setCallback: typeof ASCallbacks.ClassMethods.setCallback;
  declare static beforePerform: typeof CallbacksClassMethods.beforePerform;
  declare static afterPerform: typeof CallbacksClassMethods.afterPerform;
  declare static aroundPerform: typeof CallbacksClassMethods.aroundPerform;
  declare static beforeEnqueue: typeof CallbacksClassMethods.beforeEnqueue;
  declare static afterEnqueue: typeof CallbacksClassMethods.afterEnqueue;
  declare static aroundEnqueue: typeof CallbacksClassMethods.aroundEnqueue;
  declare static queueAs: typeof QueueNameClassMethods.queueAs;
  declare static queueNameFromPart: typeof QueueNameClassMethods.queueNameFromPart;
  declare static queueName: unknown;
  declare static queueNameDelimiter: string;
  declare static isQueueNameDelimiter: boolean;
  declare static queueNamePrefix: unknown;
  declare static defaultPriority: unknown;
  declare static queueWithPriority: typeof QueuePriorityClassMethods.queueWithPriority;
  declare static priority: unknown;
  declare static enqueueAfterTransactionCommit: boolean | string;
  declare static performLater: typeof EnqueuingClassMethods.performLater;
  declare static jobOrInstantiate: typeof EnqueuingClassMethods.jobOrInstantiate;
  declare static performNow: typeof ExecutionClassMethods.performNow;
  declare static execute: typeof ExecutionClassMethods.execute;
  declare static rescueFrom: typeof Rescuable.ClassMethods.rescueFrom;
  declare static afterDiscardProcs: Exceptions["afterDiscardProcs"];
  declare static isAfterDiscardProcs: boolean;
  declare static retryJitter: number;
  declare static retryOn: typeof ExceptionsClassMethods.retryOn;
  declare static discardOn: typeof ExceptionsClassMethods.discardOn;
  declare static afterDiscard: typeof ExceptionsClassMethods.afterDiscard;
  declare static logger: Logger | BroadcastLogger | null;
  declare static logArguments: boolean;
  declare static isLogArguments: boolean;
  declare static rescueHandlers: unknown[][];

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm getPrototypeOf — PERMANENT
   * @inventedArm throw — PERMANENT
   * @inlinedFrom ActiveJob::Core#initialize rails/v8.1.4.1/activejob/lib/active_job/core.rb:103-112
   * @inlinedFrom ActiveJob::Continuable#initialize rails/v8.1.4.1/activejob/lib/active_job/continuable.rb:23-27
   * @inlinedFrom ActiveJob::BatchId#initialize solid_queue/v1.7.2/lib/active_job/batch_id.rb:19-22
   */
  constructor(...arguments_: unknown[]) {
    const last = arguments_[arguments_.length - 1];
    if (
      typeof last === "object" &&
      last !== null &&
      Object.getPrototypeOf(last) === Object.prototype &&
      rbObjIsKindOf(last, Hash)
    ) {
      arguments_[arguments_.length - 1] = rbHashSRuby2KeywordsHash(last);
    }
    const klass = rbObjClass(this) as unknown as { queueName: unknown; priority: unknown };
    this._arguments = arguments_;
    this.jobId = SecureRandom.uuid();
    this.queueName = klass.queueName;
    this.scheduledAt = null;
    this.priority = klass.priority;
    this.executions = 0;
    this.exceptionExecutions = {};
    const timeZone = zone();
    if (timeZone === false) throw new NoMethodError("undefined method `name' for false", "name");
    this.timezone = timeZone?.name ?? null;
    /** @inventedArm if — PERMANENT */
    if (isModuleIncluded(new.target, ActiveJob.BatchId)) {
      const host = this as this & { batchId?: unknown; isSolidQueueJob(): boolean };
      if (host.isSolidQueueJob()) {
        host.batchId = (
          TopLevel as { SolidQueue?: { Batch: { currentBatchId(): unknown } } }
        ).SolidQueue!.Batch.currentBatchId();
      }
    }
    /** @inventedArm if — PERMANENT */
    if (isModuleIncluded(new.target, ActiveJob.Continuable)) {
      const host = this as unknown as Continuable;
      host.resumptions = 0;
      host.continuation = new ActiveJob.Continuation(host, {});
    }
  }
}
include(Base, Core);
include(Base, QueueAdapter);
include(Base, QueueName);
include(Base, QueuePriority);
extend(Base, ClassMethods);
include(Base, Enqueuing);
include(Base, Execution);
include(Base, Callbacks);
include(Base, Exceptions);
include(Base, Instrumentation);
include(Base, Logging);
include(Base, ExecutionState);
ActiveJob.Base = Base;

runLoadHooks("active_job", Base);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Base, null, "ActiveJob::Base"]]);
