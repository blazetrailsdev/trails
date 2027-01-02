import { classpaths, TopLevel } from "./classpath.js";
/**
 * Ruby's core `Range` class (`vendor/ruby/v3.3.11/range.c:31`), which Rails'
 * `core_ext/range/*` files reopen. Those Rails files are ported one-for-one
 * under `activesupport/lib/core-ext/range/`, and reopen this class the way
 * Ruby reopens `Range`.
 *
 * @boundary-file: ordering goes through `comparable.ts`'s `cmp`, which coerces
 *   `Date` ↔ epoch number since Rails' `Range#cover?` accepts any
 *   `<=>`-comparable value. Temporal-typed ranges live elsewhere.
 */

import { ArgumentError } from "./argument-error.js";
import { cmp, rbCmpint } from "./comparable.js";
import { succ } from "./string/succ.js";
import { rbEql, rbEqual } from "./rb-equal.js";
import { rbHash } from "./rb-hash.js";
import { NameError } from "./name-error.js";
import { NoMethodError } from "./no-method-error.js";
import { FrozenError } from "./frozen-error.js";
import {
  RObject,
  rbCheckFuncall,
  rbInspect,
  rbIvarGet,
  rbIvarSet,
  rbObjClassname,
  rbObjRespondTo,
  rtest,
} from "./object.js";
import {
  numericMul,
  numericPlus,
  rbDbl2num,
  rbFloatTypeP,
  rbIntegerTypeP,
  rbNum2dbl,
  rubyFloatStep,
  rubyNumIntervalStepSize,
} from "./numeric.js";
import { ArithmeticSequence, Enumerator } from "./enumerator.js";
import { rbCNumeric } from "./numeric-class.js";
import { Thread } from "./thread.js";
import { TypeError as RbTypeError } from "./type-error.js";

const inspectRecursing = new Set<object>();

/** `INT_MAX`, the value `r_less` answers for a nil `<=>` (`vendor/ruby/v3.3.11/range.c:204`). */
const INT_MAX = 2147483647;

/**
 * `vendor/ruby/v3.3.11/range.c:199` `r_less` — the comparison every endpoint check
 * below makes. It is `a <=> b` ({@link cmp}) with one extra arm: an
 * incomparable pair, whose `<=>` is nil, answers `INT_MAX` and so sorts as
 * "greater" rather than raising.
 */
function rLess(a: unknown, b: unknown): number {
  const r = cmp(a, b);
  if (r === null) return INT_MAX;
  return r;
}

/**
 * `vendor/ruby/v3.3.11/range.c:369` `check_step_domain`. The comparison goes through
 * `rb_cmpint` (`vendor/ruby/v3.3.11/bignum.c:2959`), NOT through {@link rLess}: a step
 * that cannot be placed against 0 — `Float::NAN` — has a nil `<=>`, and
 * `rb_cmpint` raises `ArgumentError` for it where `r_less` would answer
 * `INT_MAX` and let it through. MRI: `(1..5).step(Float::NAN)` raises
 * `comparison of Float with 0 failed`.
 */
function checkStepDomain(step: number): void {
  const c = rbCmpint(cmp(step, 0), step, 0);
  if (c < 0) throw new ArgumentError("step can't be negative");
  if (c === 0) throw new ArgumentError("step can't be 0");
}

/**
 * `rb_funcall(v, id_succ, 0, 0)` as `range_step` and `range_each` reach it
 * (`vendor/ruby/v3.3.11/range.c:556`). Ruby dispatches `succ` on the object; JS has no
 * such method on the built-ins a Range is built over, so the discrete types
 * trails ranges actually carry are spelled out. `Date#succ` is +1 day
 * (`vendor/ruby/v3.3.11/ext/date/date_core.c` `d_lite_next`).
 */
function objSucc<T>(v: T): T {
  if (typeof v === "string") return succ(v) as T;
  if (typeof v === "number") return (v + 1) as T;
  if (rbObjRespondTo(v, "succ")) return (v as { succ(): T }).succ();
  return (v as { add(d: { days: number }): T }).add({ days: 1 });
}

