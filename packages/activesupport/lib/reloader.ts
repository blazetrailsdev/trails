import { ActiveSupport } from "./namespaces.js";
import { classAttribute } from "./class-attribute.js";
import type { FilterListEntry } from "./callbacks.js";
import { ExecutionWrapper } from "./execution-wrapper.js";
import type { CompletableExecution } from "./execution-wrapper.js";
import { Dependencies } from "./dependencies.js";
import { Executor } from "./executor.js";

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    value != null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as PromiseLike<unknown>).then === "function"
  );
}

export class Reloader extends ExecutionWrapper {
  declare static executor: typeof ExecutionWrapper;

  declare static check: () => boolean;

  /** @internal */
  static _shouldReload?: boolean;

  static {
    this.defineCallbacks("prepare");
    this.defineCallbacks("class_unload");
  }

  #locked: boolean;

  constructor() {
    super();
    this.#locked = false;
  }

  static toPrepare(...args: FilterListEntry[]): unknown[] {
    return this.setCallback("prepare", ...args);
  }

  static beforeClassUnload(...args: FilterListEntry[]): unknown[] {
    return this.setCallback("class_unload", ...args);
  }

  static afterClassUnload(...args: FilterListEntry[]): unknown[] {
    return this.setCallback("class_unload", "after", ...args);
  }

  static {
    this.toRun("after", function (this: Reloader) {
      return (this.constructor as typeof Reloader).prepareBang();
    });
  }

  static reloadBang(): void | Promise<void> {
    const wrapped = this.executor.wrap(() => {
      const instance = new this();
      let ran: unknown;
      try {
        ran = instance.runBang();
      } catch (error) {
        const completed = instance.completeBang();
        if (isThenable(completed))
          return Promise.resolve(completed).then(() => Promise.reject(error));
        throw error;
      }
      if (isThenable(ran)) return Promise.resolve(ran).finally(() => instance.completeBang());
      return instance.completeBang();
    });
    if (isThenable(wrapped)) return Promise.resolve(wrapped).then(() => this.prepareBang());
    return this.prepareBang();
  }

  static runBang({ reset = false }: { reset?: boolean } = {}):
    CompletableExecution | Promise<CompletableExecution> {
    if (this.checkBang()) {
      return super.runBang({ reset });
    } else {
      return this.Null;
    }
  }

  static wrap<T>(block: () => T, kwargs: { source?: string } = {}): T | Promise<Awaited<T>> {
    if (this.active()) return block();

    return this.executor.wrap(() => {
      const instance = this.runBang();
      if (isThenable(instance)) {
        return (async () => {
          const ran = await instance;
          try {
            return await block();
          } finally {
            await ran.completeBang();
          }
        })() as T;
      }
      let result: T;
      try {
        result = block();
      } catch (error) {
        const completed = instance.completeBang();
        if (isThenable(completed)) {
          return Promise.resolve(completed).then(() => Promise.reject(error)) as T;
        }
        throw error;
      }
      if (isThenable(result)) {
        return Promise.resolve(result).finally(() => instance.completeBang()) as T;
      }
      const completed = instance.completeBang();
      return isThenable(completed) ? (Promise.resolve(completed).then(() => result) as T) : result;
    }, kwargs);
  }

  static checkBang(): boolean {
    if (!Object.hasOwn(this, "_shouldReload")) {
      this._shouldReload = false;
    }
    return (this._shouldReload ||= this.check());
  }

  static reloadedBang(): void {
    this._shouldReload = false;
  }

  static prepareBang(): void | Promise<void> {
    return new this().runCallbacks("prepare") as void | Promise<void>;
  }

  async requireUnloadLockBang(): Promise<void> {
    if (!this.#locked) {
      await Dependencies.interlock.startUnloading();
      this.#locked = true;
    }
  }

  releaseUnloadLockBang(): void | Promise<void> {
    if (this.#locked) {
      this.#locked = false;
      return Dependencies.interlock.doneUnloading();
    }
  }

  runBang(): unknown {
    const ran = super.runBang();
    if (isThenable(ran)) return Promise.resolve(ran).then(() => this.releaseUnloadLockBang());
    return this.releaseUnloadLockBang();
  }

  async classUnloadBang(block?: () => unknown): Promise<unknown> {
    await this.requireUnloadLockBang();
    return this.runCallbacks("class_unload", block);
  }

  completeBang(): unknown {
    let completed: unknown;
    let released: void | Promise<void> = undefined;
    try {
      completed = super.completeBang();
      if (isThenable(completed)) {
        return Promise.resolve(completed)
          .then(() => (this.constructor as typeof Reloader).reloadedBang())
          .finally(() => this.releaseUnloadLockBang());
      }
      (this.constructor as typeof Reloader).reloadedBang();
    } finally {
      if (!isThenable(completed)) released = this.releaseUnloadLockBang();
    }
    return released;
  }
}

classAttribute.call(Reloader, "executor", { default: Executor });
classAttribute.call(Reloader, "check", { default: () => false });

ActiveSupport.Reloader = Reloader;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Reloader, null, "ActiveSupport::Reloader"]]);
