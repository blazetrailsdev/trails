import { rbEnsure } from "./ensure.js";
import { constSet } from "./include.js";
import { TopLevel } from "./object.js";
import { Fiber } from "./fiber.js";
import { Thread } from "./thread.js";
import { ThreadError } from "./thread-error.js";
import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "./async-context-adapter.js";

type Owner = symbol | Fiber;

interface MonEntry {
  owner: Owner;
  count: number;
  thread: Thread;
}

interface MonWaiter {
  parent: Owner | null;
  grant: () => void;
}

interface MonData {
  entries: MonEntry[];
  waiters: MonWaiter[];
  storage: AsyncContext<symbol> | null;
  adapter: AsyncContextAdapter | null;
}

const MON_DATA = new WeakMap<object, MonData>();

interface Flow {
  fiber: Fiber;
  owner: symbol;
  settled: boolean;
}

let _flows: AsyncContext<Flow> | null = null;
let _flowsAdapter: AsyncContextAdapter | null = null;

function _flowSlot(): AsyncContext<Flow> {
  const adapter = getAsyncContext();
  if (!_flows || _flowsAdapter !== adapter) {
    _flowsAdapter = adapter;
    _flows = adapter.create<Flow>();
  }
  return _flows;
}

function monData(self: object): MonData {
  let data = MON_DATA.get(self);
  if (!data) {
    data = { entries: [], waiters: [], storage: null, adapter: null };
    MON_DATA.set(self, data);
  }
  const adapter = getAsyncContext();
  if (!data.storage || data.adapter !== adapter) {
    data.storage = adapter.create<symbol>();
    data.adapter = adapter;
  }
  return data;
}

function currentOwner(data: MonData): Owner {
  const store = data.storage!.getStore();
  const thread = Thread.current();
  const isHeldBy = (owner: Owner | undefined) =>
    data.entries.some((entry) => entry.owner === owner && entry.thread === thread);
  if (isHeldBy(store)) return store!;
  const fiber = Fiber.current();
  const flow = _flowSlot().getStore();
  if (flow?.fiber !== fiber || (!isHeldBy(flow.owner) && isHeldBy(fiber))) return fiber;
  return flow.owner;
}

function topOwner(data: MonData): Owner | null {
  return data.entries.at(-1)?.owner ?? null;
}

function wakeWaiter(data: MonData): void {
  const top = topOwner(data);
  const index = data.waiters.findIndex((waiter) => waiter.parent === top);
  if (index < 0) return;
  const [waiter] = data.waiters.splice(index, 1);
  waiter.grant();
}

function acquire(
  data: MonData,
  parent: Owner | null,
  ...entries: MonEntry[]
): Promise<void> | void {
  if (topOwner(data) === parent && !data.waiters.some((waiter) => waiter.parent === parent)) {
    data.entries.push(...entries);
    return;
  }
  const granted = new Promise<void>((resolve) => {
    data.waiters.push({
      parent,
      grant: () => {
        data.entries.push(...entries);
        resolve();
      },
    });
  });
  const adapter = getAsyncContext();
  return Promise.resolve(adapter.blocking ? adapter.blocking(granted) : granted);
}

function _monLeave(data: MonData, owner: Owner): void {
  const entry = data.entries.find((entry) => entry.owner === owner);
  if (!entry) throw new ThreadError("current fiber not owner");
  entry.count -= 1;
  if (entry.count === 0) release(data, owner);
}

function release(data: MonData, owner: Owner): MonEntry {
  let index = data.entries.length - 1;
  while (index >= 0 && data.entries[index].owner !== owner) index -= 1;
  if (index < 0) throw new ThreadError("current thread not owner");
  const [entry] = data.entries.splice(index, 1);
  const parent = data.entries[index - 1]?.owner ?? null;
  for (const waiter of data.waiters) if (waiter.parent === owner) waiter.parent = parent;
  wakeWaiter(data);
  return entry;
}

/**
 * `vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:191` `mon_owned?`, true when the
 * current execution context holds the monitor.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin#mon_owned?`
 * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:191`).
 */
export function isMonOwned(this: object): boolean {
  const data = monData(this);
  const owner = currentOwner(data);
  return data.entries.some((entry) => entry.owner === owner);
}