/**
 * `discrete_object_p` (`vendor/ruby/v3.3.11/range.c:346`), over the types
 * {@link objSucc} steps. `range_step` and `range_each` ask it before they yield.
 */
function discreteObjectP(obj: unknown): boolean {
  return typeof obj === "string" || rbObjRespondTo(obj, "succ") || rbObjRespondTo(obj, "add");
}

type MixedBound<T> = number | bigint extends T ? number | bigint | null : never;

/**
 * Ruby's core `Range`. Only the members Rails' reopenings and the framework
 * call are defined; `begin`, `end` and `exclude_end?` are the three readers
 * every one of them reads off the receiver.
 *
 * `vendor/ruby/v3.3.11/range.c:31` — `rb_cRange`.
 *
 * @noRailsEquivalent PERMANENT — `Range` is a core Ruby class, not a Rails
 * declaration, so no Rails file declares it; the Rails-declared `Range`
 * classes (`Arel::Nodes::Range`, PG `OID::Range`) are unrelated node/type
 * classes.
 */
export class Range<T = unknown> {
  /**
   * @noRailsEquivalent PERMANENT — core Ruby `Range#begin`
   * (`vendor/ruby/v3.3.11/range.c:1178` `range_begin`). No Rails file declares it, so
   * `parity:api:extra` has no Ruby name to credit it against.
   */
  declare readonly begin: T | null;
  /** Core Ruby `Range#end` (`vendor/ruby/v3.3.11/range.c:1195` `range_end`).
   * @noRailsEquivalent PERMANENT */
  declare readonly end: T | null;
  /**
   * @noRailsEquivalent PERMANENT — core Ruby `Range#exclude_end?`
   * (`vendor/ruby/v3.3.11/range.c:133` `range_exclude_end_p`). No Rails file declares
   * it, so `parity:api:extra` has no Ruby name to credit it against.
   */
  declare readonly excludeEnd: boolean;

  constructor(begin: T | null, end: T | null, excludeEnd?: boolean);
  constructor(begin: MixedBound<T>, end: MixedBound<T>, excludeEnd?: boolean);
  /** `range_initialize` (`vendor/ruby/v3.3.11/range.c:101`). */
  constructor(begin: unknown, end: unknown, excludeEnd: boolean = false) {
    rangeInit(this, begin, end, rtest(excludeEnd));
  }

  /**
   * @noRailsEquivalent PERMANENT — core Ruby `Range#size`
   * (`vendor/ruby/v3.3.11/range.c:836` `range_size`), over
   * `ruby_num_interval_step_size` (`numeric.c:2798`) with a step of 1.
   */
  size(): number | bigint | null {
    const b = this.begin;
    const e = this.end;
    if (typeof b === "number" || typeof b === "bigint" || b instanceof rbCNumeric) {
      if (typeof e === "number" || typeof e === "bigint" || e instanceof rbCNumeric) {
        return rubyNumIntervalStepSize(b, e, 1, this.excludeEnd);
      }
      if (e === null) return Infinity;
    } else if (b === null) {
      if (typeof e === "number" || typeof e === "bigint" || e instanceof rbCNumeric)
        return Infinity;
    }
    return null;
  }

  /** Raises before any other check on a beginless range, as Ruby does
   *  (`vendor/ruby/v3.3.11/range.c:1243` `range_first`). */
  first(): T {
    if (this.begin === null) {
      throw new RangeError("cannot get the first element of beginless range");
    }
    return this.begin;
  }

  /** `vendor/ruby/v3.3.11/range.c:1349` `range_last`, its no-argument arm. */
  last(): T {
    if (this.end === null) {
      throw new RangeError("cannot get the last element of endless range");
    }
    return this.end;
  }

