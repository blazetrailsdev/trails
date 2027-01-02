/**
 * Ruby's core `Comparable` module (`vendor/ruby/v3.3.11/compar.c:313`
 * `Init_Comparable`) and the `<=>` send its members derive from. JS has no
 * `<=>` and no module to include, so both halves live here: {@link cmp} is the
 * send, and the derived operators are `this`-typed functions a class assigns to
 * itself (docs/porting/modules.md "Module mixins"), which is the settled idiom for a module
 * whose members need a Ruby-shaped receiver rather than a bulk splice.
 *
 * The nullable return is the point: Ruby's `<=>` answers **nil** for an operand
 * it cannot place, and a `cmp` typed `number` silently loses that arm. Every
 * derived operator goes through {@link cmpint}, which turns that nil into
 * `rb_cmperr`'s `ArgumentError`; `equals` is the one that does not raise.
 *
 * @boundary-file: a JS `Date` is compared as epoch millis, since Ruby's
 *  `Time#<=>` (`vendor/ruby/v3.3.11/time.c:3951` `time_cmp`) orders by the instant and
 *  JS `Date` carries no relational operators of its own.
 */

import { ArgumentError } from "./argument-error.js";
import {
  TEMPORAL_METHOD_TABLE,
  rbCheckFuncall,
  rbCTime,
  rbInspect,
  rbObjClass,
  rbObjClassname,
  rbObjRespondTo,
  reopened,
} from "./object.js";
import { kDateP, rbEqual } from "./rb-equal.js";
import { temporalTag, widenPlainDate } from "./temporal-tag.js";
import { rbErrorArity, rbStrCmp } from "./string/support.js";
import { Range } from "./range.js";
import { Thread } from "./thread.js";
import { TypeError } from "./type-error.js";

/**
 * The receiver of the mixin: a class that defines `<=>`, spelled `compareTo`
 * here since `Comparable#==` already claims `equals`.
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` (`vendor/ruby/v3.3.11/compar.c:315`).
 */
export interface Comparable {
  compareTo(other: unknown): number | null;
}

/**
 * The same `<=>` under the other spelling trails gives it: `@blazetrails/date`
 * names `Date#<=>` and `Rational#<=>` `cmp`, ActiveSupport names
 * `TimeWithZone#<=>` `compareTo`. One Ruby method, two TS names.
 * @noRailsEquivalent PERMANENT — the one Ruby `<=>` (`vendor/ruby/v3.3.11/compar.c:315`).
 */
interface CmpSpelling {
  cmp(other: unknown): number | null;
}

/**
 * Ruby's `a <=> b` over the values trails carries: the receiver's own `<=>`
 * when it has one, and otherwise the relational reading `Integer#<=>`,
 * `Float#<=>` and `String#<=>` each define, falling back to the inherited
 * `Object#<=>` (`vendor/ruby/v3.3.11/object.c:1665` `rb_obj_cmp`) for everything else.
 * `nil` for an operand it cannot place, which includes `Float::NAN`, a
 * cross-type operand, and `rb_obj_cmp`'s unequal arm.
 *
 * @boundary: a Temporal value carrying an instant is trails' seat for a Ruby
 * `Time`, whose `<=>` (`vendor/ruby/v3.3.11/time.c:3951` `time_cmp`) orders by that
 * instant, so it is ordered on `epochNanoseconds` — reached through
 * {@link rbObjClassname}'s `Time` arm, which seats that reading, rather than
 * through `@blazetrails/date`, which this package does not depend on. The receiver's
 * own `<=>` still wins, as it does in Ruby. A Temporal value carrying no
 * instant still reaches `rb_obj_cmp`;
 * `calculations.ts`'s `compare` — the one caller that orders those — hands
 * over each side's epoch reading instead, and a pair of plain Temporal values
 * of the same shape is ordered by that shape's own `compare`, after a
 * `PlainDate` is widened to its `PlainDateTime`: Ruby's `cmp_dd`
 * (`date_core.c:6707-6761`) places a day against an instant on the same axis,
 * which is what makes `Date.new(2002,3,19) == DateTime.new(2002,3,19, 0,0,0)`
 * true.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` — the `<=>` send it is defined over
 * (`vendor/ruby/v3.3.11/compar.c:315`), which Rails inherits rather than defines.
 * @perf 2x — PERMANENT
 */
