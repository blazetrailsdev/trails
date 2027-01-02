import { excBacktraceLocations, type Location } from "./backtrace-location.js";
import { rbClassPath } from "./classpath.js";
import { Exception } from "./exception.js";
import { Fiber, rbFiberInheritStorage } from "./fiber.js";
import { excFuncallException } from "./exception.js";
import { Process } from "./process.js";
import { ThreadError } from "./thread-error.js";
import { ArgumentError } from "./argument-error.js";
import { RuntimeError } from "./runtime-error.js";
import { stderr } from "./process-adapter.js";
import { isSymbol, stringToSym, symbolToS } from "./symbol.js";
import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "./async-context-adapter.js";

const TIME_QUANTUM_MSEC = 100;
let _quantumArmedAt: number | null = null;
const _realSetTimeout = globalThis.setTimeout;
const _realNow = performance.now.bind(performance);

class IterBreak {
  constructor(readonly value: unknown) {}
}

/**
 * `rb_iter_break_value` (`vendor/ruby/v3.3.11/vm.c:2058`), Ruby's `break val`
 * in a block: the walk the block was yielded from stops, and the method that
 * yielded answers `val`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIterBreakValue(val: unknown): never {
  throw new IterBreak(val);
}

let _current: AsyncContext<Thread> | null = null;
let _adapter: AsyncContextAdapter | null = null;
let _threadIdCounter = 0;
const _threads = new Set<Thread>();
/** @perf 3x — PERMANENT */
const _locations = new WeakMap<object, { stack?: string }>();

/** @perf 2x — PERMANENT */
function _creationFrame(ctor: unknown): { stack?: string } {
  const v8 = Error as {
    stackTraceLimit?: number;
    captureStackTrace?: (exc: object, fn: unknown) => void;
  };
  const limit = v8.stackTraceLimit;
  const frame: { stack?: string } = {};
  v8.stackTraceLimit = 1;
  try {
    v8.captureStackTrace?.(frame, ctor);
  } finally {
    v8.stackTraceLimit = limit;
  }
  return frame;
}

/**
 * `rb_thread_schedule` (`vendor/ruby/v3.3.11/thread.c:1467`): one turn of the
 * event loop. A host with no `setImmediate` takes it on a timer.
 *
 * @perf 10x — PERMANENT
 */
function _threadSchedule(): Promise<void> {
  const { setImmediate } = globalThis as { setImmediate?: (fn: () => void) => unknown };
  return new Promise((resolve) => {
    if (setImmediate) setImmediate(() => resolve());
    else setTimeout(() => resolve(), 0);
  });
}

const _wakeups = new WeakMap<object, (() => void) | true>();
const _locals = new WeakMap<object, Map<string, unknown>>();

type PendingInterrupt = { raised: unknown };
type InterruptMask = Readonly<Record<string, string>>;

/** `th->pending_interrupt_queue` (`vendor/ruby/v3.3.11/vm_core.h:1115`), and that of a `BlockedBody` or a mask stack. */
const _pendingInterruptQueue = new WeakMap<object, PendingInterrupt[]>();
/** `th->pending_interrupt_mask_stack` (`vendor/ruby/v3.3.11/vm_core.h:1116`), the masks a thread or `BlockedBody` is under. */
const _pendingInterruptMaskStack = new WeakMap<object, InterruptMask[]>();
type ScopeFrame = { scope?: object };
let _masks: AsyncContext<InterruptMask[] & ScopeFrame> | null = null;
/** @perf 4% — PERMANENT */
let _scopes: AsyncContext<ScopeFrame> | null = null;

function _currentMaskStack(): InterruptMask[] {
  const target = currentSlot() && (_body!.getStore() ?? Thread.current());
  return (_masks ? _masks.getStore() : _pendingInterruptMaskStack.get(target)) ?? [];
}

const includedModulesKey = Symbol.for("@blazetrails/ruby-compat:includedModules");

/**
 * The class names `rb_threadptr_pending_interrupt_check_mask` walks
 * (`vendor/ruby/v3.3.11/thread.c:1973`). A kill is the Integer
 * `RUBY_FATAL_THREAD_KILLED`, so an `Exception` mask does not hold it.
 */
function _interruptAncestors(err: unknown): string[] {
  const names = err === _eKillSignal ? ["Integer", "Numeric", "Comparable"] : [];
  for (
    let p = Object.getPrototypeOf(err);
    p && p !== Object.prototype;
    p = Object.getPrototypeOf(p)
  ) {
    const mods = Object.hasOwn(p, includedModulesKey) ? [...p[includedModulesKey]].reverse() : [];
    if (p === Error.prototype && !(err instanceof Exception)) names.push("StandardError");
    if (p === Error.prototype) names.push("Exception");
    else if (Object.hasOwn(p, "constructor")) mods.unshift(p.constructor);
    for (const mod of mods) names.push(rbClassPath(mod) ?? mod.name);
  }
  return [...names, "Object", "Kernel", "BasicObject"];
}

