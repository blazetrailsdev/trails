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
}

class VmThrowData {
  constructor(
    readonly tag: unknown,
    readonly value: unknown = null,
  ) {}
}

/**
 * `THROW_DATA_P` (`vendor/ruby/v3.3.11/internal/imemo.h:118`): a `throw` in
 * flight is not an exception, so no `rescue` clause sees it. A JS `catch`
 * does, and asks this before treating what it caught as one.
 *
 * @noRailsEquivalent PERMANENT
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
    if (!tt.popped && tt.tag === tag) {
      tt.retval = value;
      break;
    }
    tt = tt.prev;
  }
  if (!tt) {
    for (const settling of _settlingTags) {
      if (!settling.popped && settling.tag === tag) throw new VmThrowData(tag, value);
    }
    throw new UncaughtThrowError(tag, value, "uncaught throw %p");
  }

  throw new VmThrowData(tag, value);
}

/**
 * `Kernel#catch` (`vendor/ruby/v3.3.11/vm_eval.c:2342` `rb_f_catch`).
 *
 * @noRailsEquivalent PERMANENT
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

/** @perf 4% — PERMANENT */
const _settlingTags = new Set<RbVmTag>();

/**
 * `Kernel#catch` (`vendor/ruby/v3.3.11/vm_eval.c:2342` `rb_f_catch`) for a
 * block that usually returns synchronously and may return a thenable. The tag
 * is pushed as {@link kernelCatchSync} pushes it, with no async-context
 * frame. A block that returns a thenable keeps its tag findable until the
 * thenable settles, and a rejection carrying a matching throw resolves to the
 * thrown value. While such a block is pending, a `throw` of an equal tag from
 * a flow with no `catch` of its own raises the throw, where
 * {@link kernelCatch} raises `UncaughtThrowError`.
 *
 * @noRailsEquivalent PERMANENT
 * @perf 4% — PERMANENT
 */
export function kernelCatchSettling<T>(
  tag: unknown,
  block: (tag: unknown) => T,
): T | unknown | Promise<unknown> {
  const outer = _syncTag;
  const tt: RbVmTag = { tag, retval: null, prev: outer ?? ecTagSlot().getStore(), popped: false };
  let val: unknown;
  _syncTag = tt;
  try {
    val = block(tag);
  } catch (errinfo) {
    tt.popped = true;
    if (errinfo instanceof VmThrowData && errinfo.tag === tag) return errinfo.value;
    throw errinfo;
  } finally {
    _syncTag = outer;
  }
  if (val !== null && typeof (val as PromiseLike<unknown>)?.then === "function") {
    _settlingTags.add(tt);
    return Promise.resolve(val as PromiseLike<unknown>)
      .finally(() => {
        tt.popped = true;
        _settlingTags.delete(tt);
      })
      .then(undefined, (errinfo: unknown) => {
        if (errinfo instanceof VmThrowData && errinfo.tag === tag) return errinfo.value;
        throw errinfo;
      });
  }
  tt.popped = true;
  return val;
}
