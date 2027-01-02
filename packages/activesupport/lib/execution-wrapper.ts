/** @internal */

import { currentErrorReporter } from "./error-reporter.js";
import type { ErrorReporter } from "./error-reporter.js";
import { Callbacks } from "./callbacks.js";
import type { FilterListEntry } from "./callbacks.js";
import { include, type Extended, type Included } from "@blazetrails/ruby-compat/include";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { IsolatedExecutionState } from "./isolated-execution-state.js";

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    value != null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as PromiseLike<unknown>).then === "function"
  );
}

export interface ExecutionHook {
  run(): unknown;
  complete(state: unknown): unknown;
}

export interface CompletableExecution {
  completeBang(): unknown;
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include ActiveSupport::Callbacks` (`execution_wrapper.rb:8`); the class/interface merge is how a mixin surfaces on the type side. */
export interface ExecutionWrapper extends Included<typeof Callbacks> {}

export class ExecutionWrapper {
  static RunHook: typeof RunHook;

  static CompleteHook: typeof CompleteHook;

  static Null: CompletableExecution = {
    completeBang(): unknown {
      return undefined;
    },
  };

  declare static defineCallbacks: Extended<typeof Callbacks.ClassMethods>["defineCallbacks"];
  declare static setCallback: Extended<typeof Callbacks.ClassMethods>["setCallback"];
  declare static resetCallbacks: Extended<typeof Callbacks.ClassMethods>["resetCallbacks"];

  static {
    include(this, Callbacks);

    this.defineCallbacks("run");
    this.defineCallbacks("complete");
  }

  /** @internal */
  static _activeKey?: symbol;

  #_hookState?: Map<ExecutionHook, unknown>;

  #_fiber?: Fiber;

  #_previous?: ExecutionWrapper;

  static toRun(...args: FilterListEntry[]): unknown[] {
    return this.setCallback("run", ...args);
  }

  static toComplete(...args: FilterListEntry[]): unknown[] {
    return this.setCallback("complete", ...args);
  }

  static registerHook(hook: ExecutionHook, { outer = false }: { outer?: boolean } = {}): void {
    if (outer) {
      this.toRun(new RunHook(hook), { prepend: true });
      this.toComplete("after", new CompleteHook(hook));
    } else {
      this.toRun(new RunHook(hook));
      this.toComplete(new CompleteHook(hook));
    }
  }

  /** @missingRailsCall delete — PERMANENT */
  static runBang({ reset = false }: { reset?: boolean } = {}):
    CompletableExecution | Promise<CompletableExecution> {
    if (reset) {
      let lostInstance = IsolatedExecutionState.get<ExecutionWrapper>(this.activeKey());
      while (lostInstance != null && lostInstance.#_fiber !== Fiber.current()) {
        lostInstance = lostInstance.#_previous;
      }
      const lostCompleted = lostInstance?.completeBang();
      if (isThenable(lostCompleted)) {
        return Promise.resolve(lostCompleted).then(() => this.runBang({ reset }));
      }
    } else {
      if (this.active()) return this.Null;
    }

    const instance = new this();
    let success = null;
    let deferred = false;
    try {
      const ran = instance.runBang();
      if (isThenable(ran)) {
        deferred = true;
        return Promise.resolve(ran).then(
          () => instance,
          async (error: unknown) => {
            await instance.completeBang();
            throw error;
          },
        );
      }
      success = true;
    } finally {
      if (success == null && !deferred) instance.completeBang();
    }
    return instance;
  }

  /** @inventedArm resume — PERMANENT */
  static wrap<T>(
    block: () => T,
    { source = "application.active_support" } = {},
  ): T | Promise<Awaited<T>> {
    if (this.active()) return block();

    return new Fiber(() => {
      const instance = this.runBang();
      if (isThenable(instance)) {
        return (async () => {
          const ran = await instance;
          try {
            return await block();
          } catch (error) {
            await this.errorReporter().report(error as Error, { handled: false, source });
            throw error;
          } finally {
            await ran.completeBang();
          }
        })() as Promise<Awaited<T>>;
      }
      let deferred = false;
      try {
        const result = block();
        if (isThenable(result)) {
          deferred = true;
          return Promise.resolve(result).then(
            async (value) => {
              await instance.completeBang();
              return value;
            },
            async (error: unknown) => {
              try {
                await this.errorReporter().report(error as Error, { handled: false, source });
              } finally {
                await instance.completeBang();
              }
              throw error;
            },
          );
        }
        return result;
      } catch (error) {
        const reported = this.errorReporter().report(error as Error, { handled: false, source });
        if (reported instanceof Promise) {
          deferred = true;
          return reported
            .finally(() => instance.completeBang())
            .then(() => {
              throw error;
            });
        }
        throw error;
      } finally {
        if (!deferred) instance.completeBang();
      }
    }).resume() as T | Promise<Awaited<T>>;
  }

  static perform<T>(block: () => T): T | Promise<Awaited<T>> {
    const instance = new this();
    const ran = instance.run();
    if (isThenable(ran)) {
      return (async () => {
        await ran;
        try {
          return await block();
        } finally {
          await instance.complete();
        }
      })() as Promise<Awaited<T>>;
    }
    let deferred = false;
    try {
      const result = block();
      if (isThenable(result)) {
        deferred = true;
        return Promise.resolve(result).finally(() => instance.complete());
      }
      return result;
    } finally {
      if (!deferred) instance.complete();
    }
  }

  static errorReporter(): ErrorReporter {
    return currentErrorReporter;
  }

  static activeKey(): symbol {
    if (!Object.hasOwn(this, "_activeKey")) {
      this._activeKey = Symbol("active_execution_wrapper");
    }
    return this._activeKey as symbol;
  }

  /** @inventedArm loop — PERMANENT */
  static active(): boolean {
    if (!IsolatedExecutionState.isKey(this.activeKey())) return false;

    const fiber = Fiber.current();
    let instance = IsolatedExecutionState.get<ExecutionWrapper>(this.activeKey());
    while (instance != null) {
      if (instance.#_fiber === fiber) return true;
      instance = instance.#_previous;
    }
    return false;
  }

  runBang(): unknown {
    const klass = this.constructor as typeof ExecutionWrapper;
    this.#_previous = IsolatedExecutionState.get<ExecutionWrapper>(klass.activeKey());
    this.#_fiber = Fiber.current();
    IsolatedExecutionState.set(klass.activeKey(), this);
    return this.run();
  }

  /** @internal */
  private _deactivate(activeKey: symbol): void {
    let instance = IsolatedExecutionState.get<ExecutionWrapper>(activeKey);
    if (instance === this) {
      if (this.#_previous == null) IsolatedExecutionState.delete(activeKey);
      else IsolatedExecutionState.set(activeKey, this.#_previous);
      return;
    }
    while (instance != null) {
      if (instance.#_previous === this) {
        instance.#_previous = this.#_previous;
        return;
      }
      instance = instance.#_previous;
    }
  }

  run(): unknown {
    return this.runCallbacks("run");
  }

  completeBang(): unknown {
    const activeKey = (this.constructor as typeof ExecutionWrapper).activeKey();
    let completed: unknown;
    try {
      completed = this.complete();
      if (isThenable(completed)) {
        return Promise.resolve(completed).finally(() => this._deactivate(activeKey));
      }
      return completed;
    } finally {
      if (!isThenable(completed)) this._deactivate(activeKey);
    }
  }

  complete(): unknown {
    return this.runCallbacks("complete");
  }

  /** @internal */
  hookState(): Map<ExecutionHook, unknown> {
    return (this.#_hookState ??= new Map());
  }
}

export class RunHook {
  [key: string]: unknown;

  constructor(readonly hook: ExecutionHook) {}

  before(target: ExecutionWrapper): unknown {
    const hookState = target.hookState();
    const state = this.hook.run();
    if (isThenable(state)) {
      return Promise.resolve(state).then((resolved) => {
        hookState.set(this.hook, resolved);
      });
    }
    hookState.set(this.hook, state);
    return undefined;
  }
}

export class CompleteHook {
  [key: string]: unknown;

  constructor(readonly hook: ExecutionHook) {}

  before(target: ExecutionWrapper): unknown {
    const hookState = target.hookState();
    if (hookState.has(this.hook)) {
      return this.hook.complete(hookState.get(this.hook));
    }
    return undefined;
  }

  after(target: ExecutionWrapper): unknown {
    return this.before(target);
  }
}

ExecutionWrapper.RunHook = RunHook;
ExecutionWrapper.CompleteHook = CompleteHook;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ExecutionWrapper, null, "ActiveSupport::ExecutionWrapper"],
  [() => CompleteHook, null, "ActiveSupport::ExecutionWrapper::CompleteHook"],
  [() => RunHook, null, "ActiveSupport::ExecutionWrapper::RunHook"],
]);
