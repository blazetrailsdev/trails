import { rbFSleep } from "@blazetrails/ruby-compat/thread";

import type { Listener, ListenerBlock } from "../listener.js";
import type { QueueOptimizer, SquashedChanges } from "../queue-optimizer.js";
import type { Queue, QueueEvent } from "./queue.js";

export class Config {
  readonly listener: Listener;
  readonly eventQueue: Queue;
  readonly minDelayBetweenEvents: number;
  private _queueOptimizer: QueueOptimizer;
  private _block: ListenerBlock | null;

  constructor(
    listener: Listener,
    eventQueue: Queue,
    queueOptimizer: QueueOptimizer,
    waitForDelay: number,
    block: ListenerBlock | null,
  ) {
    this.listener = listener;
    this.eventQueue = eventQueue;
    this._queueOptimizer = queueOptimizer;
    this.minDelayBetweenEvents = waitForDelay;
    this._block = block;
  }

  sleep(seconds: number): Promise<number> {
    return rbFSleep(seconds);
  }

  async call(...args: [string[], string[], string[]]): Promise<void> {
    await this._block?.(...args);
  }

  isCallable(): ListenerBlock | null {
    return this._block;
  }

  optimizeChanges(changes: QueueEvent[]): Promise<SquashedChanges> {
    return this._queueOptimizer.smooshChanges(changes);
  }
}