export function cmp(a: unknown, b: unknown): number | null {
  if (typeof a === "number" && typeof b === "number") {
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === "string" && typeof b === "string") return rbStrCmp(a, b);
  if (a === null || a === undefined) {
    return b === null || b === undefined ? 0 : null;
  }
  if (b === null || b === undefined) {
    if (isComparable(a)) return a.compareTo(b) ?? null;
    if (isCmpSpelling(a)) return a.cmp(b) ?? null;
    return null;
  }
  // `time_cmp`'s `rb_invcmp` arm (vendor/ruby/v3.3.11/time.c:3951): `-(other <=> time)`.
  if (a instanceof Date && !(b instanceof Date) && isComparable(b)) {
    const c = b.compareTo(a);
    return c == null ? null : -c;
  }
  // boundary: Date endpoints are compared as epoch millis.
  if (a instanceof Date) a = a.getTime();
  if (b instanceof Date) b = b.getTime();
  if (a instanceof Number) a = a.valueOf();
  if (b instanceof Number) b = b.valueOf();
  if (isComparable(a)) return a.compareTo(b) ?? null;
  if (isCmpSpelling(a)) return a.cmp(b) ?? null;
  if (isCompareSpelling(a)) {
    const result: unknown = a.compare(b);
    /** @inventedArm if — PERMANENT */
    if (result instanceof Promise) {
      throw new TypeError("<=> answered a promise: await the receiver's compare", {
        cause: new Thread(() => result),
      });
    }
    return (result as number | null | undefined) ?? null;
  }
  const time = typeof a === "object" && rbObjClass(a) === reopened(rbCTime);
  if (time && rbObjClass(b) === reopened(rbCTime)) {
    const x = (a as { epochNanoseconds?: bigint }).epochNanoseconds;
    const y = (b as { epochNanoseconds?: bigint }).epochNanoseconds;
    if (x !== undefined && y !== undefined) return x < y ? -1 : x > y ? 1 : 0;
  }
  // `time_cmp`'s `rb_invcmp` arm (vendor/ruby/v3.3.11/time.c:3951) for a non-Time `other`.
  if (time && rbObjClass(b) !== reopened(rbCTime) && (isComparable(b) || isCmpSpelling(b))) {
    const c = isComparable(b) ? b.compareTo(a) : b.cmp(a);
    return c == null ? null : -c;
  }
  const seat = kTemporalDateP(a) ? TEMPORAL_METHOD_TABLE[temporalTag(a)!].cmp : undefined;
  if (seat !== undefined && temporalTag(a) !== temporalTag(b)) {
    return (seat as (self: unknown, other: unknown) => number | null)(a, b);
  }
  if (kTemporalDateP(a) && (typeof b === "number" || typeof b === "bigint")) {
    const ajd = mAjd(a);
    const n = Number(b);
    if (Number.isNaN(n)) return null;
    return ajd < n ? -1 : ajd > n ? 1 : 0;
  }
  if (temporalTag(a) !== null && temporalTag(b) === null) {
    if (kDateP(a) && kDateP(b) && isCmpSpelling(b)) {
      const c = b.cmp(a);
      return c == null ? null : c === 0 ? 0 : -c;
    }
  }
  if (temporalTag(a) !== null && temporalTag(b) !== null) {
    const x = widenPlainDate(a);
    const y = widenPlainDate(b);
    if (temporalTag(x) === temporalTag(y)) {
      return (
        x as { constructor: { compare(l: unknown, r: unknown): number } }
      ).constructor.compare(x, y);
    }
  }
  if (typeof a === "number" || typeof a === "bigint") {
    /* `rb_int_cmp` (`vendor/ruby/v3.3.11/numeric.c:4696`) and `flo_cmp`
       (`vendor/ruby/v3.3.11/numeric.c:1700`) answer nil for a non-Numeric, and for NaN. */
    if (Number.isNaN(a)) return null;
    if (typeof b !== "number" && typeof b !== "bigint") {
      if (typeof a === "number" && !Number.isFinite(a)) {
        const i = kTemporalDateP(b) ? false : rbCheckFuncall(b, "isInfinite");
        if (i !== undefined) {
          if (i != null && i !== false) {
            const j = rbCmpint(i as number, a, b);
            return a > 0 ? (j > 0 ? 0 : 1) : j < 0 ? 0 : -1;
          }
          return a > 0 ? 1 : -1;
        }
      }
      return rbNumCoerceCmp(a, b);
    }
    if (Number.isNaN(b)) return null;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === "symbol") {
    /* `sym_cmp` (`vendor/ruby/v3.3.11/string.c:11787`). */
    if (typeof b !== "symbol") return null;
    return rbStrCmp(a.description!, b.description!);
  }
  if (typeof a === "string" || a instanceof Uint8Array) {
    /* `rb_str_cmp_m` (`vendor/ruby/v3.3.11/string.c:3803`): `rb_check_string_type`
       converts an operand answering `to_str`, and anything else goes to
       `rb_invcmp` (`compar.c:43`), the negated reverse `<=>`. */
    const s =
      typeof b === "string" || b instanceof Uint8Array
        ? b
        : rbObjRespondTo(b, "toStr")
          ? (b as { toStr(): string }).toStr()
          : null;
    if (s === null) {
      const inv = cmp(b, a);
      return inv === null ? null : -inv;
    }
    return rbStrCmp(a, s);
  }
  if (Array.isArray(a)) {
    /* `rb_ary_cmp` (`vendor/ruby/v3.3.11/array.c:5303`) and its `recursive_cmp`
       (`:5252`): the first element pair whose `<=>` is not `0` decides, a nil
       one included, and a common prefix is ordered by length. */
    if (!Array.isArray(b)) return null;
    if (a === b) return 0;
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) {
      const v = cmp(a[i], b[i]);
      if (v !== 0) return v;
    }
    const d = a.length - b.length;
    if (d === 0) return 0;
    if (d > 0) return 1;
    return -1;
  }
  return rbObjCmp(a, b);
}