  /**
   * @noRailsEquivalent PERMANENT — core Ruby `Range#min` (`vendor/ruby/v3.3.11/range.c:1450`
   * `range_min`, its no-block, no-argument arm), read by `length.rb:18`. No
   * Rails file declares it, so `parity:api:extra` has no Ruby name to credit it
   * against.
   */
  min(): T | null {
    if (this.begin === null) {
      throw new RangeError("cannot get the minimum of beginless range");
    }
    const b = this.begin;
    const e = this.end;
    const c = e === null ? -1 : rbCmpint(cmp(b, e), b, e);

    if (c > 0 || (c === 0 && this.excludeEnd)) return null;
    return b;
  }

  /**
   * @noRailsEquivalent PERMANENT — core Ruby `Range#max` (`vendor/ruby/v3.3.11/range.c:1558`
   * `range_max`, its no-block, no-argument arm, whose `rb_call_super` is
   * `Enumerable#max`'s `max_i` walk over `each`, `vendor/ruby/v3.3.11/enum.c:2442`), read by
   * `compare_range.rb:24,50`. No Rails file declares it, so `parity:api:extra`
   * has no Ruby name to credit it against.
   */
  max(): T | null {
    const e = this.end;
    const nm = typeof e === "number" || typeof e === "bigint" || e instanceof rbCNumeric;

    if (e === null) {
      throw new RangeError("cannot get the maximum of endless range");
    }

    const b = this.begin;

    if (this.excludeEnd && !nm) {
      if (b === null) {
        throw new RangeError(
          "cannot get the maximum of beginless range with custom comparison method",
        );
      }
      let max: T | null = null;
      for (const i of this.each()) {
        if (max === null || rbCmpint(cmp(i, max), i, max) > 0) max = i;
      }
      return max;
    } else {
      const c = b === null ? -1 : rbCmpint(cmp(b, e), b, e);

      if (c > 0) return null;
      if (this.excludeEnd) {
        if (!Number.isInteger(e) && typeof e !== "bigint") {
          throw new TypeError("cannot exclude non Integer end value");
        }
        if (c === 0) return null;
        if (!Number.isInteger(b) && typeof b !== "bigint") {
          throw new TypeError("cannot exclude end value with non Integer begin value");
        }
        return (typeof e === "bigint" ? e - 1n : (e as number) - 1) as T;
      }
      return e;
    }
  }

  /**
   * @noRailsEquivalent PERMANENT — core Ruby `Range#to_s` (`vendor/ruby/v3.3.11/range.c:1782`), the fallback
   * `conversions.rb:55` and `json.rb:160` reach. No Rails file declares it.
   */
  toS(): string {
    const begin = this.begin !== null ? String(this.begin) : "";
    const end = this.end !== null ? String(this.end) : "";
    return `${begin}${this.excludeEnd ? "..." : ".."}${end}`;
  }

  /**
   * @noRailsEquivalent PERMANENT — core Ruby `Range#inspect` (`vendor/ruby/v3.3.11/range.c:1841`
   * `range_inspect`, over `inspect_range`, `:1796-1816`).
   */
  inspect(): string {
    if (inspectRecursing.has(this)) return this.excludeEnd ? "(... ... ...)" : "(... .. ...)";
    inspectRecursing.add(this);
    try {
      let str = this.begin !== null || this.end === null ? rbInspect(this.begin) : "";
      str += this.excludeEnd ? "..." : "..";
      if (this.begin === null || this.end !== null) str += rbInspect(this.end);
      return str;
    } finally {
      inspectRecursing.delete(this);
    }
  }

  /**
   * Endpoint comparison: true when the range covers the value, or every
   * element of the given Range.
   *
   * @noRailsEquivalent PERMANENT — core Ruby `Range#cover?` (`vendor/ruby/v3.3.11/range.c:2107`), the method
   * `clusivity.rb:40-50` selects between. No Rails file declares it.
   */
  cover(value: T | Range<T>): boolean {
    if (value instanceof Range) return _rCoverRangeP(this, this.begin, this.end, value);
    return _rCoverP(this, this.begin, this.end, value);
  }

