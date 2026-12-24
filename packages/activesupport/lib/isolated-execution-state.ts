import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "@blazetrails/ruby-compat/async-context-adapter";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { rbEnsure } from "@blazetrails/ruby-compat/ensure";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { Thread } from "@blazetrails/ruby-compat/thread";

type IsolatedKey = string | symbol | object;

type Store = Map<IsolatedKey, unknown>;

type IsolationLevel = "thread" | "fiber";

declare module "@blazetrails/ruby-compat/thread" {
  interface Thread {
    activeSupportExecutionState(): Store | null;
    setActiveSupportExecutionState(value: Store | null): Store | null;
  }
}

declare module "@blazetrails/ruby-compat/fiber" {
  interface Fiber {
    activeSupportExecutionState(): Store | null;
    setActiveSupportExecutionState(value: Store | null): Store | null;
  }
}

const _activeSupportExecutionState = new WeakMap<Thread | Fiber, Store | null>();

export function activeSupportExecutionState(this: Thread | Fiber): Store | null {
  return _activeSupportExecutionState.get(this) ?? null;
}

export function setActiveSupportExecutionState(
  this: Thread | Fiber,
  value: Store | null,
): Store | null {
  _activeSupportExecutionState.set(this, value);
  return value;
}

Thread.prototype.activeSupportExecutionState = activeSupportExecutionState;
Thread.prototype.setActiveSupportExecutionState = setActiveSupportExecutionState;
Fiber.prototype.activeSupportExecutionState = activeSupportExecutionState;
Fiber.prototype.setActiveSupportExecutionState = setActiveSupportExecutionState;
rbClearMethodCache();

let _isolationLevel: IsolationLevel | null = null;
let _scope: typeof Thread | typeof Fiber;

interface Fork {
  context: Thread | Fiber;
  key: IsolatedKey;
  state: Store;
  parent: Fork | null;
}

let _adapter: AsyncContextAdapter | null = null;
let _forks: AsyncContext<Fork> | null = null;

/** @internal */
function forks(): AsyncContext<Fork> {
  const adapter = getAsyncContext();
  if (!_forks || _adapter !== adapter) {
    _adapter = adapter;
    _forks = adapter.create<Fork>();
  }
  return _forks;
}

/** @internal */
function forkedState(key: IsolatedKey, context: Thread | Fiber): Store | null {
  for (let fork = forks().getStore() ?? null; fork; fork = fork.parent) {
    if (fork.context === context && fork.key === key) return fork.state;
  }
  return null;
}

export const IsolatedExecutionState = {
  get isolationLevel(): IsolationLevel | null {
    return _isolationLevel;
  },
  get scope(): typeof Thread | typeof Fiber {
    return _scope;
  },
  set isolationLevel(level: IsolationLevel) {
    if (level === _isolationLevel) return;

    if (!["thread", "fiber"].includes(level)) {
      throw new ArgumentError(
        `isolation_level must be \`:thread\` or \`:fiber\`, got: \`:${String(level)}\``,
      );
    }

    if (_isolationLevel != null) IsolatedExecutionState.clear();

    switch (level) {
      case "thread":
        _scope = Thread;
        break;
      case "fiber":
        _scope = Fiber;
        break;
    }

    _isolationLevel = level;
  },
  get<T = unknown>(key: IsolatedKey): T | undefined {
    const context = _scope.current();
    const state = forkedState(key, context) ?? context.activeSupportExecutionState();
    if (state) {
      return state.get(key) as T | undefined;
    }
  },
  set<T>(key: IsolatedKey, value: T): T {
    const context = _scope.current();
    const state =
      forkedState(key, context) ??
      context.activeSupportExecutionState() ??
      context.setActiveSupportExecutionState(new Map())!;
    state.set(key, value);
    return value;
  },
  isKey(key: IsolatedKey): boolean {
    const context = _scope.current();
    return (forkedState(key, context) ?? context.activeSupportExecutionState())?.has(key) ?? false;
  },
  delete<T = unknown>(key: IsolatedKey): T | undefined {
    const context = _scope.current();
    const state = forkedState(key, context) ?? context.activeSupportExecutionState();
    const value = state?.get(key) as T | undefined;
    state?.delete(key);
    return value;
  },
  clear(): void {
    _scope.current().activeSupportExecutionState()?.clear();
    const context = IsolatedExecutionState.context();
    for (let fork = forks().getStore() ?? null; fork; fork = fork.parent) {
      if (fork.context === context) fork.state.clear();
    }
  },
  context(): Thread | Fiber {
    return IsolatedExecutionState.scope.current();
  },
  /** @noRailsEquivalent PERMANENT */
  fork<T>(key: IsolatedKey, block: () => T): T {
    if (getAsyncContext().snapshot?.() !== undefined) return block();
    const forked: Store = new Map();
    if (IsolatedExecutionState.isKey(key)) {
      const value = IsolatedExecutionState.get(key);
      forked.set(key, value == null ? value : rbObjDup(value));
    }
    return forks().run(
      {
        context: IsolatedExecutionState.context(),
        key,
        state: forked,
        parent: forks().getStore() ?? null,
      },
      block,
    );
  },
  shareWith<T>(
    other: Thread | Fiber,
    options: { except?: IsolatedKey | IsolatedKey[] | null } | (() => T),
    block?: () => T,
  ): T {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    const { except = [] } = options;
    let copiedState: Store | null = null;
    const state = other.activeSupportExecutionState();
    if (state) {
      copiedState = rbObjDup(state);
      for (const key of rbFArray(except) as IsolatedKey[]) copiedState.delete(key);
    }

    const context = IsolatedExecutionState.context();
    const oldState = context.activeSupportExecutionState();
    context.setActiveSupportExecutionState(copiedState);
    return rbEnsure(block!, () => {
      context.setActiveSupportExecutionState(oldState);
    });
  },
};

IsolatedExecutionState.isolationLevel = "thread";

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => IsolatedExecutionState, null, "ActiveSupport::IsolatedExecutionState"]]);