/**
 * `rb_obj_cmp` (`vendor/ruby/v3.3.11/object.c:1665`), the `<=>` every object
 * inherits and a `compare` that calls `super` reaches: `0` for an `==` operand
 * and nil otherwise, rather than JS relational coercion, which orders `false`
 * before `true` where Ruby answers nil.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbObjCmp(a: unknown, b: unknown): number | null {
  const result: unknown = rbEqual(a, b);
  /** @inventedArm if — PERMANENT */
  if (result instanceof Promise) {
    throw new TypeError("== answered a promise for the receiver of <=>: await its equals", {
      cause: new Thread(() => result),
    });
  }
  return result ? 0 : null;
}

/**
 * `rb_num_coerce_cmp` (`vendor/ruby/v3.3.11/numeric.c:484`) over `do_coerce`
 * (`:455`): an operand answering `coerce` is sent it, and the pair it returns is
 * compared.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbNumCoerceCmp(x: unknown, y: unknown): number | null {
  if (!rbObjRespondTo(y, "coerce")) return null;
  const ary = (y as { coerce(x: unknown): unknown }).coerce(x);
  if (ary === null || ary === undefined) return null;
  if (!Array.isArray(ary) || ary.length !== 2) {
    throw new TypeError("coerce must return [x, y]");
  }
  return cmp(ary[0], ary[1]);
}

function kTemporalDateP(value: unknown): boolean {
  const tag = temporalTag(value);
  return tag === "Temporal.PlainDate" || tag === "Temporal.PlainDateTime";
}

function mAjd(value: unknown): number {
  const v = value as {
    year: number;
    month: number;
    day: number;
    hour?: number;
    minute?: number;
    second?: number;
    millisecond?: number;
    microsecond?: number;
    nanosecond?: number;
  };
  const y = v.month <= 2 ? v.year - 1 : v.year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (v.month + (v.month > 2 ? -3 : 9)) + 2) / 5) + v.day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  const epochDays = era * 146097 + doe - 719468;
  const seconds =
    (v.hour ?? 0) * 3600 +
    (v.minute ?? 0) * 60 +
    (v.second ?? 0) +
    (v.millisecond ?? 0) / 1e3 +
    (v.microsecond ?? 0) / 1e6 +
    (v.nanosecond ?? 0) / 1e9;
  return epochDays + 2440587.5 + seconds / 86400;
}

function isComparable(value: unknown): value is Comparable {
  return typeof (value as { compareTo?: unknown }).compareTo === "function";
}

function isCompareSpelling(value: unknown): value is { compare(other: unknown): unknown } {
  return (
    typeof value === "object" &&
    !(value instanceof Uint8Array) &&
    typeof (value as { compare?: unknown }).compare === "function"
  );
}

function isCmpSpelling(value: unknown): value is CmpSpelling {
  return typeof (value as { cmp?: unknown }).cmp === "function";
}

/**
 * Ruby's `rb_cmperr` (`vendor/ruby/v3.3.11/compar.c:28`), which names the operand by
 * `inspect` for a special constant or a Float and by `rb_obj_class` otherwise. */
function rbCmperr(x: unknown, y: unknown): never {
  const classname = specialConstP(y) ? rbInspect(y) : rbObjClassname(y);
  throw new ArgumentError(`comparison of ${rbObjClassname(x)} with ${classname} failed`);
}