/** `rb_threadptr_pending_interrupt_check_mask` (`vendor/ruby/v3.3.11/thread.c:1973-2014`). */
function _pendingInterruptCheckMask(maskStack: InterruptMask[], err: unknown): string | null {
  if (maskStack.length === 0) return null;
  const ancestors = _interruptAncestors(err);
  for (let i = maskStack.length - 1; i >= 0; i -= 1) {
    const mask = maskStack[i];
    for (const klass of ancestors) if (Object.hasOwn(mask, klass)) return mask[klass];
  }
  return null;
}

function _isInterruptHeld(maskStack: InterruptMask[], err: unknown, blocking: boolean): boolean {
  const maskTiming = _pendingInterruptCheckMask(maskStack, err);
  return maskTiming === "never" || (maskTiming === "on_blocking" && !blocking);
}

/** `rb_threadptr_to_kill` (`vendor/ruby/v3.3.11/thread.c:2387-2394`). */
function _threadptrToKill(th: Thread): void {
  _pendingInterruptQueue.delete(th);
  th.toKill = true;
  th.status = "dead";
  _threads.delete(th);
}

/**
 * `rb_threadptr_pending_interrupt_deque` (`vendor/ruby/v3.3.11/thread.c:2036-2072`)
 * for `rb_threadptr_execute_interrupts` (`:2451-2481`): the first pending
 * interrupt the masks let through, for the caller to raise.
 */
function _executeInterrupts(
  blocking: boolean,
  maskStack = _currentMaskStack(),
  th = Thread.current(),
  bodies = _currentBodies(),
  scope: object = maskStack,
): PendingInterrupt | undefined {
  for (const target of [th, ...bodies, ..._withEnclosing(scope)]) {
    const queue = _pendingInterruptQueue.get(target);
    const i = queue?.findIndex(({ raised }) => !_isInterruptHeld(maskStack, raised, blocking));
    if (i == null || i < 0) continue;
    const [pending] = queue!.splice(i, 1);
    if (pending.raised === _eKillSignal) _threadptrToKill(th);
    return pending;
  }
  return undefined;
}

function _pendingInterruptEnque(target: object, raised: unknown): void {
  const queue = _pendingInterruptQueue.get(target);
  if (queue) queue.push({ raised });
  else _pendingInterruptQueue.set(target, [{ raised }]);
}

function _handUp(target: object, maskStack: InterruptMask[]): void {
  if (target === maskStack) return;
  for (const { raised } of _pendingInterruptQueue.get(target) ?? []) {
    if (_isInterruptHeld(maskStack, raised, false)) _pendingInterruptEnque(maskStack, raised);
  }
  _pendingInterruptQueue.delete(target);
}

interface BlockedRegion {
  unblock: (error: unknown) => void;
  maskStack: InterruptMask[];
}
const _blockedRegions = new WeakMap<object, Set<BlockedRegion>>();

function _unblock(target: object, error: unknown): boolean {
  const regions = [...(_blockedRegions.get(target) ?? [])].filter(
    ({ maskStack }) => !_isInterruptHeld(maskStack, error, true),
  );
  for (const region of regions) region.unblock(error);
  return regions.length > 0;
}
/** MRI's `RUBY_FATAL_THREAD_KILLED` (`vendor/ruby/v3.3.11/thread.c:2729-2730`), raised into a killed thread's blocking region. */
const _eKillSignal = { killSignal: true };
const _variables = new WeakMap<object, Map<string, unknown>>();

interface VariableFork {
  thread: Thread;
  fiber: Fiber | null;
  key: string;
  value: unknown;
  parent: VariableFork | null;
}

let _variableForks: AsyncContext<VariableFork> | null = null;
let _variableForksAdapter: AsyncContextAdapter | null = null;

function _variableForkSlot(): AsyncContext<VariableFork> {
  const adapter = getAsyncContext();
  if (!_variableForks || _variableForksAdapter !== adapter) {
    _variableForksAdapter = adapter;
    _variableForks = adapter.create<VariableFork>();
  }
  return _variableForks;
}

function _variableFork(thread: Thread, key: string): VariableFork | null {
  for (let fork = _variableForkSlot().getStore() ?? null; fork; fork = fork.parent) {
    if (fork.fiber === null && fork.thread === thread && fork.key === key) return fork;
  }
  return null;
}

function _localFork(thread: Thread, key: string): VariableFork | null {
  for (let fork = _variableForkSlot().getStore() ?? null; fork; fork = fork.parent) {
    if (fork.key !== key || fork.fiber === null || fork.thread !== thread) continue;
    if (fork.fiber === Fiber.current()) return fork;
  }
  return null;
}

let _body: AsyncContext<object> | null = null;
const _enclosing = new WeakMap<object, object>();

function _withEnclosing<T extends object>(innermost: T | undefined): T[] {
  const chain: T[] = [];
  for (let o = innermost; o; o = _enclosing.get(o) as T | undefined) chain.push(o);
  return chain;
}

