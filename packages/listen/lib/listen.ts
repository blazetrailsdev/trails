// eslint-disable-next-line unused-imports/no-unused-imports -- names the FSM hook key in the emitted declaration of Listen (TS4023)
import type { included } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

import type { ListenerBlock } from "./listener.js";

import { Error } from "./error.js";
import { Config } from "./event/config.js";
import { Loop } from "./event/loop.js";
import { Processor } from "./event/processor.js";
import { Queue } from "./event/queue.js";
import { Listener, type ListenerOptions } from "./listener.js";
import {
  adapterWarn,
  adapterWarnBehavior,
  logger,
  setAdapterWarnBehavior,
  setLogger,
} from "./logger.js";
import { FSM } from "./fsm.js";
import { QueueOptimizer } from "./queue-optimizer.js";
import { Silencer } from "./silencer.js";
import { VERSION } from "./version.js";

logger().info(`Listen loglevel set to: ${logger().level}`);
logger().info(`Listen version: ${VERSION}`);

export { Listener, type ListenerBlock, type ListenerOptions } from "./listener.js";

const listeners: WeakRef<Listener>[] = [];

export const Listen = {
  Error,
  Event: { Config, Loop, Processor, Queue },
  FSM,
  Listener,
  QueueOptimizer,
  Silencer,
  VERSION,
  logger,
  setLogger,
  adapterWarnBehavior,
  setAdapterWarnBehavior,
  adapterWarn,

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