  /**
   * For a String range, membership in the `succ`-enumerated sequence from
   * `begin` to `end`, NOT a plain lexicographic cover. Ruby enumerates string
   * ranges by `String#succ` (`vendor/ruby/v3.3.11/range.c:1960`
   * `range_include_internal` → `vendor/ruby/v3.3.11/string.c:5042` `rb_str_upto_each`),
   * so a value is a member only if it is actually
   * *reachable* by repeatedly applying `succ` to `begin` before passing `end`.
   * This mirrors that enumeration faithfully: `("a".."bbb").include?("z")` is
   * true (`"z"` is produced before the length guard trips), and
   * `("a".."bbb").include?("a1")` is false (`succ` mixes no character classes,
   * so `"a1"` is never produced) — unlike a `(length, lex)` window, which
   * would wrongly admit `"a1"`.
   *
   * Beginless/endless string ranges have no enumerable sequence; Ruby raises
   * `TypeError: cannot determine inclusion in beginless/endless ranges`
   * (`vendor/ruby/v3.3.11/range.c:1960` `range_include_internal`), so this throws to match rather than
   * inventing an answer Ruby never produces.
   */
  isInclude(value: T): boolean {
    if (typeof this.begin !== "string" && typeof this.end !== "string") {
      return _rCoverP(this, this.begin, this.end, value);
    }

    const { begin, end, excludeEnd } = this as Range<string>;

    if (begin === null || end === null) {
      throw new TypeError("cannot determine inclusion in beginless/endless ranges");
    }

    /* Faithful `vendor/ruby/v3.3.11/string.c:5042` `rb_str_upto_each`: enumerate
       begin..end via succ, stopping at `end.succ`, when the exclusive end is
       reached, or when the current string grows past `end`'s length (succ is
       non-decreasing in length). */
    const n = rLess(begin, end);
    if (n > 0 || (excludeEnd && n === 0)) return false;
    const afterEnd = succ(end);
    let current = begin;
    let guard = 0;
    while (current !== afterEnd) {
      let next: string | null = null;
      if (excludeEnd || current !== end) next = succ(current);
      if (current === value) return true;
      if (next === null) break;
      current = next;
      if (excludeEnd && current === end) break;
      if (current.length > end.length || current.length === 0) break;
      /* The length guard above bounds enumeration to strings no longer than
         `end`, so this only trips for spans wider than ~26^5.
         `vendor/ruby/v3.3.11/string.c:5042` would keep iterating (slow but correct);
         throw rather than return a wrong `false`. */
      if (++guard > 5_000_000) {
        throw new RangeError("string range too large to enumerate for include?");
      }
    }
    return false;
  }

  /** `vendor/ruby/v3.3.11/range.c:1889` `range_eqq`. */
  caseEquals(value: T): boolean {
    return _rCoverP(this, this.begin, this.end, value);
  }

  /**
   * Ruby `Range#==` (`vendor/ruby/v3.3.11/range.c:183` `range_eq`): another Range whose `begin`, `end`
   * and `exclude_end?` are each `==`. Two separately-built `1..5` are equal in
   * Ruby, where JS `===` sees two distinct objects.
   */
  equals(other: unknown): boolean {
    if (this === other) return true;
    if (!(other instanceof Range)) return false;
    const begin: unknown = rbEqual(this.begin, other.begin);
    /** @inventedArm if — PERMANENT */
    if (begin instanceof Promise) {
      throw new RbTypeError("== answered a promise for the begin of a Range: await its equals", {
        cause: new Thread(() => begin),
      });
    }
    if (!begin) return false;
    const end: unknown = rbEqual(this.end, other.end);
    /** @inventedArm if — PERMANENT */
    if (end instanceof Promise) {
      throw new RbTypeError("== answered a promise for the end of a Range: await its equals", {
        cause: new Thread(() => end),
      });
    }
    if (!end) return false;
    return this.excludeEnd === other.excludeEnd;
  }