function _ensure<T>(bProc: () => T, eProc: () => void): T {
  const leave = (value: T) => (eProc(), value);
  const fail = (error: unknown) => {
    eProc();
    throw error;
  };
  let result: T;
  try {
    result = bProc();
  } catch (error) {
    return fail(error);
  }
  return result instanceof Promise ? (result.then(leave, fail) as T) : leave(result);
}

function _currentBodies(): object[] {
  return _withEnclosing(currentSlot() && _body!.getStore());
}

/**
 * Runs `block` as `body`, so the regions it blocks in register with `body` as
 * well as with the thread, and `Timeout.timeout` interrupts them and no other
 * concurrent body of the same thread, as `Timeout.timeout`'s `Request` names
 * the `Thread.current` it interrupts (`vendor/ruby/v3.3.11/lib/timeout.rb:180`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function runBody<T>(body: object, block: () => T): T {
  const maskStack = _currentMaskStack();
  _pendingInterruptMaskStack.set(body, [...maskStack]);
  const enclosing = _body!.getStore();
  if (enclosing) _enclosing.set(body, enclosing);
  return _ensure(
    () => _body!.run(body, block),
    () => _handUp(body, maskStack),
  );
}

/**
 * `Timeout::Request#interrupt` (`vendor/ruby/v3.3.11/lib/timeout.rb:80`): raises `error`
 * into `body`, and answers whether its caller must raise it instead, the
 * body being blocked nowhere and under no mask that holds it.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function raiseInBody(body: object, error: unknown): boolean {
  if (_unblock(body, error)) return false;
  _pendingInterruptEnque(body, error);
  return (
    !_blockedRegions.get(body)?.size &&
    !_isInterruptHeld(_pendingInterruptMaskStack.get(body)!, error, false)
  );
}

/**
 * The innermost `scope` that `Thread.handleInterrupt`
 * (`vendor/ruby/v3.3.11/thread.c:2230`) was given around the caller and that
 * `block` accepts, or `null`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 * @perf 4% — PERMANENT
 */
export function findInterruptScope<S extends object>(block: (scope: S) => boolean): S | null {
  currentSlot();
  let frame: ScopeFrame | undefined = (_masks ?? _scopes)!.getStore();
  for (; frame; frame = _enclosing.get(frame)) {
    const scope = frame.scope as S | undefined;
    if (scope && block(scope)) return scope;
  }
  return null;
}

function currentSlot(): AsyncContext<Thread> {
  const adapter = getAsyncContext();
  if (!_current || _adapter !== adapter) {
    _adapter = adapter;
    _current = adapter.create<Thread>();
    _body = adapter.create<object>();
    _masks = adapter.snapshot?.() == null ? adapter.create() : null;
    _scopes = _masks ? null : adapter.create<ScopeFrame>();
  }
  return _current;
}

/**
 * @noRailsEquivalent PERMANENT — Ruby core `Thread` (`vendor/ruby/v3.3.11/vm.c:4043`).
 */
export class Thread<R = unknown> {
  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread.main` (`vendor/ruby/v3.3.11/thread.c:2962`).
   */
  static readonly main: Thread = Object.assign(Object.create(Thread.prototype) as Thread, {
    id: 0,
    status: "run",
    name: null,
    holdsProcess: true,
  });

  /**
   * `Thread.list` (`vendor/ruby/v3.3.11/thread.c:2922` `thread_list`), the
   * main thread and every thread still alive (`rb_thread_list`, `:2895`).
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread.list` (`vendor/ruby/v3.3.11/thread.c:2922`).
   */
  static list(): Thread[] {
    return [Thread.main, ..._threads];
  }

