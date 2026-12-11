import { TopLevel } from "@blazetrails/ruby-compat/object";

import type { ListenerBlock } from "./listener.js";

import { Config } from "./event/config.js";
import { Processor } from "./event/processor.js";
import { Queue } from "./event/queue.js";
import { Listener, type ListenerOptions } from "./listener.js";
import { logger, setLogger } from "./logger.js";
import { MonotonicTime } from "./monotonic-time.js";
import { QueueOptimizer } from "./queue-optimizer.js";
import { Silencer } from "./silencer.js";
import { Thread } from "./thread.js";

export { Listener, type ListenerBlock, type ListenerOptions } from "./listener.js";

const listeners: WeakRef<Listener>[] = [];

export const Listen = {
  Event: { Config, Processor, Queue },
  Listener,
  MonotonicTime,
  QueueOptimizer,
  Silencer,
  Thread,
  logger,
  setLogger,

  to(...args: (string | ListenerOptions | ListenerBlock)[]): Listener {
    const listener = new Listen.Listener(...args);
    listeners.push(new WeakRef(listener));
    return listener;
  },

  async stop(): Promise<void> {
    let ref: WeakRef<Listener> | undefined;
    while ((ref = listeners.shift()) != null) {
      await ref.deref()?.stop();
    }
  },
};
TopLevel.Listen = Listen;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    Listen?: typeof Listen;
  }
}

import "./constants.generated.js";
