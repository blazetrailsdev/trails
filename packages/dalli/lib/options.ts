import { defineModule, extended, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import { Dalli } from "./dalli.js";

interface ThreadsafeHost {
  _lock: Monitor;
}

async function request(this: ThreadsafeHost, ...args: unknown[]): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, request, ...args));
}

async function isAlive(this: ThreadsafeHost): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, isAlive));
}

async function close(this: ThreadsafeHost): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, close));
}

function initThreadsafe(this: ThreadsafeHost): void {
  this._lock = new Monitor();
}

export const Threadsafe = defineModule({ request, isAlive, close, initThreadsafe }, {}, {});

Object.defineProperty(Threadsafe, extended, {
  value(obj: ThreadsafeHost & { initThreadsafe(): void }) {
    obj.initThreadsafe();
  },
});

Dalli.Threadsafe = Threadsafe;