/**
 * `SPECIAL_CONST_P` (`vendor/ruby/v3.3.11/include/ruby/internal/special_consts.h`) plus
 * `rb_cmperr`'s `BUILTIN_TYPE(y) == T_FLOAT` arm: nil, true, false, a Symbol, a
 * Float, and a Fixnum — an Integer up to `RUBY_FIXNUM_MAX`
 * (`vendor/ruby/v3.3.11/include/ruby/internal/arithmetic/fixnum.h:55`, `LONG_MAX / 2`).
 * A Bignum is a heap object, so `rb_cmperr` names it by class.
 */
function specialConstP(y: unknown): boolean {
  if (typeof y === "bigint") return y <= 4611686018427387903n && y >= -4611686018427387904n;
  if (y === null || y === undefined) return true;
  return typeof y === "boolean" || typeof y === "number" || typeof y === "symbol";
}

/**
 * Ruby's `rb_cmpint` (`vendor/ruby/v3.3.11/bignum.c:2959`), which turns a `<=>` result
 * into a C int and sends a `nil` one to `rb_cmperr` — the free-function form
 * `Array#max` reaches through `OPTIMIZED_CMP`, where {@link cmpint} is the
 * `Comparable` method form.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `rb_cmpint` (`vendor/ruby/v3.3.11/bignum.c:2959`).
 */
export function rbCmpint(val: number | null | undefined, a: unknown, b: unknown): number {
  if (val === null || val === undefined) rbCmperr(a, b);
  if (val > 0) return 1;
  if (val < 0) return -1;
  return 0;
}

/**
 * Ruby's `cmpint` (`vendor/ruby/v3.3.11/compar.c:91`), the one body every operator
 * below is derived from: a `nil` `<=>` is an `ArgumentError`, not a `false`.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` `cmpint` (`vendor/ruby/v3.3.11/compar.c:91`).
 */
export function cmpint(this: Comparable, other: unknown): number {
  return rbCmpint(cmp(this, other), this, other);
}

/**
 * Ruby `Comparable#<` (`vendor/ruby/v3.3.11/compar.c:133` `cmp_lt`).
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` `cmp_lt` (`vendor/ruby/v3.3.11/compar.c:133`).
 */
export function lessThan(this: Comparable, other: unknown): boolean {
  return cmpint.call(this, other) < 0;
}

/**
 * Ruby `Comparable#<=` (`vendor/ruby/v3.3.11/compar.c:147` `cmp_le`).
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` `cmp_le` (`vendor/ruby/v3.3.11/compar.c:147`).
 */
export function lessThanOrEqual(this: Comparable, other: unknown): boolean {
  return cmpint.call(this, other) <= 0;
}

/**
 * Ruby `Comparable#>` (`vendor/ruby/v3.3.11/compar.c:105` `cmp_gt`).
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` `cmp_gt` (`vendor/ruby/v3.3.11/compar.c:105`).
 */
export function greaterThan(this: Comparable, other: unknown): boolean {
  return cmpint.call(this, other) > 0;
}

/**
 * Ruby `Comparable#>=` (`vendor/ruby/v3.3.11/compar.c:119` `cmp_ge`).
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` `cmp_ge` (`vendor/ruby/v3.3.11/compar.c:119`).
 */
export function greaterThanOrEqual(this: Comparable, other: unknown): boolean {
  return cmpint.call(this, other) >= 0;
}

/**
 * Ruby `Comparable#==` (`vendor/ruby/v3.3.11/compar.c:79` `cmp_equal`), the one derived
 * operator that does NOT raise: a `nil` `<=>` is `false`, and an identical
 * object is `true` before `<=>` is sent at all.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` `cmp_equal` (`vendor/ruby/v3.3.11/compar.c:79`).
 */
export function equals(this: Comparable, other: unknown): boolean {
  if ((this as unknown) === other) return true;
  const c = this.compareTo(other);
  if (c === null || c === undefined) return false;
  return c === 0;
}

/**
 * Ruby `Comparable#between?` (`vendor/ruby/v3.3.11/compar.c:168` `cmp_between`), which
 * is `cmpint` on both ends and so raises for an operand `<=>` cannot place.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` `cmp_between` (`vendor/ruby/v3.3.11/compar.c:168`).
 */
export function isBetween(this: Comparable, min: unknown, max: unknown): boolean {
  return cmpint.call(this, min) >= 0 && cmpint.call(this, max) <= 0;
}

/**
 * Ruby `Comparable#clamp` (`vendor/ruby/v3.3.11/compar.c:222` `cmp_clamp`): the
 * two-argument form, or one `Range` whose exclusive end raises.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` `cmp_clamp` (`vendor/ruby/v3.3.11/compar.c:222`).
 */