  /**
   * `rb_thread_s_handle_interrupt` (`vendor/ruby/v3.3.11/thread.c:2230-2286`):
   * pushes `maskArg`, whose keys are class names, for the current thread while
   * the block runs, an async block until it settles. A pending interrupt the
   * remaining masks let through is raised once it is popped, over the block's
   * own result or exception, as `RUBY_VM_CHECK_INTS` does. `scope` shares the
   * mask's async-context frame, so `findInterruptScope` finds it from the block
   * and what the block awaits, without an `AsyncContext#run` of its own.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread.handle_interrupt` (`vendor/ruby/v3.3.11/thread.c:2230`).
   */
  static handleInterrupt<T>(
    maskArg: Readonly<Record<string, string>>,
    block: () => T,
    scope: object | null = null,
  ): T {
    if (typeof block !== "function") throw new ArgumentError("block is needed.");
    const timings = Object.values(maskArg);
    for (const val of timings) {
      if (val !== "immediate" && val !== "on_blocking" && val !== "never") {
        throw new ArgumentError("unknown mask signature");
      }
    }
    if (timings.length === 0 && !scope) return block();

    const outer = _currentMaskStack();
    if (scope && _scopes) {
      const frame = { scope };
      const enclosing = _scopes.getStore();
      if (enclosing) _enclosing.set(frame, enclosing);
      return _scopes.run(frame, () => Thread.handleInterrupt(maskArg, block));
    }
    const th = Thread.current();
    const bodies = _currentBodies();
    const targets = [th, ...[...bodies].reverse()].map((target) => {
      const active = _pendingInterruptMaskStack.get(target) ?? [];
      _pendingInterruptMaskStack.set(target, active);
      active.push(maskArg);
      return active;
    });
    const maskStack: InterruptMask[] & ScopeFrame = _masks ? [...outer, maskArg] : targets.at(-1)!;
    const rest = _masks ? outer : maskStack;
    if (_masks) _enclosing.set(maskStack, outer);
    if (scope) maskStack.scope = scope;
    const run = () => {
      const pending = _executeInterrupts(false, maskStack, th, bodies);
      if (pending) throw pending.raised;
      const result = block();
      const thenable = typeof (result as PromiseLike<T> | null)?.then === "function";
      return thenable ? (Promise.resolve(result) as T) : result;
    };
    return _ensure(
      () => (_masks ? _masks.run(maskStack, run) : run()),
      () => {
        for (const active of targets) active.splice(active.lastIndexOf(maskArg), 1);
        const pending = _executeInterrupts(false, rest, th, bodies, maskStack);
        _handUp(maskStack, rest);
        if (pending) throw pending.raised;
      },
    );
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread.stop` (`vendor/ruby/v3.3.11/thread.c:2861`),
   * which sleeps the current thread until another wakes or kills it. A thread
   * woken by `wakeup` / `run` before it reaches this call does not sleep. This
   * latch departs from MRI, where `rb_thread_wakeup_alive` changes the status
   * only of a thread already stopped (`thread.c:2821-2824`), so an early wakeup
   * is lost. MRI's GVL lets a new thread run to its first blocking point before
   * its creator resumes, so Ruby's `t.run` finds it asleep; a JS body reaches
   * this call only after awaits its creator does not wait for. A killed
   * thread's body unwinds from this call, as Ruby's does.
   */
  static stop(): Promise<null> {
    const th = Thread.current();
    if (_wakeups.get(th) === true) {
      _wakeups.delete(th);
      return Promise.resolve(null);
    }
    return Thread.blockingRegion<null>((wake) => {
      _wakeups.set(th, () => wake(null));
      return () => _wakeups.delete(th);
    });
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread.pass` (`vendor/ruby/v3.3.11/thread.c:1904`),
   * which hands the scheduler to another thread: here, to every other pending
   * task and timer.
   */
  static pass(): Promise<null> {
    return new Promise((resolve) => setTimeout(() => resolve(null), 0));
  }

  /**
   * `rb_thread_check_ints` (`vendor/ruby/v3.3.11/thread.c:1419`). MRI's timer
   * thread flags the running thread once its `TIME_QUANTUM_MSEC` (100 ms,
   * `vendor/ruby/v3.3.11/thread_pthread.c:322`) is spent, and the next check
   * switches threads. Here the quantum is spent when a timer armed by an
   * earlier check has waited 100 ms without the event loop turning, and the
   * switch yields to the event loop on the timers captured when this module
   * loaded, so a test's fake clock neither starts nor stalls it. A pending
   * `Thread#raise` / `#kill` is delivered on every check, as
   * `RUBY_VM_CHECK_INTS_BLOCKING` does (`vendor/ruby/v3.3.11/thread.c:2448-2475`),
   * as a rejected promise. Answers `null` while the quantum lasts and nothing is
   * pending.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `rb_thread_check_ints`
   * (`vendor/ruby/v3.3.11/thread.c:1419`).
   */
  static checkInts(): Promise<null> | null {
    const pending = _executeInterrupts(false);
    if (pending) return Promise.reject(pending.raised);
    const now = _realNow();
    if (_quantumArmedAt === null) {
      _quantumArmedAt = now;
      (_realSetTimeout(() => (_quantumArmedAt = null), 0) as { unref?(): unknown }).unref?.();
      return null;
    }
    if (now - _quantumArmedAt < TIME_QUANTUM_MSEC) return null;
    _quantumArmedAt = null;
    return new Promise((resolve) => _realSetTimeout(() => resolve(null), 0));
  }

  /**
   * `Thread.each_caller_location` (`vendor/ruby/v3.3.11/vm_backtrace.c:1273-1278`):
   * yields each frame above the method calling it, as `caller_locations` would
   * answer them, and answers nil. A block that calls `rbIterBreakValue(val)`
   * stops the walk, and the call answers `val`. The break is a thrown value, so a
   * block that catches every thrown value swallows it.
   *
   * @noRailsEquivalent PERMANENT
   */
  static eachCallerLocation<V = never>(block: (location: Location) => void): V | null {
    const V8Error = Error as {
      stackTraceLimit?: number;
      captureStackTrace?: (exc: object, fn: unknown) => void;
    };
    const exc = new Error();
    const stackTraceLimit = V8Error.stackTraceLimit;
    V8Error.stackTraceLimit = Infinity;
    try {
      V8Error.captureStackTrace?.(exc, Thread.eachCallerLocation);
    } finally {
      V8Error.stackTraceLimit = stackTraceLimit;
    }
    try {
      for (const location of (excBacktraceLocations(exc) ?? []).slice(1)) block(location);
    } catch (e) {
      if (e instanceof IterBreak) return e.value as V;
      throw e;
    }
    return null;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread.current` (`vendor/ruby/v3.3.11/thread.c:2943`).
   */
  static current(): Thread {
    return currentSlot().getStore() ?? Thread.main;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread` object identity (`vendor/ruby/v3.3.11/thread.c:3473`).
   */
  readonly id: number;
  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#status` (`vendor/ruby/v3.3.11/thread.c:3480`).
   */
  status: "run" | "sleep" | "dead";
  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#name` (`vendor/ruby/v3.3.11/thread.c:3396`).
   */
  name: string | null = null;
  /**
   * @noRailsEquivalent PERMANENT — MRI ends every other thread once the main
   * thread finishes (`rb_thread_terminate_all`, `vendor/ruby/v3.3.11/thread.c:445`);
   * Node instead stays alive while a timer is pending. A thread whose
   * `Kernel#sleep` must not keep the process alive (a background reaper) sets
   * this to `false`; a joined or awaited thread keeps the default.
   */
  holdsProcess = true;
  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#abort_on_exception=` (`vendor/ruby/v3.3.11/thread.c:3069`):
   * an exception the thread dies of is re-raised in the main thread, which in JS
   * is a throw outside every promise chain.
   */
  abortOnException = false;
  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#report_on_exception=` (`vendor/ruby/v3.3.11/thread.c:3246`):
   * an exception the thread dies of is written to `$stderr` (`thread_do_start`,
   * `vendor/ruby/v3.3.11/thread.c:704-709`). Ruby's default is `true`.
   */
  reportOnException = true;
  /**
   * @noRailsEquivalent PERMANENT — MRI's `rb_thread_t#to_kill` bit
   * (`vendor/ruby/v3.3.11/vm_core.h:1097`), set by `rb_threadptr_to_kill`
   * (`vendor/ruby/v3.3.11/thread.c:2387-2391`) when the thread is killed.
   */
  toKill = false;
  #value!: R;
  #error: { raised: unknown } | null = null;
  #kill!: () => void;
  readonly #killed = new Promise<void>((resolve) => (this.#kill = resolve));

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread.new` (`vendor/ruby/v3.3.11/thread.c:897`):
   * the arguments before the block are handed to it (`thread_create_core`'s
   * `proc.args`, `vendor/ruby/v3.3.11/thread.c:822`).
   */
  constructor(...argsAndBlock: [...args: unknown[], block: (...args: never[]) => R]) {
    const block = argsAndBlock.pop() as (...args: unknown[]) => R;
    const args = argsAndBlock;
    const report = (error: unknown): void => {
      if (!this.reportOnException) return;
      stderr.write(
        `${this.toString()} terminated with exception (report_on_exception is true):\n` +
          `${error instanceof Error ? (error.stack ?? String(error)) : String(error)}\n`,
      );
    };
    this.id = ++_threadIdCounter;
    _threads.add(this);
    this.status = "run";
    _locations.set(this, _creationFrame(new.target));
    rbFiberInheritStorage(this);
    const maskStack = [..._currentMaskStack()];
    _pendingInterruptMaskStack.set(this, [...maskStack]);
    try {
      const slot = currentSlot();
      const run = () => block(...args);
      const start = () => slot.run(this, () => (_masks ? _masks.run(maskStack, run) : run()));
      const adapter = getAsyncContext();
      this.#value = adapter.fork ? adapter.fork(start) : start();
    } catch (error) {
      if (error === _eKillSignal) {
        this.#value = null as R;
        return;
      }
      this.#error = { raised: error };
      this.status = "dead";
      _threads.delete(this);
      report(error);
      if (this.abortOnException) this.#abort(error);
      return;
    }
    const value = this.#value as unknown;
    if (value && typeof (value as PromiseLike<unknown>).then === "function") {
      const die = () => {
        this.status = "dead";
        _threads.delete(this);
      };
      (value as PromiseLike<unknown>).then(die, (error) => {
        die();
        if (error === _eKillSignal) return;
        report(error);
        if (this.abortOnException) this.#abort(error);
      });
    } else {
      this.status = "dead";
      _threads.delete(this);
    }
  }

  #abort(error: unknown): void {
    queueMicrotask(() => {
      throw error;
    });
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#value` (`vendor/ruby/v3.3.11/thread.c:1222`):
   * `nil` for a thread that was killed.
   */
  value(): R {
    if (this.#error) throw this.#error.raised;
    const joined = this.join();
    if (joined instanceof Promise) {
      return joined.then(() => (this.toKill ? null : this.#value)) as R;
    }
    return this.#value;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#join` (`vendor/ruby/v3.3.11/thread.c:1179`),
   * which waits for the thread to finish, re-raises the exception it died of, and
   * returns the thread itself. Ruby blocks the calling thread to wait; JS has no
   * synchronous await, so a thread whose block is async answers a `Promise` of
   * itself and the caller awaits it — the same language shortcoming the repo
   * guide ratifies for `serializable_hash` and `Relation`.
   */
  join(): this | Promise<this>;
  join(limit: number | null): this | null | Promise<this | null>;
  join(limit?: number | null): this | null | Promise<this | null> {
    if (Thread.current() === this) {
      throw new ThreadError("Target thread must not be current thread");
    }
    if (this.#error) throw this.#error.raised;
    const value = this.#value as unknown;
    if (value && typeof (value as PromiseLike<unknown>).then === "function") {
      const adapter = getAsyncContext();
      const body = (value as PromiseLike<unknown>).then(null, (error) => {
        if (error !== _eKillSignal) throw error;
      });
      const raced = Promise.race([this.#killed, body]);
      const joined = Promise.resolve(adapter.blocking ? adapter.blocking(raced) : raced).then(
        () => this,
      );
      if (limit == null) return joined;
      let timer: ReturnType<typeof setTimeout>;
      const expired = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), limit * 1000);
      });
      return Promise.race([joined, expired]).finally(() => clearTimeout(timer));
    }
    return this;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#wakeup` (`vendor/ruby/v3.3.11/thread.c:2805-2827`),
   * which raises `ThreadError` for a killed thread and otherwise marks it
   * eligible for scheduling, ending a `Thread.stop`.
   */
  wakeup(): this {
    if (this.status === "dead") throw new ThreadError("killed thread");
    const wake = _wakeups.get(this);
    if (wake == null || wake === true) {
      _wakeups.set(this, true);
      return this;
    }
    _wakeups.delete(this);
    this.status = "run";
    wake();
    return this;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#run` (`vendor/ruby/v3.3.11/thread.c:2852-2857`):
   * `wakeup`, then `rb_thread_schedule`, which here is one turn of the event loop.
   */
  async run(): Promise<this> {
    this.wakeup();
    await _threadSchedule();
    return this;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#raise` (`thread_raise_m`,
   * `vendor/ruby/v3.3.11/thread.c:2682-2695`; `rb_threadptr_raise`, `:2519-2545`),
   * which builds the exception as `rb_make_exception` does (none is a
   * `RuntimeError`, a String its message, a class its instance, an exception
   * what its own `exception` answers), raises it at
   * once on the current thread, and otherwise queues it as a pending interrupt
   * and wakes the target from a blocking region. An interrupt
   * `Thread.handleInterrupt` masks stays queued. JS cannot stop a running async
   * body, so the exception is raised where the target next blocks
   * (`Thread.blockingRegion`), or at once if it is blocked now.
   */
  raise(exception: unknown = null, message: string | null = null): null {
    if (this.status === "dead") return null;
    let exc: unknown;
    if (exception == null) {
      exc = new RuntimeError();
    } else if (typeof exception === "string") {
      exc = new RuntimeError(exception);
    } else if (typeof exception === "function") {
      exc = new (exception as new (message?: string) => unknown)(message ?? undefined);
    } else {
      exc = excFuncallException(exception as Error, message);
    }

    if (this === Thread.current()) {
      const maskStack = _currentMaskStack();
      const held = _masks && _isInterruptHeld(maskStack, exc, false);
      _pendingInterruptEnque(held ? maskStack : this, exc);
      const pending = _executeInterrupts(false, maskStack);
      if (pending) throw pending.raised;
    } else if (!_unblock(this, exc)) {
      _pendingInterruptEnque(this, exc);
    }
    return null;
  }

  /**
   * @noRailsEquivalent PERMANENT — MRI's `BLOCKING_REGION`
   * (`vendor/ruby/v3.3.11/thread.c:195-210`) with `RUBY_VM_CHECK_INTS`: a pending
   * interrupt is raised before the current thread blocks, and `Thread#raise`
   * calls `ubf` to unblock it. `exec` starts the wait, may wake it at once, and
   * returns its `ubf`. The thread reports `"sleep"` while it is blocked, as
   * MRI's `THREAD_STOPPED` does (`vendor/ruby/v3.3.11/thread.c:3480`).
   */
  static blockingRegion<T>(exec: (wake: (value: T) => void) => () => void): Promise<T> {
    const th = Thread.current();
    const bodies = _currentBodies();
    const maskStack = _currentMaskStack();
    const pending = _executeInterrupts(true, maskStack, th, bodies);
    if (pending) return Promise.reject(pending.raised);
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let ubf: (() => void) | null = null;
      const resume = () => {
        if (th.status === "sleep") th.status = "run";
      };
      const release = () => {
        for (const target of targets) _blockedRegions.get(target)?.delete(region);
      };
      const unblock = (error: unknown) => {
        if (settled) return;
        settled = true;
        release();
        resume();
        ubf?.();
        reject(error);
      };
      const region = { unblock, maskStack };
      const targets = [th, ...bodies];
      for (const target of targets) {
        const regions = _blockedRegions.get(target);
        if (regions) regions.add(region);
        else _blockedRegions.set(target, new Set([region]));
      }
      if (th.status === "run") th.status = "sleep";
      const wake = (value: T) => {
        if (settled) return;
        settled = true;
        resume();
        release();
        resolve(value);
      };
      try {
        ubf = exec(wake);
      } catch (error) {
        unblock(error);
      }
    });
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#exit` / `#kill`
   * (`vendor/ruby/v3.3.11/thread.c:2710`), which terminates the thread and returns it.
   * MRI interrupts the thread wherever it is. JS cannot stop a running async
   * body from outside, so this marks the thread dead and raises
   * `RUBY_FATAL_THREAD_KILLED` where the body blocks (`Thread.blockingRegion`,
   * as `rb_threadptr_interrupt` wakes it), which runs the body's `ensure`
   * blocks before `join` returns (`thread.c:1047`). A body awaiting anything
   * else cannot be woken, so `join` does not wait for it. A kill that
   * `Thread.handleInterrupt` masks leaves the thread alive until it is let through.
   */
  exit(): this {
    if (this.status === "dead") return this;
    if (this === Thread.current() && this !== Thread.main) {
      _threadptrToKill(this);
      throw _eKillSignal;
    }
    const regions = [...(_blockedRegions.get(this) ?? [])];
    const maskStacks = regions.length
      ? regions.map(({ maskStack }) => maskStack)
      : [_pendingInterruptMaskStack.get(this) ?? []];
    if (maskStacks.every((m) => _isInterruptHeld(m, _eKillSignal, regions.length > 0))) {
      _pendingInterruptEnque(this, _eKillSignal);
      return this;
    }
    _threadptrToKill(this);
    if (!_unblock(this, _eKillSignal)) {
      _pendingInterruptEnque(this, _eKillSignal);
      this.#kill();
    }
    return this;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#kill` (`vendor/ruby/v3.3.11/thread.c:5403`).
   */
  kill(): this {
    return this.exit();
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#terminate` (`vendor/ruby/v3.3.11/thread.c:5404`).
   */
  terminate(): this {
    return this.exit();
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#alive?` (`vendor/ruby/v3.3.11/thread.c:5420`).
   */
  isAlive(): boolean {
    return this.status !== "dead";
  }

  /**
   * A dead thread answers `nil`, as Ruby's does. V8 exposes no stack for an
   * async context other than the running one, so a live thread answers an
   * empty backtrace.
   *
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#backtrace` (`vendor/ruby/v3.3.11/thread.c:5323`).
   */
  backtrace(): string[] | null {
    return this.status === "dead" ? null : [];
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#[]` (`vendor/ruby/v3.3.11/thread.c:5408`).
   */
  get(key: string): unknown {
    const id = isSymbol(key) ? symbolToS(key) : key;
    const fork = _localFork(this, id);
    if (fork !== null) return fork.value ?? null;
    return _locals.get(this)?.get(id) ?? null;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#[]=` (`vendor/ruby/v3.3.11/thread.c:5409`).
   */
  set(key: string, value: unknown): unknown {
    const id = isSymbol(key) ? symbolToS(key) : key;
    const fork = _localFork(this, id);
    if (fork !== null) return (fork.value = value ?? null);
    let locals = _locals.get(this);
    if (value == null) {
      if (!locals) return null;
      locals.delete(id);
      return null;
    }
    if (!locals) _locals.set(this, (locals = new Map()));
    locals.set(id, value);
    return value;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#thread_variable_get` (`vendor/ruby/v3.3.11/thread.c:3722`).
   */
  threadVariableGet(key: string): unknown {
    key = isSymbol(key) ? key : stringToSym(key);
    const fork = _variableFork(this, key);
    if (fork !== null) return fork.value ?? null;
    return _variables.get(this)?.get(key) ?? null;
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#thread_variable_set` (`vendor/ruby/v3.3.11/thread.c:3743`).
   */
  threadVariableSet(key: string, val: unknown): unknown {
    key = isSymbol(key) ? key : stringToSym(key);
    const fork = _variableFork(this, key);
    if (fork !== null) return (fork.value = val);
    let locals = _variables.get(this);
    if (!locals) _variables.set(this, (locals = new Map()));
    locals.set(key, val);
    return val;
  }

  /** @noRailsEquivalent PERMANENT */
  static forkVariable<T>(key: string, block: () => T): T {
    const thread = Thread.current();
    const value = thread.threadVariableGet(key);
    const parent = _variableForkSlot().getStore() ?? null;
    return _variableForkSlot().run(
      { thread, fiber: null, key: isSymbol(key) ? key : stringToSym(key), value, parent },
      block,
    );
  }

  /** @noRailsEquivalent PERMANENT */
  static forkLocal<T>(key: string, block: () => T): T {
    const thread = Thread.current();
    const id = isSymbol(key) ? symbolToS(key) : key;
    const value = thread.get(id);
    const parent = _variableForkSlot().getStore() ?? null;
    return _variableForkSlot().run(
      { thread, fiber: Fiber.current(), key: id, value, parent },
      block,
    );
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#keys` (`vendor/ruby/v3.3.11/thread.c:3810`).
   */
  keys(): string[] {
    const keys = new Set(_locals.get(this)?.keys());
    for (let fork = _variableForkSlot().getStore() ?? null; fork; fork = fork.parent) {
      if (fork.fiber === null) continue;
      if (this.get(fork.key) === null) keys.delete(fork.key);
      else keys.add(fork.key);
    }
    return [...keys];
  }

  /**
   * @noRailsEquivalent PERMANENT — Ruby core `Thread#to_s` (`vendor/ruby/v3.3.11/thread.c:3473`).
   */
  toString(): string {
    const frame = _locations.get(this)?.stack?.split("\n")[1] ?? "";
    const at = /\(?((?:file:\/\/)?[^\s()]+):(\d+):\d+\)?$/.exec(frame);
    const location = at ? ` ${at[1]}:${at[2]}` : "";
    const name = this.name != null ? `@${this.name}` : "";
    const cname = this.constructor.name;
    return `#<${cname}:0x${this.id.toString(16).padStart(16, "0")}${name}${location} ${this.status}>`;
  }
}

/**
 * Runs `block` and raises an interrupt still pending when it returns, as the
 * `leave` instruction does (`vendor/ruby/v3.3.11/insns.def:969-976`): MRI checks
 * for interrupts when any frame is popped, so a `Thread#raise` that lands
 * during a call is raised before the call's caller goes on. A block that
 * awaits something other than `Thread.blockingRegion` cannot be interrupted, and
 * the exception would otherwise stay queued for whatever the thread runs next.
 * A block that raises with an interrupt pending raises the interrupt instead, as
 * the first check in an `ensure` above it does in MRI.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export async function vmLeave<T>(block: () => T | Promise<T>): Promise<T> {
  const maskStack = _currentMaskStack();
  const th = Thread.current();
  const bodies = _currentBodies();
  const leave = () => {
    const pending = _executeInterrupts(false, maskStack, th, bodies);
    if (pending) throw pending.raised;
  };
  let result: T;
  try {
    result = await block();
  } catch (error) {
    leave();
    throw error;
  }
  leave();
  return result;
}

/**
 * `sleep_hrtime` (`vendor/ruby/v3.3.11/thread.c:1278-1311`), or
 * `sleep_forever` (`:1238-1262`) with no `duration`: sleeps the current thread
 * and answers whether `Thread#wakeup` ended the sleep before its deadline.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export async function sleepHrtime(duration: number | null): Promise<boolean> {
  const th = Thread.current();
  let wakeup: (() => void) | null = null;
  try {
    return await Thread.blockingRegion<boolean>((wake) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      wakeup = () => {
        clearTimeout(timer);
        wake(true);
      };
      _wakeups.set(th, wakeup);
      if (duration == null) return () => {};
      const end = Process.clockGettime(Process.CLOCK_MONOTONIC) + duration;
      const nativeSleep = (rel: number) => {
        timer = setTimeout(() => {
          const now = Process.clockGettime(Process.CLOCK_MONOTONIC);
          if (now > end) wake(false);
          else nativeSleep(end - now);
        }, rel * 1000);
        if (!th.holdsProcess) (timer as { unref?(): unknown }).unref?.();
      };
      nativeSleep(duration);
      return () => clearTimeout(timer);
    });
  } finally {
    if (_wakeups.get(th) === wakeup) _wakeups.delete(th);
  }
}

/**
 * Ruby's `Kernel#sleep` (`rb_f_sleep`, `vendor/ruby/v3.3.11/process.c:5055-5078`):
 * sleeps the current thread, forever with no argument, and answers the whole
 * seconds slept. `Thread#raise` interrupts it and `Thread#wakeup` ends it. A
 * timer that fires before the deadline sleeps again for the rest, as
 * `sleep_hrtime`'s `hrtime_update_expire` loop does
 * (`vendor/ruby/v3.3.11/thread.c:1278-1311`). The sleep of a thread marked
 * `holdsProcess = false` does not keep the process alive.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export async function rbFSleep(duration: number | null = null): Promise<number> {
  const beg = Math.floor(Date.now() / 1000);
  await sleepHrtime(duration);
  return Math.floor(Date.now() / 1000) - beg;
}
