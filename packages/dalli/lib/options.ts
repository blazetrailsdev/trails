import { defineModule, extended, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Monitor, bindOwner } from "@blazetrails/ruby-compat/monitor";
import { Dalli } from "./dalli.js";

interface ThreadsafeHost {
  _lock: Monitor;
}

export async function request(this: ThreadsafeHost, ...args: unknown[]): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, request, ...args));
}

export async function isAlive(this: ThreadsafeHost): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, isAlive));
}

export async function close(this: ThreadsafeHost): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, close));
}

export async function pipelineResponseSetup(this: ThreadsafeHost): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, pipelineResponseSetup));
}

export async function pipelineNextResponses(
  this: ThreadsafeHost,
  ...args: unknown[]
): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, pipelineNextResponses, ...args));
}

export async function pipelineAbort(this: ThreadsafeHost, ...args: unknown[]): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, pipelineAbort, ...args));
}

export function lockBang(this: ThreadsafeHost): Promise<void> | void {
  return this._lock.monEnter();
}

export function unlockBang(this: ThreadsafeHost): void {
  this._lock.monExit();
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function bindLock(this: ThreadsafeHost): <T>(block: () => T) => T {
  return bindOwner.call(this._lock);
}

export function initThreadsafe(this: ThreadsafeHost): void {
  this._lock = new Monitor();
}

export const Threadsafe = defineModule(
  {
    request,
    isAlive,
    close,
    pipelineResponseSetup,
    pipelineNextResponses,
    pipelineAbort,
    lockBang,
    unlockBang,
    bindLock,
    initThreadsafe,
  },
  {},
  {},
);

Object.defineProperty(Threadsafe, extended, {
  value(obj: ThreadsafeHost & { initThreadsafe(): void }) {
    obj.initThreadsafe();
  },
});

Dalli.Threadsafe = Threadsafe;