export function clamp(this: Comparable | number | bigint | string, ...argv: unknown[]): unknown {
  if (argv.length < 1 || argv.length > 2) rbErrorArity(argv.length, 1, 2);
  let min = argv[0] ?? null;
  let max = argv[1] ?? null;
  if (argv.length === 1) {
    const range = min;
    if (!(range instanceof Range)) {
      throw new TypeError(`wrong argument type ${rbObjClassname(range)} (expected Range)`);
    }
    min = range.begin;
    max = range.end;
    if (max !== null) {
      if (range.excludeEnd) throw new ArgumentError("cannot clamp with an exclusive range");
    }
  }
  if (min !== null && max !== null && rbCmpint(cmp(min, max), min, max) > 0) {
    throw new ArgumentError("min argument must be less than or equal to max argument");
  }

  if (min !== null) {
    const c = cmpint.call(this as Comparable, min);
    if (c === 0) return this;
    if (c < 0) return min;
  }
  if (max !== null) {
    const c = cmpint.call(this as Comparable, max);
    if (c > 0) return max;
  }
  return this;
}

/**
 * Ruby's core `Comparable` module (`vendor/ruby/v3.3.11/compar.c:313-330`
 * `Init_Comparable`), a plain-object module a class takes with
 * `include(Klass, Comparable)`. Seated as `rb_mComparable`.
 * @noRailsEquivalent PERMANENT — Ruby core `Comparable` (`vendor/ruby/v3.3.11/compar.c:315`).
 */
export const Comparable = {
  equals,
  greaterThan,
  greaterThanOrEqual,
  lessThan,
  lessThanOrEqual,
  isBetween,
  clamp,
};

/**
 * Ruby `Array#max` (`vendor/ruby/v3.3.11/array.c:5848` `rb_ary_max`), the
 * no-argument arms. Without a block: `nil` for an empty array, and otherwise
 * the first element carried through `ary_max_generic`
 * (`vendor/ruby/v3.3.11/array.c:5719`). MRI's `CMP_OPTIMIZABLE` fast paths for a
 * Fixnum / String / Float first element are omitted — each one falls back to
 * `ary_max_generic` the moment an element is not of that type, so they change
 * speed, not the answer. With a block: the element the block's `<=>` answer
 * ranks highest, the first of any tie (`vendor/ruby/v3.3.11/array.c:5859-5866`).
 *
 * It lives beside {@link rbCmpint} rather than in an `array.ts` because that is
 * the whole of it: `ary_max_generic` is `rb_cmpint(rb_cmp(vmax, v), vmax, v)`,
 * so a `nil` reaching the comparison is an `ArgumentError`, not a skipped
 * element.
 *
 * @nativeForm `xs.length === 0 ? null : Math.max(...xs)` kinds=array elements=number enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Array#max` (`vendor/ruby/v3.3.11/array.c:5848`).
 */
export function max<T>(ary: readonly T[], block?: (a: T, b: T) => number | null): T | null {
  const n = ary.length;
  if (block) {
    let result: T | null = null;
    for (let i = 0; i < ary.length; i++) {
      const v = ary[i];
      if (i === 0 || rbCmpint(block(v, result as T), v, result) > 0) {
        result = v;
      }
    }
    return result;
  }
  if (n === 0) return null;
  const result = ary[0];
  if (n > 1) return aryMaxGeneric(ary, 1, result);
  return result;
}

/**
 * Ruby `Array#min` (`vendor/ruby/v3.3.11/array.c:6016` `rb_ary_min`), the no-argument,
 * no-block arm — {@link max}'s mirror, carried through `ary_min_generic`
 * (`vendor/ruby/v3.3.11/array.c:5888`), with the same `CMP_OPTIMIZABLE` fast paths
 * omitted.
 *
 * @nativeForm `xs.length === 0 ? null : Math.min(...xs)` kinds=array elements=number enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Array#min` (`vendor/ruby/v3.3.11/array.c:6016`).
 */
export function min<T>(ary: readonly T[]): T | null {
  const n = ary.length;
  if (n === 0) return null;
  const result = ary[0];
  if (n > 1) return aryMinGeneric(ary, 1, result);
  return result;
}

function aryMinGeneric<T>(ary: readonly T[], i: number, vmin: T): T {
  for (; i < ary.length; ++i) {
    const v = ary[i];
    if (rbCmpint(cmp(vmin, v), vmin, v) > 0) {
      vmin = v;
    }
  }
  return vmin;
}

function aryMaxGeneric<T>(ary: readonly T[], i: number, vmax: T): T {
  for (; i < ary.length; ++i) {
    const v = ary[i];
    if (rbCmpint(cmp(vmax, v), vmax, v) < 0) {
      vmax = v;
    }
  }
  return vmax;
}
