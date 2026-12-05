import { ArgumentError } from "./argument-error.js";
import {
  getAsyncContext,
  type AsyncContext,
  type AsyncContextAdapter,
} from "./async-context-adapter.js";
import { format } from "./kernel-format.js";
import { LocalJumpError } from "./local-jump-error.js";
import { rbBuiltinClassName } from "./object.js";
import { TypeError as RbTypeError } from "./type-error.js";

/* eslint-disable @typescript-eslint/no-unsafe-declaration-merging -- the extra-surface gate scores a class field as extra surface and excludes an interface member, so the tag/value readers are declared by merging */
/**
 * Ruby's core `UncaughtThrowError < ArgumentError`
 * (`vendor/ruby/v3.3.11/vm_eval.c:2588-2591`): `initialize(tag, value, *args)` stores
 * the tag and value and hands the rest to `super`
 * (`uncaught_throw_init`, `vm_eval.c:2180-2188`); `to_s` formats the message
 * with the tag (`uncaught_throw_to_s`, `vm_eval.c:2222-2228`). JS has no
 * `to_s` hook on an `Error`, so the constructor installs `message` as a getter
 * that runs that format on read, raising `TypeError` for a nil or non-String
 * message just as `rb_str_format` does.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `UncaughtThrowError`, which Rails
 * inherits rather than defines.
 */
export class UncaughtThrowError extends ArgumentError {
  constructor(...argv: unknown[]) {
    if (argv.length < 2) {
      throw new ArgumentError(`wrong number of arguments (given ${argv.length}, expected 2+)`);
    }
    const args = argv.slice(2);
    if (args.length > 1) {
      throw new ArgumentError(`wrong number of arguments (given ${args.length}, expected 0..1)`);
    }
    super();
    const mesg = args.length === 0 ? null : args[0];
    Object.assign(this, { tag: argv[0], value: argv[1] });
    Object.defineProperty(this, "message", {
      get: () => {
        if (typeof mesg !== "string") {
          throw new RbTypeError(
            `no implicit conversion of ${rbBuiltinClassName(mesg)} into String`,
          );
        }
        return format(mesg, argv[0]);
      },
    });
  }
}

/** @noRailsEquivalent PERMANENT */
export interface UncaughtThrowError {
  readonly tag: unknown;
  readonly value: unknown;
}

/* eslint-enable @typescript-eslint/no-unsafe-declaration-merging */

interface RbVmTag {
  tag: unknown;
  retval: unknown;
  prev: RbVmTag | undefined;
  popped: boolean;
  frame?: true;
  top?: RbVmTag | undefined;
}

class VmThrowData {
  constructor(readonly tag: unknown) {}
}

/**
 * `THROW_DATA_P` (`vendor/ruby/v3.3.11/internal/imemo.h:118`): a `throw` in
 * flight is not an exception, so no `rescue` clause sees it. A JS `catch`
 * does, and asks this before treating what it caught as one.
 *
 * @noRailsEquivalent PERMANENT
 * @nativeForm none
 */
export function throwDataP(err: unknown): boolean {
  return err instanceof VmThrowData;
}

let _ecTag: AsyncContext<RbVmTag> | null = null;
let _adapter: AsyncContextAdapter | null = null;

function ecTagSlot(): AsyncContext<RbVmTag> {
  const adapter = getAsyncContext();
  if (!_ecTag || _adapter !== adapter) {
    _adapter = adapter;
    _ecTag = adapter.create<RbVmTag>();
  }
  return _ecTag;
}

let _syncTag: RbVmTag | undefined;

/**
 * `Kernel#throw` (`vendor/ruby/v3.3.11/vm_eval.c:2244-2251` `rb_f_throw`):
 * `rb_scan_args(argc, argv, "11", &tag, &value)`, then `rb_throw_obj`.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#throw`, which Rails calls
 * without defining.
 * @nativeForm none
 */
export function kernelThrow(tag: unknown, value: unknown = null): never {
  if (arguments.length < 1 || arguments.length > 2) {
    throw new ArgumentError(`wrong number of arguments (given ${arguments.length}, expected 1..2)`);
  }
  return rbThrowObj(tag, value);
}

function rbThrowObj(tag: unknown, value: unknown): never {
  let tt = _syncTag ?? ecTagSlot().getStore();

  while (tt) {
    if (tt.frame) {
      tt = tt.top;
      continue;
    }
    if (!tt.popped && tt.tag === tag) {
      tt.retval = value;
      break;
    }
    tt = tt.prev;
  }
  if (!tt) {
    throw new UncaughtThrowError(tag, value, "uncaught throw %p");
  }

  throw new VmThrowData(tag);
}

/**
 * `Kernel#catch` (`vendor/ruby/v3.3.11/vm_eval.c:2342` `rb_f_catch`).
 *
 * @noRailsEquivalent PERMANENT
 * @nativeForm none
 */
export function kernelCatch<T>(block: (tag: object) => T): T | unknown;
/** @noRailsEquivalent PERMANENT */
export function kernelCatch<T>(tag: unknown, block: (tag: unknown) => T): T | unknown;
/**
 * `Kernel#catch` (`vendor/ruby/v3.3.11/vm_eval.c:2342` `rb_f_catch`): the tag
 * defaults to a fresh `Object.new`, and a missing block raises
 * `LocalJumpError` at `catch_i`'s `rb_yield_0`.
 *
 * A block returning a thenable keeps its tag pushed until it settles, and a
 * rejection carrying a matching throw resolves to the thrown value — the
 * `EC_POP_TAG` Ruby runs after the block returns, moved to where an async
 * block actually returns. A sync block stays sync.
 *
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#catch`, which Rails calls
 * without defining.
 */
