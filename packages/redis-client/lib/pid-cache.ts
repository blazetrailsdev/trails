import { Process } from "@blazetrails/ruby-compat/process";
import { RedisClient } from "./redis-client.js";

export const PIDCache = {
  /** @internal */
  _pid: Process.pid,

  get pid(): number {
    return this._pid;
  },
};

RedisClient.PIDCache = PIDCache;