  /**
   * `Range#eql?` (`vendor/ruby/v3.3.11/range.c:251` `range_eql`, over
   * `recursive_eql`): {@link equals} with each end compared by `eql?`, so
   * `1..2` is `==` to `1.0..2.0` and not `eql?` to it.
   *
   * @noRailsEquivalent PERMANENT
   */
  eql(other: unknown): boolean {
    if (this === other) return true;
    if (!(other instanceof Range)) return false;
    if (!rbEql(this.begin, other.begin)) return false;
    if (!rbEql(this.end, other.end)) return false;
    return this.excludeEnd === other.excludeEnd;
  }

  /**
   * `Range#hash` (`vendor/ruby/v3.3.11/range.c:272` `range_hash`).
   *
   * @noRailsEquivalent PERMANENT
   */
  hash(): number {
    let hash = this.excludeEnd ? 1 : 0;
    hash = Math.imul(hash ^ rbHash(this.begin), 0x01000193);
    hash = Math.imul(hash ^ rbHash(this.end), 0x01000193);
    hash = Math.imul(hash ^ ((this.excludeEnd ? 1 : 0) << 24), 0x01000193);
    return hash >>> 0;
  }

  /** `vendor/ruby/v3.3.11/range.c:934` `range_each`. */
  each(): Generator<T>;
  each(block: (value: T) => unknown): this;
  each(block?: ((value: T) => unknown) | null): Generator<T> | this;
  each(block?: ((value: T) => unknown) | null): Generator<T> | this {
    if (this.begin === null) throw new TypeError("can't iterate from NilClass");
    if (
      (typeof this.begin === "number" && !Number.isInteger(this.begin)) ||
      (typeof this.begin === "object" && this.begin instanceof rbCNumeric)
    ) {
      throw new TypeError(`can't iterate from ${rbObjClassname(this.begin)}`);
    }
    const values = rbIntegerTypeP(this.begin)
      ? (function* (range: Range<T>): Generator<T> {
          const e = range.end;
          for (
            let v: unknown = range.begin;
            e === null || (range.excludeEnd ? rLess(v, e) < 0 : rLess(v, e) <= 0);
            v = numericPlus(v, 1)
          ) {
            yield v as T;
          }
        })(this)
      : _rangeStepValues(this, 1);
    if (block == null) return values;
    for (const v of values) block(v);
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/range.c:870` `range_to_a`, whose `rb_call_super` is
   * `Enumerable#to_a` over {@link each}.
   *
   * @noRailsEquivalent PERMANENT
   */
  toA(): T[] {
    if (this.end === null) {
      throw new RangeError("cannot convert endless range to an array");
    }
    return [...this.each()];
  }

  /** @noRailsEquivalent PERMANENT */
  map<R>(block: (value: T) => R): R[] {
    const ary: R[] = [];
    for (const v of this.each()) ary.push(block(v));
    return ary;
  }

  /** `vendor/ruby/v3.3.11/range.c:439` `range_step`. */
  step(n?: number): Enumerator<T>;
  step(n: number, block: (value: T) => unknown): this;
  step(n?: number, block?: ((value: T) => unknown) | null): Enumerator<T> | this;
  step(n: number = 1, block?: ((value: T) => unknown) | null): Enumerator<T> | this {
    const b = this.begin;
    const e = this.end;
    const argc = arguments.length > 0 ? 1 : 0;
    const argv = argc ? [n] : [];

    if (block == null) {
      if (rbEqual(n, 0)) {
        throw new ArgumentError("step can't be 0");
      }

      const bNumP = _isNumeric(b);
      const eNumP = _isNumeric(e);
      if ((bNumP && (e === null || eNumP)) || (b === null && eNumP)) {
        return new ArithmeticSequence(
          this,
          "step",
          argv,
          () => _rangeStepSize(this, argv),
          b,
          e,
          n,
          this.excludeEnd,
        ) as unknown as Enumerator<T>;
      }

      return new Enumerator<T>(this, "step", argv, () => _rangeStepSize(this, argv));
    }

    if (rbFloatTypeP(b) || rbFloatTypeP(e) || rbFloatTypeP(n)) {
      checkStepDomain(n);
      const unit = rbNum2dbl(n);
      const end = e === null ? (unit < 0 ? -1 : 1) * Infinity : rbNum2dbl(e);
      rubyFloatStep(rbNum2dbl(b), end, unit, this.excludeEnd, (d) => block(rbDbl2num(d) as T));
      return this;
    }
    for (const v of _rangeStepValues(this, n)) block(v);
    return this;
  }
}

/**
 * `r_cover_p` (`vendor/ruby/v3.3.11/range.c:2168`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _rCoverP(range: Range, beg: unknown, end: unknown, val: unknown): boolean {
  if (beg === null || rLess(beg, val) <= 0) {
    const excl = range.excludeEnd ? 1 : 0;
    if (end === null || rLess(val, end) <= -excl) return true;
  }
  return false;
}

/**
 * `r_cover_range_p` (`vendor/ruby/v3.3.11/range.c:2126`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _rCoverRangeP(range: Range, beg: unknown, end: unknown, val: Range): boolean {
  const valBeg = val.begin;
  const valEnd = val.end;
  let cmpEnd: number;

  if (end !== null && valEnd === null) return false;
  if (beg !== null && valBeg === null) return false;
  if (valBeg !== null && valEnd !== null && rLess(valBeg, valEnd) > (val.excludeEnd ? -1 : 0)) {
    return false;
  }
  if (valBeg !== null && !_rCoverP(range, beg, end, valBeg)) return false;

  if (valEnd !== null && end !== null) {
    const rCmpEnd = cmp(end, valEnd);
    if (rCmpEnd === null) return false;
    cmpEnd = rbCmpint(rCmpEnd, end, valEnd);
  } else {
    cmpEnd = rLess(end, valEnd);
  }

  if (range.excludeEnd === val.excludeEnd) {
    return cmpEnd >= 0;
  } else if (range.excludeEnd) {
    return cmpEnd > 0;
  } else if (cmpEnd >= 0) {
    return true;
  }

  let valMax: unknown;
  try {
    valMax = val.max();
  } catch (e) {
    if (!(e instanceof TypeError)) throw e;
    valMax = null;
  }
  if (valMax === null) return false;

  return rLess(end, valMax) >= 0;
}

/**
 * `rb_obj_is_kind_of(x, rb_cNumeric)` (`vendor/ruby/v3.3.11/object.c:889`) over
 * the JS number seats.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _isNumeric(x: unknown): boolean {
  return typeof x === "number" || typeof x === "bigint" || x instanceof rbCNumeric;
}

/**
 * `range_step_size` (`vendor/ruby/v3.3.11/range.c:386`).
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _rangeStepSize(range: Range<unknown>, args: unknown[]): unknown {
  const b = range.begin;
  const e = range.end;
  let step: unknown = 1;
  if (args.length) {
    step = args[0];
    checkStepDomain(step as number);
  }

  if (_isNumeric(b) && _isNumeric(e)) {
    return rubyNumIntervalStepSize(b, e, step, range.excludeEnd);
  }
  return null;
}

/**
 * `range_step`'s block arms past `ruby_float_step` (`vendor/ruby/v3.3.11/range.c:465-540`), as the
 * elements they yield.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function* _rangeStepValues<T>(range: Range<T>, step: number): Generator<T> {
  checkStepDomain(step);
  let b: unknown = range.begin;
  const e = range.end;

  if (Number.isSafeInteger(b) && e === null && Number.isSafeInteger(step)) {
    for (; ; b = numericPlus(b, step)) yield b as T;
  } else if (Number.isSafeInteger(b) && Number.isSafeInteger(e) && Number.isSafeInteger(step)) {
    let end = BigInt(e as number);
    if (!range.excludeEnd) end += 1n;
    for (let i = BigInt(b as number); i < end; i += BigInt(step)) yield Number(i) as T;
  } else if (_isNumeric(b) || _isNumeric(e)) {
    const op = range.excludeEnd ? "<" : "<=";
    let v = b;
    let i = 0;

    for (;;) {
      if (v === null) throw new NoMethodError(`undefined method \`${op}' for nil`);
      if (!(e === null || (range.excludeEnd ? rLess(v, e) < 0 : rLess(v, e) <= 0))) break;
      yield v as T;
      i++;
      v = numericPlus(b, numericMul(i, step));
    }
  } else {
    if (!discreteObjectP(b)) {
      throw new TypeError(`can't iterate from ${rbObjClassname(b)}`);
    }
    /* `step_i_iter` (`vendor/ruby/v3.3.11/range.c:312-325`) counts DOWN from `iter[0]`,
       which `range_step` seeds at 1 (`:465`), and reseeds it to `step` on each
       yield. So the first element always yields, and a fractional step never
       lands on 0 again — which is exactly what MRI does here. */
    let iter = 1;
    let v = b as T;
    while (e === null || (range.excludeEnd ? rLess(v, e) < 0 : rLess(v, e) <= 0)) {
      if (--iter === 0) {
        yield v;
        iter = step;
      }
      v = objSucc(v);
    }
  }
}