/**
 * `monitor_enter` (`vendor/ruby/v3.3.11/ext/monitor/monitor.c:76`). Answers a
 * promise only when it has to wait for the monitor. The entry is owned by
 * `rb_fiber_current()`, as MRI records it; flows sharing a `Fiber` re-enter.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby stdlib `Monitor#enter`
 * (`vendor/ruby/v3.3.11/ext/monitor/monitor.c:76`).
 */
export function enter(this: object): Promise<void> | void {
  const data = monData(this);
  const owner = currentOwner(data);
  const entry = data.entries.find((entry) => entry.owner === owner);
  if (entry) {
    entry.count += 1;
    return;
  }
  return acquire(data, null, { owner, count: 1, thread: Thread.current() });
}

/**
 * `monitor_try_enter` (`vendor/ruby/v3.3.11/ext/monitor/monitor.c:60`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function tryEnter(this: object): boolean {
  const data = monData(this);
  const owner = currentOwner(data);
  const entry = data.entries.find((entry) => entry.owner === owner);
  if (entry) {
    entry.count += 1;
    return true;
  }
  if (data.entries.length > 0 || data.waiters.length > 0) return false;
  data.entries.push({ owner, count: 1, thread: Thread.current() });
  return true;
}

/**
 * `monitor_exit` (`vendor/ruby/v3.3.11/ext/monitor/monitor.c:98`), after
 * `monitor_check_owner` (`:88`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby stdlib `Monitor#exit`
 * (`vendor/ruby/v3.3.11/ext/monitor/monitor.c:98`).
 */
export function exit(this: object): void {
  const data = monData(this);
  _monLeave(data, currentOwner(data));
}

/**
 * `mc_owner_p` (`vendor/ruby/v3.3.11/ext/monitor/monitor.c:53`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function forkOwner<T>(block: () => T): T {
  const fiber = Fiber.current();
  const outer = _flowSlot().getStore();
  if (outer?.fiber === fiber && !outer.settled) return block();
  const flow = { fiber, owner: Symbol("monitor"), settled: false };
  return rbEnsure(
    () => _flowSlot().run(flow, block),
    () => (flow.settled = true),
  );
}

/**
 * Answers a function that runs a block as the monitor's present holder, for as
 * long as it holds. In MRI a block yielded to under the monitor runs on the
 * thread that owns it, so `monitor_enter` re-enters
 * (`vendor/ruby/v3.3.11/ext/monitor/monitor.c:76`); a JS block may instead run
 * on a sibling async flow, which owns nothing.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function bindOwner(this: object): <T>(block: () => T) => T {
  const data = monData(this);
  const owner = currentOwner(data);
  return (block) => (typeof owner === "symbol" ? data.storage!.run(owner, block) : block());
}

/**
 * `vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:200` `mon_synchronize`
 * (`monitor_synchronize`, `ext/monitor/monitor.c:236`), aliased `synchronize`
 * at `:203`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin#mon_synchronize`
 * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:200`).
 */
export function monSynchronize<T>(this: object, block: () => T | Promise<T>): T | Promise<T> {
  const data = monData(this);
  const owner = Symbol("monitor");
  const current = currentOwner(data);
  const parent = data.entries.some((entry) => entry.owner === current) ? current : null;
  const acquired = acquire(data, parent, {
    owner,
    count: 1,
    thread: Thread.current(),
  });
  if (acquired) return acquired.then(() => _monRunHeld(data, owner, block));
  return _monRunHeld(data, owner, block);
}

/** @perf 4% — PERMANENT */
function _monRunHeld<T>(data: MonData, owner: symbol, block: () => T | Promise<T>): T | Promise<T> {
  let result: T | Promise<T>;
  try {
    result = data.storage!.run(owner, () => block());
  } catch (error) {
    _monLeave(data, owner);
    throw error;
  }
  if (typeof (result as PromiseLike<T> | null)?.then === "function") {
    return Promise.resolve(result).then(
      (value) => {
        _monLeave(data, owner);
        return value;
      },
      (error: unknown) => {
        _monLeave(data, owner);
        throw error;
      },
    );
  }
  _monLeave(data, owner);
  return result;
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin#synchronize`
 * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:203`).
 */
export const synchronize = monSynchronize;

/**
 * `vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:91` `module MonitorMixin`.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin`
 * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:91`).
 */
export interface MonitorMixin {
  isMonOwned(): boolean;
  synchronize<T>(block: () => T | Promise<T>): T | Promise<T>;
}

/**
 * `vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:256` `class Monitor`, which is
 * `MonitorMixin` on a bare object.
 *
 * @noRailsEquivalent PERMANENT — Ruby stdlib `Monitor`
 * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:256`).
 */
