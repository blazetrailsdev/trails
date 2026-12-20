import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { ObjectSpace } from "@blazetrails/ruby-compat/object-space";
import { rbObjRespondTo, rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { ConnectionPool } from "./connection-pool.js";

export let ForkTracker: { _fork(this: object): Promise<number> } | undefined;

if (rbObjRespondTo(Process, "fork")) {
  ConnectionPool.INSTANCES = new ObjectSpace.WeakMap();

  ConnectionPool.afterFork = async function () {
    await ConnectionPool.INSTANCES!.eachValue(async (pool) => {
      await pool.checkin({ force: true });
      await pool.reload((connection) => {
        if (rbObjRespondTo(connection, "close"))
          return (connection as { close(): unknown }).close();
        return null;
      });
    });
    return null;
  };

  ForkTracker = {
    async _fork(this: object): Promise<number> {
      const pid = (await rbCallSuper(this, ForkTracker!._fork)) as number;
      if (pid === 0) {
        await ConnectionPool.afterFork();
      }
      return pid;
    },
  };
  ConnectionPool.ForkTracker = ForkTracker;
  prepend(rbObjSingletonClass(Process), ForkTracker);
} else {
  ConnectionPool.INSTANCES = null;

  ConnectionPool.afterFork = function () {
    return null;
  };
}

declare module "./connection-pool.js" {
  namespace ConnectionPool {
    let afterFork: () => null | Promise<null>;
    let ForkTracker: typeof import("./fork.js").ForkTracker | undefined;
    /** @internal */
    let INSTANCES: InstanceType<typeof ObjectSpace.WeakMap<ConnectionPool, ConnectionPool>> | null;
  }
}
