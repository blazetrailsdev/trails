import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { IsolatedExecutionState } from "./isolated-execution-state.js";
import type { TestHelper } from "./execution-context/test-helper.js";
import type { CurrentAttributes } from "./current-attributes.js";

const ACTIVE_SUPPORT_EXECUTION_CONTEXT = "active_support_execution_context";

type Store = { [key: string]: unknown };

type CurrentAttributesInstances = { [key: string]: CurrentAttributes };

/** @internal */
export class Record {
  store: Store;
  currentAttributesInstances: CurrentAttributesInstances;
  private stack: object[];

  constructor() {
    this.store = Object.create(null);
    this.currentAttributesInstances = Object.create(null);
    this.stack = [];
  }

  push(): this {
    this.stack.push(this.store, this.currentAttributesInstances);
    this.store = Object.create(null);
    this.currentAttributesInstances = Object.create(null);
    return this;
  }

  pop(): this {
    /** @inventedArm if — CONVERGEABLE remove-execution-context-empty-pop-trace */
    if (this.stack.length === 0) {
      const V8Error = Error as { stackTraceLimit?: number };
      const stackTraceLimit = V8Error.stackTraceLimit;
      V8Error.stackTraceLimit = Infinity;
      try {
        console.trace("ExecutionContext::Record#pop on an empty stack");
      } finally {
        V8Error.stackTraceLimit = stackTraceLimit;
      }
    }
    this.currentAttributesInstances = this.stack.pop() as CurrentAttributesInstances;
    this.store = this.stack.pop() as Store;
    return this;
  }

  flush(): this {
    this.stack = Array.from({ length: this.stack.length }, () => Object.create(null));
    this.store = Object.create(null);
    this.currentAttributesInstances = Object.create(null);
    return this;
  }
}

let _nestable = false;

const _afterChangeCallbacks: Array<() => void> = [];

export const ExecutionContext = {
  TestHelper: undefined as unknown as typeof TestHelper,
  Record,

  get nestable(): boolean {
    return _nestable;
  },
  set nestable(value: boolean) {
    _nestable = value;
  },

  afterChange(block: () => void): void {
    _afterChangeCallbacks.push(block);
  },

  set<T = void>(options: Store, block?: () => T): T | void {
    const keys = Object.keys(options);

    const store = ExecutionContext.record().store;

    const previousContext = block
      ? Object.fromEntries(keys.map((key) => [key, Object.hasOwn(store, key) ? store[key] : null]))
      : null;

    Object.assign(store, options);
    for (const callback of _afterChangeCallbacks) callback();

    if (block) {
      return rbEnsure(block, () => {
        Object.assign(store, previousContext);
        for (const callback of _afterChangeCallbacks) callback();
      });
    }
  },

  get(key: string): unknown {
    const store = ExecutionContext.record().store;
    return Object.hasOwn(store, key) ? store[key] : undefined;
  },

  setKey(key: string, value: unknown): void {
    ExecutionContext.record().store[key] = value;
    for (const callback of _afterChangeCallbacks) callback();
  },

  toH(): Store {
    return rbObjDup(ExecutionContext.record().store);
  },

  push(): object {
    if (ExecutionContext.nestable) {
      ExecutionContext.record().push();
    } else {
      ExecutionContext.clear();
    }
    return ExecutionContext;
  },

  pop(): object {
    if (ExecutionContext.nestable) {
      ExecutionContext.record().pop();
    } else {
      ExecutionContext.clear();
    }
    return ExecutionContext;
  },

  clear(): void {
    IsolatedExecutionState.set(ACTIVE_SUPPORT_EXECUTION_CONTEXT, null);
  },

  flush(): void {
    ExecutionContext.record().flush();
  },

  currentAttributesInstances(): CurrentAttributesInstances {
    return ExecutionContext.record().currentAttributesInstances;
  },

  /** @internal */
  record(): Record {
    return (
      IsolatedExecutionState.get<Record>(ACTIVE_SUPPORT_EXECUTION_CONTEXT) ??
      IsolatedExecutionState.set(ACTIVE_SUPPORT_EXECUTION_CONTEXT, new Record())
    );
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => ExecutionContext, null, "ActiveSupport::ExecutionContext"],
  [() => Record, null, "ActiveSupport::ExecutionContext::Record"],
]);
