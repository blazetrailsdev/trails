import { ShareLock, type ShareLockThreadInfo } from "../concurrency/share-lock.js";
import { deprecator } from "../deprecator.js";
import type { Thread } from "@blazetrails/ruby-compat/thread";

export class Interlock {
  private lock: ShareLock;

  constructor() {
    this.lock = new ShareLock();
  }

  loading<T>(block?: () => T): T | undefined {
    deprecator().warn(
      "ActiveSupport::Dependencies::Interlock#loading is deprecated and " +
        "will be removed in Rails 9.0. The loading interlock is no longer " +
        "used since Rails switched to Zeitwerk for autoloading.",
    );
    if (block) return block();
  }

  unloading<T>(block: () => T | Promise<T>): Promise<T | undefined> {
    return this.lock.exclusive(
      { purpose: "unload", compatible: ["unload"], afterCompatible: ["unload"] },
      block,
    );
  }

  startUnloading(): boolean | Promise<boolean> {
    return this.lock.startExclusive({ purpose: "unload", compatible: ["unload"] });
  }

  doneUnloading(): void | Promise<void> {
    return this.lock.stopExclusive({ compatible: ["unload"] });
  }

  startRunning(): void | Promise<void> {
    return this.lock.startSharing();
  }

  doneRunning(): void | Promise<void> {
    return this.lock.stopSharing();
  }

  running<T>(block: () => T | Promise<T>): Promise<T> {
    return this.lock.sharing(block);
  }

  permitConcurrentLoads<T>(block?: () => T): T | undefined {
    if (block) return block();
  }

  rawState<T>(block: (data: Map<Thread, ShareLockThreadInfo>) => T): T | Promise<T> {
    return this.lock.rawState(block);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Interlock, null, "ActiveSupport::Dependencies::Interlock"]]);