export class Monitor implements MonitorMixin {
  declare tryEnter: typeof tryEnter;
  declare enter: typeof enter;
  declare exit: typeof exit;
  declare isMonOwned: typeof isMonOwned;
  declare synchronize: typeof synchronize;
  /** @noRailsEquivalent PERMANENT */
  declare monTryEnter: typeof tryEnter;
  /** @noRailsEquivalent PERMANENT */
  declare monEnter: typeof enter;
  /** @noRailsEquivalent PERMANENT */
  declare monExit: typeof exit;
  /** @noRailsEquivalent PERMANENT */
  declare monSynchronize: typeof synchronize;
}

Object.assign(Monitor.prototype, {
  tryEnter,
  enter,
  exit,
  isMonOwned,
  synchronize,
  monTryEnter: tryEnter,
  monEnter: enter,
  monExit: exit,
  monSynchronize: synchronize,
});

/**
 * `monitor_wait_for_cond` (`vendor/ruby/v3.3.11/ext/monitor/monitor.c:200`):
 * gives the monitor up, runs the wait, and takes the monitor back with the same
 * entries before it answers.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export async function monitorWaitForCond(this: object, wait: () => Promise<void>): Promise<void> {
  const data = monData(this);
  const owner = currentOwner(data);
  if (topOwner(data) !== owner) throw new ThreadError("current thread not owner");
  const thread = Thread.current();
  let index = data.entries.length;
  while (index > 0 && data.entries[index - 1].thread === thread) index -= 1;
  const parent = data.entries[index - 1]?.owner ?? null;
  const held = data.entries.splice(index);
  wakeWaiter(data);
  try {
    await wait();
  } finally {
    await acquire(data, parent, ...held);
    wakeWaiter(data);
  }
}

/**
 * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin::ConditionVariable`
 * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:98`).
 */
export class MonitorConditionVariable {
  #monitor: object;
  #waiters: Array<() => void> = [];

  /**
   * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin::ConditionVariable#initialize`
   * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:146`).
   */
  constructor(monitor: object) {
    this.#monitor = monitor;
  }

  /**
   * Gives the monitor up for the length of the wait, as `monitor_wait_for_cond`
   * does, so a condition re-checked after a wake and the code after it run under
   * the monitor as one step.
   *
   * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin::ConditionVariable#wait`
   * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:105`, `monitor_wait_for_cond`, `ext/monitor/monitor.c:200`).
   */
  async wait(timeout: number | null = null): Promise<void> {
    await monitorWaitForCond.call(this.#monitor, async () => {
      const signaled = Thread.blockingRegion<void>((resolve) => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const wake = () => {
          clearTimeout(timer);
          resolve();
        };
        const ubf = () => {
          clearTimeout(timer);
          const index = this.#waiters.indexOf(wake);
          if (index >= 0) this.#waiters.splice(index, 1);
        };
        this.#waiters.push(wake);
        if (timeout != null) {
          timer = setTimeout(() => {
            ubf();
            resolve();
          }, timeout * 1000);
        }
        return ubf;
      });
      const adapter = getAsyncContext();
      await (adapter.blocking ? adapter.blocking(signaled) : signaled);
    });
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin::ConditionVariable#wait_while`
   * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:113`).
   */
  async waitWhile(block: () => unknown): Promise<void> {
    while (block()) {
      await this.wait();
    }
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin::ConditionVariable#broadcast`
   * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:139`).
   */
  broadcast(): void {
    const data = monData(this.#monitor);
    if (topOwner(data) !== currentOwner(data)) throw new ThreadError("current thread not owner");
    const waiters = this.#waiters;
    this.#waiters = [];
    for (const resolve of waiters) resolve();
  }
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby stdlib `MonitorMixin#new_cond`
 * (`vendor/ruby/v3.3.11/ext/monitor/lib/monitor.rb:209`).
 */
export function newCond(this: object): MonitorConditionVariable {
  return new MonitorConditionVariable(this);
}

constSet(TopLevel, "Monitor", Monitor);
