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

async function pipelineResponseSetup(this: ThreadsafeHost): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, pipelineResponseSetup));
}

async function pipelineNextResponses(this: ThreadsafeHost): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, pipelineNextResponses));
}

async function pipelineAbort(this: ThreadsafeHost, ...args: unknown[]): Promise<unknown> {
  return await this._lock.synchronize(() => rbCallSuper(this, pipelineAbort, ...args));
}

function lockBang(this: ThreadsafeHost): Promise<void> | void {
  return this._lock.monEnter();
}

function unlockBang(this: ThreadsafeHost): void {
  this._lock.monExit();
}

function initThreadsafe(this: ThreadsafeHost): void {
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
