import { aryDelete } from "@blazetrails/ruby-compat/array";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbSingletonClass } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";

export const ForkTracker = {
  CoreExt: {
    async _fork(this: object): Promise<number> {
      const pid = (await rbCallSuper(this, ForkTracker.CoreExt._fork)) as number;
      if (pid === 0) {
        await ForkTracker.afterForkCallback();
      }
      return pid;
    },
  },

  _pid: Process.pid,
  _callbacks: [] as Array<() => unknown>,

  async afterForkCallback(): Promise<void> {
    const newPid = Process.pid;
    if (ForkTracker._pid !== newPid) {
      for (const callback of ForkTracker._callbacks) await callback();
      ForkTracker._pid = newPid;
    }
  },

  hookBang(): void {
    prepend(rbSingletonClass(Process), ForkTracker.CoreExt);
  },

  afterFork<T extends () => unknown>(block: T): T {
    ForkTracker._callbacks.push(block);
    return block;
  },

  unregister(callback: () => unknown): unknown {
    return aryDelete(ForkTracker._callbacks, callback) ?? null;
  },
};

ForkTracker.hookBang();
