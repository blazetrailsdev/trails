import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { hashClear } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { IsolatedExecutionState } from "./isolated-execution-state.js";
import type { TestHelper } from "./execution-context/test-helper.js";

const ACTIVE_SUPPORT_EXECUTION_CONTEXT = "active_support_execution_context";

/** @internal */
function store(): Record<string, unknown> {
  return (
    IsolatedExecutionState.get<Record<string, unknown>>(ACTIVE_SUPPORT_EXECUTION_CONTEXT) ??
    IsolatedExecutionState.set(ACTIVE_SUPPORT_EXECUTION_CONTEXT, {})
  );
}

const _afterChangeCallbacks: Array<() => void> = [];

export const ExecutionContext = {
  TestHelper: undefined as unknown as typeof TestHelper,

  afterChange(block: () => void): void {
    _afterChangeCallbacks.push(block);
  },

  set<T = void>(options: Record<string, unknown>, block?: () => T): T | void {
    const keys = Object.keys(options);

    const contextStore = store();

    const previousContext = Object.fromEntries(
      keys.map((key) => [key, Object.hasOwn(contextStore, key) ? contextStore[key] : null]),
    );

    Object.assign(contextStore, options);
    for (const callback of _afterChangeCallbacks) callback();

    if (block) {
      return rbEnsure(block, () => {
        Object.assign(contextStore, previousContext);
        for (const callback of _afterChangeCallbacks) callback();
      });
    }
  },

  get(key: string): unknown {
    const contextStore = store();
    return Object.hasOwn(contextStore, key) ? contextStore[key] : undefined;
  },

  setKey(key: string, value: unknown): void {
    store()[key] = value;
    for (const callback of _afterChangeCallbacks) callback();
  },

  toH(): Record<string, unknown> {
    return rbObjDup(store());
  },

  clear(): void {
    hashClear(store());
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ExecutionContext, null, "ActiveSupport::ExecutionContext"]]);