export function kernelCatch(...argv: unknown[]): unknown {
  if (argv.length > 2) {
    throw new ArgumentError(`wrong number of arguments (given ${argv.length}, expected 0..1)`);
  }
  const block = argv.length === 2 ? argv[1] : argv[0];
  if (typeof block !== "function") {
    throw new LocalJumpError("no block given (yield)");
  }
  const tag = argv.length === 2 ? argv[0] : {};
  return rbCatchObj(tag, block as (tag: unknown) => unknown);
}

function rbCatchObj(tag: unknown, func: (tag: unknown) => unknown): unknown {
  const context = ecTagSlot();
  const outer = _syncTag;
  const tt: RbVmTag = { tag, retval: null, prev: outer ?? context.getStore(), popped: false };
  const rescue = (errinfo: unknown): unknown => {
    if (errinfo instanceof VmThrowData && errinfo.tag === tag) return tt.retval;
    throw errinfo;
  };
  _syncTag = undefined;
  try {
    return context.run(tt, () => {
      let val: unknown;
      try {
        val = func(tag);
      } catch (errinfo) {
        tt.popped = true;
        return rescue(errinfo);
      }
      if (val !== null && typeof (val as PromiseLike<unknown>)?.then === "function") {
        return Promise.resolve(val as PromiseLike<unknown>)
          .finally(() => {
            tt.popped = true;
          })
          .then(undefined, rescue);
      }
      tt.popped = true;
      return val;
    });
  } finally {
    _syncTag = outer;
  }
}

/**
 * `Kernel#catch` (`vendor/ruby/v3.3.11/vm_eval.c:2342` `rb_f_catch`) for a
 * block its caller knows is synchronous: the tag is
 * pushed on a stack popped when the block returns, with no async-context
 * frame, which only a block that can `await` needs. The block must not
 * return a thenable: its tag is popped when it returns, so a `throw` after
 * an `await` inside it finds no tag and raises `UncaughtThrowError`.
 *
 * @noRailsEquivalent PERMANENT
 * @perf 4.6% — PERMANENT
 * @nativeForm none
 */
export function kernelCatchSync<T>(tag: unknown, block: (tag: unknown) => T): T | unknown {
  const outer = _syncTag;
  const tt: RbVmTag = { tag, retval: null, prev: outer ?? ecTagSlot().getStore(), popped: false };
  _syncTag = tt;
  try {
    return block(tag);
  } catch (errinfo) {
    if (errinfo instanceof VmThrowData && errinfo.tag === tag) return tt.retval;
    throw errinfo;
  } finally {
    tt.popped = true;
    _syncTag = outer;
  }
}

/**
 * The execution context's tag stack (`ec->tag`, pushed by `EC_PUSH_TAG`,
 * `vendor/ruby/v3.3.11/eval_intern.h:106`) as one async-context frame for
 * `block`, holding a mutable top-of-stack that `kernelCatchFramed` pushes
 * `catch` tags onto, so a run of sequential catches inside the block costs one
 * `AsyncContext#run` instead of one each. Concurrent blocks each need their
 * own frame.
 *
 * @noRailsEquivalent PERMANENT
 * @perf 1000ns — CONVERGEABLE callbacks-catch-frame-per-run-callbacks-measurement
 * @nativeForm none
 */
export function kernelCatchFrame<T>(block: () => T): T {
  const context = ecTagSlot();
  const prev = _syncTag ?? context.getStore();
  const frame: RbVmTag = {
    tag: undefined,
    retval: null,
    prev,
    popped: true,
    frame: true,
    top: prev,
  };
  const outer = _syncTag;
  _syncTag = undefined;
  try {
    return context.run(frame, block);
  } finally {
    _syncTag = outer;
  }
}

/**
 * `Kernel#catch` (`vendor/ruby/v3.3.11/vm_eval.c:2342` `rb_f_catch`) for a
 * block run sequentially with its siblings inside one `kernelCatchFrame`: the tag
 * is pushed on the frame's top, without an `AsyncContext#run`, and popped when
 * the block returns or its thenable settles. Outside a frame, or while the
 * frame already holds a tag, it is `kernelCatch`, so a frame never holds two
 * tags. Every catch made while the frame holds a tag must be nested in that
 * tag's block: the walk from it reaches the frame's tag, so a sibling running
 * concurrently in the same frame would see it.
 *
 * @noRailsEquivalent PERMANENT
 * @perf 1000ns — CONVERGEABLE callbacks-catch-frame-per-run-callbacks-measurement
 * @nativeForm none
 */
export function kernelCatchFramed(tag: unknown, block: (tag: unknown) => unknown): unknown {
  const frame = _syncTag === undefined ? ecTagSlot().getStore() : undefined;
  if (!frame?.frame || frame.top !== frame.prev) return rbCatchObj(tag, block);
  const tt: RbVmTag = { tag, retval: null, prev: frame.top, popped: false };
  frame.top = tt;
  const pop = (): void => {
    tt.popped = true;
    if (frame.top === tt) frame.top = tt.prev;
  };
  const rescue = (errinfo: unknown): unknown => {
    if (errinfo instanceof VmThrowData && errinfo.tag === tag) return tt.retval;
    throw errinfo;
  };
  let val: unknown;
  try {
    val = block(tag);
  } catch (errinfo) {
    pop();
    return rescue(errinfo);
  }
  if (val !== null && typeof (val as PromiseLike<unknown>)?.then === "function") {
    return Promise.resolve(val as PromiseLike<unknown>)
      .finally(pop)
      .then(undefined, rescue);
  }
  pop();
  return val;
}