/**
 * `range_init` (`vendor/ruby/v3.3.11/range.c:47-64`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rangeInit(range: Range, beg: unknown, end: unknown, excludeEnd: boolean): void {
  if ((!Number.isInteger(beg) || !Number.isInteger(end)) && beg != null && end != null) {
    const v = cmp(beg, end);
    if (v == null) throw new ArgumentError("bad value for range");
  }

  const r = range as { begin: unknown; end: unknown; excludeEnd: boolean };
  r.begin = beg;
  r.end = end;
  r.excludeEnd = excludeEnd;

  if (range.constructor === Range) {
    Object.freeze(range);
  }
}

/**
 * `rb_range_values` (`vendor/ruby/v3.3.11/range.c:1656`): a Range's parts, or those of a
 * receiver answering `begin`, `end` and `exclude_end?`; false for anything else.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbRangeValues(
  range: unknown,
): { beg: unknown; end: unknown; excl: boolean } | false {
  if (range instanceof Range) {
    return { beg: range.begin, end: range.end, excl: range.excludeEnd };
  }
  if (range instanceof ArithmeticSequence) return false;
  const beg = rbCheckFuncall(range, "begin");
  if (beg === undefined) return false;
  const end = rbCheckFuncall(range, "end");
  if (end === undefined) return false;
  const x = rbCheckFuncall(range, "excludeEnd");
  if (x === undefined) return false;
  return { beg, end, excl: rtest(x) };
}

/**
 * `range_modify` (`vendor/ruby/v3.3.11/range.c:76-83`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rangeModify(range: Range): void {
  if (Object.isFrozen(range)) {
    throw new FrozenError(`can't modify frozen ${rbObjClassname(range)}: ${rbInspect(range)}`, {
      receiver: range,
    });
  }
  if (range.excludeEnd != null) {
    throw new NameError("`initialize' called twice", "initialize", { receiver: range });
  }
}

/**
 * `range_dumper` (`vendor/ruby/v3.3.11/range.c:2179-2188`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rangeDumper(range: Range): RObject {
  const v = new RObject();

  rbIvarSet(v, "excl", range.excludeEnd);
  rbIvarSet(v, "begin", range.begin);
  rbIvarSet(v, "end", range.end);
  return v;
}

/**
 * `range_loader` (`vendor/ruby/v3.3.11/range.c:2190-2206`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rangeLoader(range: Range, obj: RObject): Range {
  if (!(obj instanceof RObject) || obj.constructor !== RObject) {
    throw new TypeError("not a dumped range object");
  }

  rangeModify(range);
  const beg = rbIvarGet(obj, "begin");
  const end = rbIvarGet(obj, "end");
  const excl = rbIvarGet(obj, "excl");
  if (excl != null) {
    rangeInit(range, beg, end, excl !== false);
  }
  return range;
}

classpaths.set(Range, { path: "Range", permanent: true });
TopLevel.Range = Range;
