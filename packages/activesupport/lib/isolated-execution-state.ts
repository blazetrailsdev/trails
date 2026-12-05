import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "@blazetrails/ruby-compat/async-context-adapter";
import { rbFArray } from "@blazetrails/ruby-compat/array";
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

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function forks(): AsyncContext<Fork> {
  const adapter = getAsyncContext();
  if (!_forks || _adapter !== adapter) {
    _adapter = adapter;
    _forks = adapter.create<Fork>();
  }
  return _forks;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function forkedState(key: IsolatedKey): Store {
  const context = IsolatedExecutionState.context();
  for (let fork = forks().getStore() ?? null; fork; fork = fork.parent) {
    if (fork.context === context && fork.key === key) return fork.state;
  }
  return state();
}

/** @internal */
function state(): Store {
  const context = IsolatedExecutionState.context();
  return (
    context.activeSupportExecutionState() ?? context.setActiveSupportExecutionState(new Map())!
  );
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
  uniqueId(): object {
    return (
      IsolatedExecutionState.get<object>("__id__") ??
      IsolatedExecutionState.set("__id__", new Object())
    );
  },
  get<T = unknown>(key: IsolatedKey): T | undefined {
    return forkedState(key).get(key) as T | undefined;
  },
  set<T>(key: IsolatedKey, value: T): T {
    forkedState(key).set(key, value);
    return value;
  },
  isKey(key: IsolatedKey): boolean {
    return forkedState(key).has(key);
  },
  delete<T = unknown>(key: IsolatedKey): T | undefined {
    const s = forkedState(key);
    const value = s.get(key) as T | undefined;
    s.delete(key);
    return value;
  },
  clear(): void {
    state().clear();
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
  shareWith(
    other: Thread | Fiber,
    { except = [] }: { except?: IsolatedKey | IsolatedKey[] | null } = {},
  ): void {
    const state = rbObjDup(other.activeSupportExecutionState());
    (rbFArray(except) as IsolatedKey[]).forEach((key) => state?.delete(key));
    IsolatedExecutionState.context().setActiveSupportExecutionState(state);
  },
};

IsolatedExecutionState.isolationLevel = "thread";

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => IsolatedExecutionState, null, "ActiveSupport::IsolatedExecutionState"]]);
