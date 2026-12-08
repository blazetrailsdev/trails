import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { hashClear } from "@blazetrails/ruby-compat/hash";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { IsolatedExecutionState } from "./isolated-execution-state.js";
import type { TestHelper } from "./execution-context/test-helper.js";

const ACTIVE_SUPPORT_EXECUTION_CONTEXT = "active_support_execution_context";

const _afterChangeCallbacks: Array<() => void> = [];

export const ExecutionContext = {
  TestHelper: undefined as unknown as typeof TestHelper,

  afterChange(block: () => void): void {
    _afterChangeCallbacks.push(block);
  },

  set<T = void>(options: Record<string, unknown>, block?: () => T): T | void {
    const keys = Object.keys(options);

    const store = ExecutionContext.store();

    const previousContext = Object.fromEntries(
      keys.map((key) => [key, Object.hasOwn(store, key) ? store[key] : null]),
    );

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
    const store = ExecutionContext.store();
    return Object.hasOwn(store, key) ? store[key] : undefined;
  },

  setKey(key: string, value: unknown): void {
    ExecutionContext.store()[key] = value;
    for (const callback of _afterChangeCallbacks) callback();
  },

  toH(): Record<string, unknown> {
    return rbObjDup(ExecutionContext.store());
  },

  clear(): void {
    hashClear(ExecutionContext.store());
  },

  /** @internal */
  store(): Record<string, unknown> {
    return (
      IsolatedExecutionState.get<Record<string, unknown>>(ACTIVE_SUPPORT_EXECUTION_CONTEXT) ??
      IsolatedExecutionState.set<Record<string, unknown>>(
        ACTIVE_SUPPORT_EXECUTION_CONTEXT,
        Object.create(null),
      )
    );
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ExecutionContext, null, "ActiveSupport::ExecutionContext"]]);
