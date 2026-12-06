export interface AsyncContext<T> {
  getStore(): T | undefined;
  run<R>(store: T, fn: () => R): R;
}

export interface AsyncContextAdapter {
  create<T>(): AsyncContext<T>;
  /** @noRailsEquivalent PERMANENT */
  snapshot?(): unknown;
  /** @noRailsEquivalent PERMANENT */
  turn?<R>(seat: unknown, fn: () => R | Promise<R>): Promise<R>;
  /** @noRailsEquivalent PERMANENT */
  fork?<R>(fn: () => R): R;
}

type NodeAsyncHooks = {
  AsyncLocalStorage?: new <T>() => AsyncContext<T>;
};

function wrapNodeAsyncHooks(asyncHooks: NodeAsyncHooks): AsyncContextAdapter {
  return {
    create<T>(): AsyncContext<T> {
      return new asyncHooks.AsyncLocalStorage!<T>();
    },
  };
}

type AsyncContextNamespace = {
  Variable: new <T>() => { get(): T | undefined; run<R>(value: T, fn: () => R): R };
};

function tc39AsyncContext(): AsyncContextNamespace | undefined {
  return (globalThis as { AsyncContext?: AsyncContextNamespace }).AsyncContext;
}

function createFallbackAdapter(): AsyncContextAdapter {
  type Cell = { current: unknown };
  const seated = new Set<Cell>();
  const newCell = (): Cell => {
    let value: unknown;
    const cell: Cell = {
      get current() {
        return value;
      },
      set current(store) {
        value = store;
        if (store === undefined) seated.delete(cell);
        else seated.add(cell);
      },
    };
    return cell;
  };
  const seatAll = (seat: Map<Cell, unknown> | undefined) => {
    for (const cell of [...seated]) if (!seat?.has(cell)) cell.current = undefined;
    if (seat) for (const [cell, store] of seat) cell.current = store;
  };
  const snapshot = () => new Map([...seated].map((cell) => [cell, cell.current]));
  let forking = false;
  let turns: Promise<unknown> = Promise.resolve();
  return {
    snapshot(): unknown {
      return tc39AsyncContext() ? undefined : snapshot();
    },
    turn<R>(seat: unknown, fn: () => R | Promise<R>): Promise<R> {
      if (tc39AsyncContext()) return (async () => fn())();
      const run = async () => {
        const before = snapshot();
        seatAll(seat as Map<Cell, unknown> | undefined);
        try {
          return await fn();
        } finally {
          seatAll(before);
        }
      };
      const result = turns.then(run, run);
      turns = result;
      return result;
    },
    fork<R>(fn: () => R): R {
      if (tc39AsyncContext()) return fn();
      const seat = snapshot();
      const outer = forking;
      forking = true;
      try {
        return fn();
      } finally {
        forking = outer;
        seatAll(seat);
      }
    },
    create<T>(): AsyncContext<T> {
      const tc39 = tc39AsyncContext();
      if (tc39) {
        const variable = new tc39.Variable<T>();
        return {
          getStore: () => variable.get(),
          run: (store, fn) => variable.run(store, fn),
        };
      }
      const cell = newCell() as { current: T | undefined };
      const restore = (store: T, prev: T | undefined) => {
        const interleaved = cell.current !== store;
        cell.current = interleaved ? undefined : prev;
        if (interleaved) {
          throw new Error(
            "Overlapping async context scopes are not supported without AsyncLocalStorage or AsyncContext.",
          );
        }
      };
      return {
        getStore(): T | undefined {
          return cell.current;
        },
        run<R>(store: T, fn: () => R): R {
          const prev = cell.current;
          cell.current = store;
          try {
            const result = fn();
            if (
              forking &&
              result &&
              typeof (result as unknown as Promise<unknown>).then === "function"
            ) {
              return result;
            }
            if (result && typeof (result as unknown as Promise<unknown>).then === "function") {
              return (result as unknown as Promise<unknown>).then(
                (val) => {
                  restore(store, prev);
                  return val;
                },
                (err) => {
                  restore(store, prev);
                  throw err;
                },
              ) as unknown as R;
            }
            cell.current = prev;
            return result;
          } catch (e) {
            cell.current = prev;
            throw e;
          }
        },
      };
    },
  };
}

const registry = new Map<string, AsyncContextAdapter>([["fallback", createFallbackAdapter()]]);
let currentAdapterName: string | null = null;
let resolved: AsyncContextAdapter | null = null;

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function registerAsyncContextAdapter(name: string, adapter: AsyncContextAdapter): void {
  registry.set(name, adapter);
  if (name === currentAdapterName) resolved = null;
}

let nodeAttempted = false;

/** @noRailsEquivalent PERMANENT */
interface NodeProcess {
  versions?: { node?: string };
  getBuiltinModule?(id: string): unknown;
}

function nodeProcess(): NodeProcess | undefined {
  return (globalThis as { process?: NodeProcess }).process;
}

/** @noRailsEquivalent PERMANENT */
declare const require: ((id: string) => unknown) | undefined;

function syncBuiltinLoader(): ((id: string) => unknown) | null {
  const proc = nodeProcess();
  const getBuiltinModule = proc?.getBuiltinModule;
  if (typeof getBuiltinModule === "function") return (id) => getBuiltinModule.call(proc, id);
  if (typeof require === "undefined") return null;
  const nodeModule = require("node:module") as {
    createRequire(p: string): (id: string) => unknown;
  };
  return nodeModule.createRequire("file:///ruby-compat");
}

function tryAutoRegisterNode(): boolean {
  if (registry.has("node")) return true;
  if (nodeAttempted) return false;
  nodeAttempted = true;
  try {
    const proc = nodeProcess();
    if (proc === undefined || !proc.versions?.node) {
      return false;
    }
    const req = syncBuiltinLoader();
    if (!req) return false;
    const asyncHooks = req("node:async_hooks") as NodeAsyncHooks;
    if (asyncHooks.AsyncLocalStorage) {
      registry.set("node", wrapNodeAsyncHooks(asyncHooks));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function resolve(): AsyncContextAdapter {
  if (resolved) return resolved;

  const name = currentAdapterName;
  if (name) {
    const reg = registry.get(name);
    if (!reg) throw new Error(`Async context adapter "${name}" is not registered.`);
    resolved = reg;
    return reg;
  }

  if (tryAutoRegisterNode()) {
    resolved = registry.get("node")!;
    return resolved;
  }

  resolved = registry.get("fallback")!;
  return resolved;
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function getAsyncContext(): AsyncContextAdapter {
  return resolve();
}

/** @noRailsEquivalent PERMANENT */
export const asyncContextAdapterConfig = {
  /** @noRailsEquivalent PERMANENT */
  get adapter(): string | null {
    return currentAdapterName;
  },
  /** @noRailsEquivalent PERMANENT */
  set adapter(name: string | null) {
    currentAdapterName = name;
    resolved = null;
  },
};
