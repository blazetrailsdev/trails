import {
  Concern,
  extend,
  IsolatedExecutionState,
  threadMattrAccessor,
  threadMattrKey,
} from "@blazetrails/activesupport";
import { rbFSend, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { LiveBroadcast } from "./live-broadcast.js";

type Callback = (this: LiveBroadcastableHost) => unknown;

interface LiveBroadcastableClassHost {
  suppressedInertiaBroadcasts: boolean | null;
  modelName: { plural: string };
  afterCommit(callback: Callback): void;
  afterCreateCommit(callback: Callback): void;
  afterUpdateCommit(callback: Callback): void;
  afterDestroyCommit(callback: Callback): void;
}

interface LiveBroadcastableHost {
  inertiaBroadcastLater(stream: unknown): Promise<unknown>;
}

export const ClassMethods = {
  inertiaBroadcasts(
    this: LiveBroadcastableClassHost,
    stream: unknown = this.modelName.plural,
  ): void {
    this.afterCreateCommit(function () {
      return this.inertiaBroadcastLater(stream);
    });
    this.afterUpdateCommit(function () {
      return this.inertiaBroadcastLater(this);
    });
    this.afterDestroyCommit(function () {
      return this.inertiaBroadcastLater(this);
    });
  },

  inertiaBroadcastsTo(this: LiveBroadcastableClassHost, stream: unknown): void {
    this.afterCommit(async function () {
      const target = await (rbObjRespondTo(stream, "call")
        ? rbProcCall(stream, this)
        : rbFSend(this, stream));
      if (target != null) await this.inertiaBroadcastLater(target);
    });
  },

  /** @inventedArm fork — PERMANENT */
  async suppressingInertiaBroadcasts<T>(
    this: LiveBroadcastableClassHost,
    block: () => T | Promise<T>,
  ): Promise<T> {
    return IsolatedExecutionState.fork(
      threadMattrKey(this, "suppressedInertiaBroadcasts"),
      async () => {
        const original = this.suppressedInertiaBroadcasts;
        try {
          this.suppressedInertiaBroadcasts = true;
          return await block();
        } finally {
          this.suppressedInertiaBroadcasts = original;
        }
      },
    );
  },
};

export const LiveBroadcastable = {
  ClassMethods,

  /** @internal */
  async inertiaBroadcastLater(this: LiveBroadcastableHost, stream: unknown): Promise<unknown> {
    if ((this.constructor as unknown as LiveBroadcastableClassHost).suppressedInertiaBroadcasts) {
      return null;
    }

    return LiveBroadcast.broadcastLater(stream);
  },
};
extend(LiveBroadcastable, Concern);
Concern.included.call(LiveBroadcastable, null, function (this: object) {
  threadMattrAccessor.call(this, "suppressedInertiaBroadcasts", { instanceAccessor: false });
});
