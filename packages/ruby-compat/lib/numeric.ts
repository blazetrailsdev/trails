import { warn } from "./kernel-warn.js";
import { ArgumentError } from "./argument-error.js";
import { cmp, rbCmpint } from "./comparable.js";
import { Complex } from "./complex.js";
import { FloatDomainError } from "./float-domain-error.js";
import { NameError } from "./name-error.js";
import { NilClass } from "./nil-class.js";
import { NoMethodError } from "./no-method-error.js";
import { rbToInt } from "./kernel-integer.js";
import { rbModDefineMethod } from "./method-cache.js";
import { rbCFloat, rbCInteger, rbCNumeric } from "./numeric-class.js";
import {
  nameErrMesgReceiver,
  rbBuiltinClassName,
  rbInspect,
  rbObjClassname,
  toS,
} from "./object.js";
import { RangeError } from "./range-error.js";
import { Rational, ZeroDivisionError } from "./rational.js";
import { cos, sin } from "./s-sin.js";
import { StandardError } from "./standard-error.js";
import { rbStrPlus } from "./string/method-table.js";
import { TypeError } from "./type-error.js";
import { strNew } from "./string/bytes.js";
import { rbStrToF, rbStrToI } from "./string/convert.js";
import { num2long } from "./string/support.js";

declare const float: unique symbol;

/** @noRailsEquivalent PERMANENT */
export interface Float extends InstanceType<typeof Number> {
  readonly [float]: true;
}

/**
 * Ruby `Float#round` (`vendor/ruby/v3.3.11/numeric.c:2505` `flo_round`): rounds to
 * `ndigits` decimal places, half away from zero — which is where JS
 * `Math.round` differs, rounding `-0.5` up to `-0` where Ruby answers `-1`.
 * A negative `ndigits` rounds the truncated Integer (`rb_int_round`,
 * `vendor/ruby/v3.3.11/numeric.c:2341`). A positive one answers the receiver
 * itself once `float_round_overflow` (`numeric.c:2544`) says it holds no digit
 * past `ndigits`, zero once `float_round_underflow` (`numeric.c:2572`) says it
 * is smaller than the last one, and past 14 digits rounds the exact Rational
 * (`rb_flo_round_by_rational`, `vendor/ruby/v3.3.11/rational.c:1549`); otherwise
 * `round_half_up` (`numeric.c:110`), whose correction is what makes
 * `1.005.round(2)` answer `1.01` although `1.005 * 100` is
 * `100.49999999999999`.
 * Any other receiver answers its own `round`, as the Ruby send would.
 * @nativeForm `Math.round(x)` kinds=number enforced
 * @noRailsEquivalent PERMANENT — Ruby core `Float#round` (`vendor/ruby/v3.3.11/numeric.c:2505`).
 */
export function round(x: number | Float, ndigits?: number): number;
/** @noRailsEquivalent PERMANENT — Ruby core `Float#round` (`vendor/ruby/v3.3.11/numeric.c:2505`). */
export function round<T extends { round(ndigits: number): unknown }>(
  x: T,
  ndigits?: number,
): ReturnType<T["round"]>;
/** @noRailsEquivalent PERMANENT — Ruby core `Float#round` (`vendor/ruby/v3.3.11/numeric.c:2505`). */
export function round<T extends { round(ndigits: number): unknown }>(
  x: number | Float | T,
  ndigits?: number,
): number | ReturnType<T["round"]>;
/** @noRailsEquivalent PERMANENT — Ruby core `Float#round` (`vendor/ruby/v3.3.11/numeric.c:2505`). */
export function round(
  x: number | Float | { round(ndigits?: number): unknown },
  ndigits = 0,
): unknown {
  if (typeof x !== "number" && !(x instanceof Number)) return x.round(ndigits);
  const number = x.valueOf();
  if (number === 0) return ndigits > 0 ? x : 0;
  if (ndigits < 0) return intRound(Number(toI(number)), ndigits);
  if (ndigits === 0) return roundHalfUp(number, 1);
  if (!rbFloatTypeP(x)) return number;
  if (Number.isFinite(number)) {
    const binexp = frexp(number);
    if (floatRoundOverflow(ndigits, binexp)) return x;
    if (floatRoundUnderflow(ndigits, binexp)) return rbDbl2num(0);
    if (ndigits > 14) return rbDbl2num(floRoundByRational(number, ndigits));
    const f = 10 ** ndigits;
    return rbDbl2num(roundHalfUp(number, f) / f);
  }
  return x;
}

function roundHalfUp(x: number, s: number): number {
  const xs = x * s;
  let f = Math.sign(xs) * Math.round(Math.abs(xs));
  if (s === 1) return f + 0;
  if (x > 0) {
    if ((f + 0.5) / s <= x) f += 1;
  } else if ((f - 0.5) / s >= x) {
    f -= 1;
  }
  return f;
}

function intRound(num: number, ndigits: number): number {
  const f = 10 ** -ndigits;
  if (!Number.isFinite(f)) return 0;
  const x = Math.abs(num);
  return Math.sign(num) * Math.floor((x + f / 2) / f) * f + 0;
}

function frexp(number: number): number {
  let binexp = Math.floor(Math.log2(Math.abs(number))) + 1;
  while (Math.abs(number) >= 2 ** binexp) binexp += 1;
  while (Math.abs(number) < 2 ** (binexp - 1)) binexp -= 1;
  return binexp;
}

function floatRoundOverflow(ndigits: number, binexp: number): boolean {
  const floatDig = FLOAT_DIG + 2;
  return ndigits >= floatDig - (binexp > 0 ? Math.trunc(binexp / 4) : Math.trunc(binexp / 3) - 1);
}

function floatRoundUnderflow(ndigits: number, binexp: number): boolean {
  return ndigits < -(binexp > 0 ? Math.trunc(binexp / 3) + 1 : Math.trunc(binexp / 4));
}

function floRoundByRational(number: number, ndigits: number): number {
  const r = new Rational(number, 1);
  const num = r.numerator * 10n ** BigInt(ndigits);
  const abs = num < 0n ? -num : num;
  const q = (2n * abs + r.denominator) / (2n * r.denominator);
  return Number(`${num < 0n ? "-" : ""}${q}e-${ndigits}`);
}

/**
 * Ruby `Integer#/` over two Fixnums (`vendor/ruby/v3.3.11/numeric.c:4164`
 * `fix_divide`, the `FIXNUM_P(y)` arm): `rb_num_zerodiv` for a zero divisor,
 * else `rb_fix_div_fix` (`vendor/ruby/v3.3.11/internal/fixnum.h:149`), which
 * floors where JS `/` answers a fraction.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Integer#/` (`vendor/ruby/v3.3.11/numeric.c:4164`).
 */
export function fixDiv(x: number, y: number): number {
  if (y === 0) throw new ZeroDivisionError("divided by 0");
  return Math.floor(x / y) + 0;
}

/**
 * Ruby `Integer#%` over two Fixnums (`vendor/ruby/v3.3.11/numeric.c:4268`
 * `fix_mod`, the `FIXNUM_P(y)` arm): `rb_num_zerodiv` for a zero divisor,
 * else `rb_fix_mod_fix` (`vendor/ruby/v3.3.11/internal/fixnum.h:160`), whose
 * result takes the divisor's sign where JS `%` takes the dividend's.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Integer#%` (`vendor/ruby/v3.3.11/numeric.c:4268`).
 */
export function fixMod(x: number, y: number): number {
  if (y === 0) throw new ZeroDivisionError("divided by 0");
  const mod = x % y;
  if (mod === 0) return 0;
  return mod < 0 !== y < 0 ? mod + y : mod;
}

/**
 * Ruby `Integer#anybits?` (`vendor/ruby/v3.3.11/numeric.c:3647` `int_anybits_p`):
 * whether any of `mask`'s set bits are set in `self`.
 *
 * Taken over BigInt rather than JS `&`, which truncates both operands to signed
 * 32 bits: `rb_int_and` is arbitrary-precision, so `(2**40).anybits?(2**40)` is
 * true in Ruby and false under `&`. BigInt's bitwise operators read a value as
 * two's complement of unbounded width, which is the notation
 * `vendor/ruby/v3.3.11/spec/ruby/core/integer/anybits_spec.rb:15-20` pins for negative
 * receivers and the bignum cases at `:9-12`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Integer#anybits?` (`vendor/ruby/v3.3.11/numeric.c:3647`).
 */
export function anybits(x: number | bigint, mask: number | bigint): boolean {
  return (BigInt(x) & BigInt(mask)) !== 0n;
}

/**
 * Ruby's `obj.to_i` send, dispatched on the receiver's class: `NilClass#to_i`
 * (`vendor/ruby/v3.3.11/object.c:4414`), `Integer#to_i` (`vendor/ruby/v3.3.11/numeric.c`
 * `int_to_i`), `Float#to_i` (`flo_to_i`, `FloatDomainError` off the finite
 * range; `dbl2ival`'s Bignum arm, `vendor/ruby/v3.3.11/numeric.c:1436-1442`,
 * past the safe-integer range), `String#to_i` (`rb_str_to_i`, {@link rbStrToI}), else the
 * receiver's own `toI`. A Symbol has no `to_i` (`vendor/ruby/v3.3.11/string.c`
 * defines none on `rb_cSymbol`), so a JS symbol raises.
 *
 * @nativeForm `Math.trunc(x)` kinds=number enforced
 * @noRailsEquivalent PERMANENT — a Ruby method send, which JS has no receiver
 * for on a primitive.
 */
export function toI(obj: unknown): number | bigint {
  if (obj == null) return NilClass.toI() as number;
  if (typeof obj === "bigint") return obj;
  if (typeof obj === "number" || obj instanceof Number) {
    if (!Number.isFinite(obj.valueOf())) throw new FloatDomainError(String(obj));
    const f = Math.trunc(obj.valueOf()) + 0;
    return Number.isSafeInteger(f) ? f : BigInt(f);
  }
  if (typeof obj === "string") return rbStrToI(obj);
  if (obj instanceof Uint8Array) return rbStrToI(strNew(obj));
  if (typeof (obj as { toI?: unknown }).toI === "function") {
    return (obj as { toI(): number | bigint }).toI();
  }
  throw new NoMethodError(`undefined method 'to_i' for an instance of ${rbObjClassname(obj)}`);
}

/**
 * Ruby's `obj.to_f` send, dispatched on the receiver's class: `NilClass#to_f`
 * (`vendor/ruby/v3.3.11/nilclass.rb:22`), `Float#to_f`
 * (`vendor/ruby/v3.3.11/numeric.rb:312`), `Integer#to_f`
 * (`vendor/ruby/v3.3.11/numeric.c:5356` `int_to_f`), `String#to_f`
 * (`vendor/ruby/v3.3.11/string.c:6633` `rb_str_to_f`, {@link rbStrToF}), else the
 * receiver's own `toF`. The answer is a Float, so it is seated by
 * {@link rbDbl2num}.
 *
 * @nativeForm `x` kinds=number
 * @noRailsEquivalent PERMANENT
 */
export function toF(obj: unknown): number {
  if (obj == null) return rbDbl2num(NilClass.toF() as number);
  if (obj instanceof Number) return obj as number;
  if (typeof obj === "number" || typeof obj === "bigint") return rbDbl2num(Number(obj));
  if (typeof obj === "string") return rbDbl2num(rbStrToF(obj));
  if (obj instanceof Uint8Array) return rbDbl2num(rbStrToF(strNew(obj)));
  if (typeof (obj as { toF?: unknown }).toF === "function") {
    return rbDbl2num((obj as { toF(): number }).toF());
  }
  throw new NoMethodError(`undefined method 'to_f' for an instance of ${rbObjClassname(obj)}`);
}

/**
 * Ruby's `obj.nan?` send: `Float#nan?` (`vendor/ruby/v3.3.11/numeric.c:1961`
 * `flo_is_nan_p`) over the `number` seat, else the receiver's own `isNan`
 * (`BigDecimal#nan?`, `vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1208`).
 *
 * @nativeForm `Number.isNaN(x)` kinds=number
 * @noRailsEquivalent PERMANENT
 */
export function isNan(obj: unknown): boolean {
  if (typeof obj === "number" || obj instanceof Number) return Number.isNaN(obj.valueOf());
  if (typeof (obj as { isNan?: unknown } | null)?.isNan === "function") {
    return (obj as { isNan(): boolean }).isNan();
  }
  throw new NoMethodError(`undefined method 'nan?' for an instance of ${rbObjClassname(obj)}`);
}

/**
 * Ruby's `obj.finite?` send: `Float#finite?` (`vendor/ruby/v3.3.11/numeric.c:2022`
 * `rb_flo_is_finite_p`) over the `number` seat, `Numeric#finite?`
 * (`vendor/ruby/v3.3.11/numeric.rb:38`) for an Integer, else the receiver's own `isFinite`
 * (`BigDecimal#finite?`, `vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1229`).
 *
 * @nativeForm `Number.isFinite(x)` kinds=number
 * @noRailsEquivalent PERMANENT
 */
export function isFinite(obj: unknown): boolean {
  if (typeof obj === "number" || obj instanceof Number) return Number.isFinite(obj.valueOf());
  if (typeof obj === "bigint") return true;
  if (typeof (obj as { isFinite?: unknown } | null)?.isFinite === "function") {
    return (obj as { isFinite(): boolean }).isFinite();
  }
  throw new NoMethodError(`undefined method 'finite?' for an instance of ${rbObjClassname(obj)}`);
}

/**
 * Ruby's `obj.real?` send: `Numeric#real?` (`vendor/ruby/v3.3.11/numeric.rb:8`)
 * for every Numeric, else the receiver's own `isReal` (`Complex#real?`,
 * `vendor/ruby/v3.3.11/complex.c:2584`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isReal(obj: unknown): boolean {
  if (typeof (obj as { isReal?: unknown } | null)?.isReal === "function") {
    return (obj as { isReal(): boolean }).isReal();
  }
  if (typeof obj === "number" || typeof obj === "bigint" || obj instanceof Number) return true;
  if (obj instanceof rbCNumeric) return true;
  throw new NoMethodError(`undefined method 'real?' for an instance of ${rbObjClassname(obj)}`);
}

/**
 * `RB_FLOAT_TYPE_P` (`vendor/ruby/v3.3.11/include/ruby/internal/value_type.h:263`)
 * over the Float seats `rbObjClassname` reads: a fractional `number`, or a boxed one.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbFloatTypeP(x: unknown): x is number {
  return x instanceof Number || (typeof x === "number" && !Number.isInteger(x));
}

/**
 * `DBL2NUM` (`vendor/ruby/v3.3.11/include/ruby/internal/arithmetic/double.h:29`), boxed when whole-valued.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbDbl2num(d: number): number {
  return (Number.isInteger(d) ? new Number(d) : d) as number;
}

/**
 * `RB_INTEGER_TYPE_P` (`vendor/ruby/v3.3.11/include/ruby/internal/value_type.h:94`).
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbIntegerTypeP(x: unknown): x is number | bigint {
  return typeof x === "bigint" || (typeof x === "number" && Number.isInteger(x));
}

/**
 * `rb_big_norm` (`vendor/ruby/v3.3.11/bignum.c:3188`).
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbBigNorm(x: bigint): number | bigint {
  return Number.isSafeInteger(Number(x)) ? Number(x) : x;
}

/** `rb_num2ulong_internal` (`vendor/ruby/v3.3.11/numeric.c:3163`), with its `wrap_p`. */
function num2ulongInternal(val: unknown): [number: bigint, wrap: boolean] {
  if (val == null) throw new TypeError("no implicit conversion of nil into Integer");
  if (rbIntegerTypeP(val)) {
    const x = BigInt(val);
    if (x >= 2n ** 64n || x <= -(2n ** 64n)) {
      throw new RangeError("bignum too big to convert into `unsigned long'");
    }
    if (x < -(2n ** 63n)) throw new RangeError("bignum out of range of unsigned long");
    return [BigInt.asUintN(64, x), x < 0n];
  }
  if (rbFloatTypeP(val)) {
    const d = val.valueOf();
    if (d < 2 ** 64 && -(2 ** 63) <= d) {
      return [BigInt.asUintN(64, BigInt(Math.trunc(d))), d <= -1];
    }
    return [BigInt(num2long(d)), false];
  }
  return num2ulongInternal(rbToInt(val));
}

/**
 * `NUM2ULONG` (`vendor/ruby/v3.3.11/numeric.c:3204` `rb_num2ulong`): a negative
 * value wraps, so the result is always from 0 to 2**64-1.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function num2ulong(val: unknown): bigint {
  return num2ulongInternal(val)[0];
}

/**
 * `NUM2UINT` (`vendor/ruby/v3.3.11/numeric.c:3259` `rb_num2uint`), with
 * `check_uint` (`:3226`). A negative value wraps to the C `unsigned int`.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function num2uint(val: unknown): number {
  const [num, wrap] = num2ulongInternal(val);
  const long = wrap ? BigInt.asIntN(64, num) : num;
  if (long < -(2n ** 31n) || long > 0xffffffffn) {
    throw new RangeError(
      `integer ${long} too ${wrap ? "small" : "big"} to convert to \`unsigned int'`,
    );
  }
  return Number(BigInt.asUintN(32, num));
}

/**
 * `fix_mul` (`vendor/ruby/v3.3.11/numeric.c:4045`), `rb_float_mul` (`numeric.c:1237`),
 * `rb_rational_mul` (`vendor/ruby/v3.3.11/rational.c:861`), else `rb_num_coerce_bin`.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numericMul(x: unknown, y: unknown): unknown {
  if (rbFloatTypeP(x)) {
    if (rbIntegerTypeP(y) || rbFloatTypeP(y)) return rbDbl2num(x.valueOf() * Number(y.valueOf()));
    if (y instanceof Rational) return rbDbl2num(x.valueOf() * y.toF());
  } else if (x instanceof Rational) {
    if (rbIntegerTypeP(y)) return x.mul(y);
    if (rbFloatTypeP(y)) return rbDbl2num(x.toF() * y.valueOf());
    if (y instanceof Rational) return x.mul(y);
  } else if (rbIntegerTypeP(x)) {
    if (rbIntegerTypeP(y)) {
      if (typeof x === "number" && typeof y === "number" && Number.isSafeInteger(x * y)) {
        return x * y + 0;
      }
      return rbBigNorm(BigInt(x) * BigInt(y));
    }
    if (rbFloatTypeP(y)) return rbDbl2num(Number(x) * y.valueOf());
    if (y instanceof Rational) return y.mul(x);
    if (y instanceof Complex && fixnumP(BigInt(x))) return y.multiply(x);
  } else if (typeof x === "object" && x instanceof rbCNumeric && "mult" in x) {
    return (x as { mult(y: unknown): unknown }).mult(y);
  } else if (x instanceof Complex) {
    return x.multiply(y);
  } else {
    coerceFailed(x, y);
  }
  const [a, b] = doCoerce(x, y);
  return numericMul(a, b);
}

/**
 * `fix_minus` (`vendor/ruby/v3.3.11/numeric.c:3995`), `rb_float_minus` (`numeric.c:1207`),
 * `rb_rational_minus` (`vendor/ruby/v3.3.11/rational.c:765`), else `rb_num_coerce_bin`.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numericMinus(x: unknown, y: unknown): unknown {
  if (rbFloatTypeP(x)) {
    if (rbIntegerTypeP(y) || rbFloatTypeP(y)) return rbDbl2num(x.valueOf() - Number(y.valueOf()));
    if (y instanceof Rational) return rbDbl2num(x.valueOf() - y.toF());
  } else if (x instanceof Rational) {
    if (rbIntegerTypeP(y)) return x.add(-BigInt(y));
    if (rbFloatTypeP(y)) return rbDbl2num(x.toF() - y.valueOf());
    if (y instanceof Rational) return x.add(new Rational(-y.numerator, y.denominator));
  } else if (rbIntegerTypeP(x)) {
    if (rbIntegerTypeP(y)) {
      if (typeof x === "number" && typeof y === "number" && Number.isSafeInteger(x - y)) {
        return x - y;
      }
      return rbBigNorm(BigInt(x) - BigInt(y));
    }
    if (rbFloatTypeP(y)) return rbDbl2num(Number(x) - y.valueOf());
    if (y instanceof Rational)
      return new Rational(x, 1).add(new Rational(-y.numerator, y.denominator));
  } else if (typeof x === "object" && x instanceof rbCNumeric && "minus" in x) {
    return (x as { minus(y: unknown): unknown }).minus(y);
  } else {
    throw new NoMethodError(`undefined method '-' for an instance of ${rbObjClassname(x)}`);
  }
  const [a, b] = doCoerce(x, y);
  return numericMinus(a, b);
}

/**
 * `Integer#/` (`vendor/ruby/v3.3.11/numeric.c:4220` `rb_int_div`, `fix_divide`
 * at `:4164`) and `Float#/` (`numeric.c:1292` `rb_float_div`): two Integers
 * floor (`rb_fix_div_fix`, a Bignum through `rb_big_div`), and a Float on either
 * side divides as doubles (`rb_flo_div_flo`), answering a Float.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numericDiv(x: unknown, y: unknown): unknown {
  if (rbIntegerTypeP(x) && rbIntegerTypeP(y)) {
    if (typeof x === "number" && typeof y === "number") return fixDiv(x, y);
    const a = BigInt(x);
    const b = BigInt(y);
    if (b === 0n) throw new ZeroDivisionError("divided by 0");
    const q = a / b;
    return rbBigNorm(a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q);
  }
  if ((rbIntegerTypeP(x) || rbFloatTypeP(x)) && (rbIntegerTypeP(y) || rbFloatTypeP(y)))
    return rbDbl2num(Number(x.valueOf()) / Number(y.valueOf()));
  throw new NoMethodError(`undefined method '/' for an instance of ${rbObjClassname(x)}`);
}

/**
 * `Integer#-@` (`vendor/ruby/v3.3.11/numeric.c:3833` `rb_int_uminus`) and
 * `Float#-@` (`numeric.c:1156` `rb_float_uminus`): a Float stays a Float.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numericUminus(x: unknown): unknown {
  if (rbFloatTypeP(x)) return rbDbl2num(-x.valueOf());
  if (typeof x === "bigint") return rbBigNorm(-x);
  if (rbIntegerTypeP(x)) return x === 0 ? 0 : -x;
  throw new NoMethodError(`undefined method '-@' for an instance of ${rbObjClassname(x)}`);
}

/**
 * `Integer#abs` (`vendor/ruby/v3.3.11/numeric.c:5384` `rb_int_abs`) and
 * `Float#abs` (`numeric.c:1942` `rb_float_abs`): a Float stays a Float.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numericAbs(x: unknown): unknown {
  if (rbFloatTypeP(x)) return rbDbl2num(Math.abs(x.valueOf()));
  if (typeof x === "bigint") return x < 0n ? -x : x;
  if (rbIntegerTypeP(x)) return Math.abs(x as number);
  throw new NoMethodError(`undefined method 'abs' for an instance of ${rbObjClassname(x)}`);
}

/**
 * `Integer#floor` (`vendor/ruby/v3.3.11/numeric.c:5750` `int_floor`), `Float#floor`
 * (`numeric.c:2204` `flo_floor`), `Rational#floor` (`vendor/ruby/v3.3.11/rational.c:1435`
 * `nurat_floor_n`) and `BigDecimal#floor`
 * (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:2604` `BigDecimal_floor`), with no
 * digits: the greatest Integer not above `x`.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numericFloor(x: unknown): number | bigint {
  if (rbIntegerTypeP(x)) return x;
  if (rbFloatTypeP(x)) return toI(Math.floor(x.valueOf()));
  if (x instanceof Rational) return x.div(1);
  if (x instanceof rbCNumeric && rbObjClassname(x) === "BigDecimal") {
    return toI((x as { round(n: number, mode: string): unknown }).round(0, ":floor"));
  }
  throw new NoMethodError(`undefined method 'floor' for an instance of ${rbObjClassname(x)}`);
}

/**
 * `fix_mod` (`vendor/ruby/v3.3.11/numeric.c:4268`), `flo_mod` (`numeric.c:1416`),
 * `num_modulo` (`numeric.c:700`) for a Rational: the result takes the divisor's sign.
 * A BigDecimal answers its own `%`, or `rb_num_coerce_bin`'s (`numeric.c:477`) as the divisor.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numericModulo(x: unknown, y: unknown): unknown {
  if (x instanceof rbCNumeric && rbObjClassname(x) === "BigDecimal")
    return (x as { mod(r: unknown): unknown }).mod(y);
  if (
    y instanceof rbCNumeric &&
    rbObjClassname(y) === "BigDecimal" &&
    (rbIntegerTypeP(x) || rbFloatTypeP(x) || x instanceof Rational)
  ) {
    const [a, b] = (y as { coerce(o: unknown): [unknown, unknown] }).coerce(x);
    return numericModulo(a, b);
  }
  if (x instanceof Rational || y instanceof Rational) {
    if (rbFloatTypeP(x) || rbFloatTypeP(y)) {
      return numericModulo(rbDbl2num(toF(x)), rbDbl2num(toF(y)));
    }
    if (rbIntegerTypeP(x) && y instanceof Rational) return new Rational(x, 1).mod(y);
    if (x instanceof Rational && (rbIntegerTypeP(y) || y instanceof Rational)) return x.mod(y);
  } else if (rbIntegerTypeP(x) && rbIntegerTypeP(y)) {
    if (typeof x === "number" && typeof y === "number") return fixMod(x, y);
    const b = BigInt(y);
    if (b === 0n) throw new ZeroDivisionError("divided by 0");
    const mod = BigInt(x) % b;
    return rbBigNorm(mod !== 0n && mod < 0n !== b < 0n ? mod + b : mod);
  } else if ((rbIntegerTypeP(x) || rbFloatTypeP(x)) && (rbIntegerTypeP(y) || rbFloatTypeP(y))) {
    const fx = Number(x.valueOf());
    const fy = Number(y.valueOf());
    if (fy === 0) throw new ZeroDivisionError("divided by 0");
    const mod = fx % fy;
    return rbDbl2num(fy * mod < 0 ? mod + fy : mod);
  }
  throw new TypeError(`${rbBuiltinClassName(y)} can't be coerced into ${rbObjClassname(x)}`);
}

/** `rb_dbl_complex_new_polar_pi` (`vendor/ruby/v3.3.11/complex.c:702`). */
function rbDblComplexNewPolarPi(abs: number, ang: number): unknown {
  let fi = Math.trunc(ang);
  const fr = ang - fi;
  const pos = fr === 0.5;

  if (pos || fr === -0.5) {
    const half = fi / 2.0;
    if ((half - Math.trunc(half) !== fr) !== pos) abs = -abs;
    return new Complex(rbDbl2num(0.0), rbDbl2num(abs));
  } else if (fr === 0.0) {
    fi = fi / 2.0;
    if (fi - Math.trunc(fi) !== 0.0) abs = -abs;
    return rbDbl2num(abs);
  } else {
    const real = abs * cos(Math.PI * ang);
    const imag = abs * sin(Math.PI * ang);
    return new Complex(rbDbl2num(real), rbDbl2num(imag));
  }
}

/** `rb_rational_pow` (`vendor/ruby/v3.3.11/rational.c:980`). */
function rbRationalPow(self: Rational, other: unknown): unknown {
  if (
    (rbIntegerTypeP(other) && BigInt(other) === 0n) ||
    (other instanceof Rational && other.numerator === 0n)
  ) {
    return new Rational(1, 1);
  }

  if (other instanceof Rational) {
    if (other.denominator === 1n) other = rbBigNorm(other.numerator);
  }

  if (rbIntegerTypeP(other)) {
    if (self.denominator === 1n) {
      if (self.numerator === 1n) {
        return new Rational(1, 1);
      } else if (self.numerator === -1n) {
        return new Rational(BigInt(other) % 2n ? -1 : 1, 1);
      } else if (self.numerator === 0n) {
        if (BigInt(other) < 0n) {
          throw new ZeroDivisionError("divided by 0");
        } else {
          return new Rational(0, 1);
        }
      }
    }

    const n = BigInt(other);
    if (n > 0n) {
      return new Rational(self.numerator ** n, self.denominator ** n);
    } else if (n < 0n) {
      return new Rational(self.denominator ** -n, self.numerator ** -n);
    } else {
      return new Rational(1, 1);
    }
  } else if (rbFloatTypeP(other) || other instanceof Rational) {
    return numericPow(rbDbl2num(self.toF()), other);
  }
  throw new TypeError(`${rbBuiltinClassName(other)} can't be coerced into Rational`);
}

/**
 * `fix_pow` (`vendor/ruby/v3.3.11/numeric.c:4521`), whose negative Integer exponent
 * is `fix_pow_inverted`'s Rational (`numeric.c:4501`), and `rb_float_pow`
 * (`numeric.c:1510`). C's `pow` answers 1.0 for a base of 1.0 or an exponent of
 * 0.0 whatever the other operand, where `Math.pow` answers NaN for a NaN one.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numericPow(x: unknown, y: unknown): unknown {
  if (rbIntegerTypeP(x) && rbIntegerTypeP(y)) {
    return fixnumP(BigInt(x)) ? fixPow(BigInt(x), BigInt(y)) : rbBigPow(BigInt(x), BigInt(y));
  }
  if (rbIntegerTypeP(x) && rbFloatTypeP(y)) {
    const a = Number(x);
    const dy = y.valueOf();
    if (dy === 0.0) return rbDbl2num(1.0);
    if (a === 0) return rbDbl2num(dy < 0 ? Infinity : 0.0);
    if (a === 1) return rbDbl2num(1.0);
    if (a < 0 && dy !== Math.round(dy)) return rbDblComplexNewPolarPi(Math.pow(-a, dy), dy);
    return rbDbl2num(Math.pow(a, dy));
  }
  if (x instanceof Rational) return rbRationalPow(x, y);
  if (rbIntegerTypeP(x) && y instanceof Rational) return rbRationalPow(new Rational(x, 1), y);
  if (rbFloatTypeP(x) && (rbIntegerTypeP(y) || rbFloatTypeP(y) || y instanceof Rational)) {
    const dx = x.valueOf();
    if (y === 2) return rbDbl2num(dx * dx);
    const dy = y instanceof Rational ? y.toF() : Number(y.valueOf());
    if (!rbIntegerTypeP(y) && dx < 0 && dy !== Math.round(dy)) {
      return rbDblComplexNewPolarPi(Math.pow(-dx, dy), dy);
    }
    if (dx === 1 || dy === 0) return rbDbl2num(1.0);
    return rbDbl2num(Math.pow(dx, dy));
  }
  throw new TypeError(`${rbBuiltinClassName(y)} can't be coerced into ${rbObjClassname(x)}`);
}

const FIXNUM_MAX = (1n << 62n) - 1n;
const FIXNUM_MIN = -(1n << 62n);
const SQRT_LONG_MAX = 1n << 31n;
const BIGLEN_LIMIT = 32n * 1024n * 1024n;

const fixnumP = (n: bigint): boolean => n >= FIXNUM_MIN && n <= FIXNUM_MAX;

/** `fix_pow` (`vendor/ruby/v3.3.11/numeric.c:4521`), for an Integer exponent. */
function fixPow(a: bigint, b: bigint): unknown {
  if (fixnumP(b)) {
    if (a === 1n) return 1;
    if (a === -1n) return b % 2n ? -1 : 1;
    if (b < 0n) return fixPowInverted(a, -b);
    if (b === 0n) return 1;
    if (b === 1n) return rbBigNorm(a);
    if (a === 0n) return 0;
    return intPow(a, b);
  }
  if (a === 1n) return 1;
  if (a === -1n) return b % 2n === 0n ? 1 : -1;
  if (b < 0n) return fixPowInverted(a, -b);
  if (a === 0n) return 0;
  return rbBigPow(a, b);
}

/** `fix_pow_inverted` (`vendor/ruby/v3.3.11/numeric.c:4501`). */
function fixPowInverted(x: bigint, minusb: bigint): unknown {
  if (x === 0n) throw new ZeroDivisionError("divided by 0");
  const y = fixPow(x, minusb);
  if (rbFloatTypeP(y)) {
    const d = Math.pow(Number(x), y.valueOf());
    return rbDbl2num(1.0 / d);
  }
  return new Rational(1n, BigInt(y as number | bigint));
}

/** `int_pow` (`vendor/ruby/v3.3.11/numeric.c:4454`): squaring in a machine long until it would overflow. */
function intPow(x: bigint, y: bigint): unknown {
  let neg = x < 0n;
  let z = 1n;

  if (y === 0n) return 1;
  if (y === 1n) return rbBigNorm(x);
  if (neg) x = -x;
  if (y & 1n) z = x;
  else neg = false;
  y &= ~1n;
  do {
    while (y % 2n === 0n) {
      if (x >= SQRT_LONG_MAX || x < -SQRT_LONG_MAX) return intPowBignum(x, y, z, neg);
      x = x * x;
      y >>= 1n;
    }
    if (!fixnumP(x * z)) return intPowBignum(x, y, z, neg);
    z = x * z;
  } while (--y);
  if (neg) z = -z;
  return rbBigNorm(z);
}

/** `int_pow`'s `bignum:` label (`vendor/ruby/v3.3.11/numeric.c:4486-4491`). */
function intPowBignum(x: bigint, y: bigint, z: bigint, neg: boolean): unknown {
  const v = rbBigPow(x, y);
  if (rbFloatTypeP(v)) return v;
  if (z !== 1n) return rbBigNorm((neg ? -z : z) * BigInt(v as number | bigint));
  return v;
}

/**
 * `rb_big_pow` (`vendor/ruby/v3.3.11/bignum.c:6266`), for an Integer exponent: a
 * Float once the result's estimated size passes `BIGLEN_LIMIT`, warning
 * "in a**b, b may be too big" as MRI does (`bignum.c:6283`, `:6303`).
 */
function rbBigPow(x: bigint, y: bigint): unknown {
  let d: number;
  if (y === 0n) return 1;
  if (y === 1n) return rbBigNorm(x);
  if (!fixnumP(y)) {
    warn("warning: in a**b, b may be too big");
    d = Number(y);
  } else if (y < 0n) {
    const r = rbBigPow(x, -y);
    if (rbIntegerTypeP(r)) return new Rational(1n, BigInt(r));
    return rbDbl2num(1.0 / (r as number).valueOf());
  } else {
    const xbits = BigInt((x < 0n ? -x : x).toString(2).length);
    if (xbits > BIGLEN_LIMIT || xbits * y > BIGLEN_LIMIT) {
      warn("warning: in a**b, b may be too big");
      d = Number(y);
    } else {
      return rbBigNorm(x ** y);
    }
  }
  return rbDbl2num(Math.pow(Number(x), d));
}

/**
 * Ruby's `num.zero?` send, dispatched on the receiver's class: `Integer#zero?`
 * (`vendor/ruby/v3.3.11/numeric.rb:263`), `Float#zero?` (`numeric.rb:349`), else the receiver's own
 * `isZero` (`num_zero_p`, `vendor/ruby/v3.3.11/numeric.c:828`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbNumZeroP(num: unknown): boolean {
  if (typeof num === "number" || typeof num === "bigint") return num == 0;
  if (num instanceof Number) return num.valueOf() === 0;
  if (typeof (num as { isZero?: unknown } | null)?.isZero === "function") {
    return (num as { isZero(): boolean }).isZero();
  }
  throw new NoMethodError(`undefined method 'zero?' for ${nameErrMesgReceiver(num)}`);
}

/**
 * `fix_plus` (`vendor/ruby/v3.3.11/numeric.c:3942`), `rb_float_plus` (`numeric.c:1176`),
 * `rb_rational_plus` (`vendor/ruby/v3.3.11/rational.c:724`), else `rb_num_coerce_bin`.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numericPlus(x: unknown, y: unknown): unknown {
  if (rbFloatTypeP(x)) {
    if (rbIntegerTypeP(y) || rbFloatTypeP(y)) return rbDbl2num(x.valueOf() + Number(y.valueOf()));
  } else if (x instanceof Rational) {
    if (rbIntegerTypeP(y)) return x.add(y);
    if (rbFloatTypeP(y)) return rbDbl2num(x.toF() + y.valueOf());
    if (y instanceof Rational) return x.add(y);
  } else if (rbIntegerTypeP(x)) {
    if (rbIntegerTypeP(y)) {
      if (typeof x === "number" && typeof y === "number" && Number.isSafeInteger(x + y)) {
        return x + y;
      }
      return rbBigNorm(BigInt(x) + BigInt(y));
    }
    if (rbFloatTypeP(y)) return rbDbl2num(Number(x) + y.valueOf());
    if (y instanceof Complex) return y.plus(x);
  } else if (typeof x === "object" && x instanceof rbCNumeric && "plus" in x) {
    return (x as { plus(y: unknown): unknown }).plus(y);
  }
  const coerce = (y as { coerce?: unknown } | null)?.coerce;
  if (typeof coerce !== "function") {
    coerceFailed(x, y);
  }
  const [a, b] = coerce.call(y, x) as [unknown, unknown];
  return rbPlus(a, b);
}

/**
 * `coerce_failed` (`vendor/ruby/v3.3.11/numeric.c:442`): names a special
 * constant, Symbol or Float by its `inspect`, and anything else by its class.
 */
function coerceFailed(x: unknown, y: unknown): never {
  let desc: string;
  if (
    y == null ||
    typeof y === "boolean" ||
    typeof y === "number" ||
    typeof y === "symbol" ||
    rbFloatTypeP(y)
  ) {
    desc = rbInspect(y);
  } else {
    desc = rbObjClassname(y);
  }
  throw new TypeError(`${desc} can't be coerced into ${rbObjClassname(x)}`);
}

/**
 * `do_coerce` with `err` set (`vendor/ruby/v3.3.11/numeric.c:455`): sends
 * `y.coerce(x)` and answers the pair, raising when `y` has no `coerce` or it
 * answers anything but a two-element Array.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function doCoerce(x: unknown, y: unknown): [unknown, unknown] {
  const coerce = (y as { coerce?: unknown } | null)?.coerce;
  if (typeof coerce !== "function") {
    coerceFailed(x, y);
  }
  const ary = coerce.call(y, x) as unknown;
  if (!Array.isArray(ary) || ary.length !== 2) {
    throw new TypeError("coerce must return [x, y]");
  }
  return [ary[0], ary[1]];
}

/**
 * Ruby `Integer#^` (`vendor/ruby/v3.3.11/numeric.c:5055` `int_xor`, over
 * `fix_xor`, `numeric.c:5025`, and `rb_big_xor`): the bitwise exclusive OR of
 * two Integers. Any other operand goes through `rb_num_coerce_bit`
 * (`numeric.c:4923`): `y.coerce(x)` supplies a pair, and `^` is sent to its
 * first member with the second. An operand with no `coerce`, or a pair whose
 * first member has no `^`, raises `TypeError` naming the original operands,
 * which is what `1 ^ nil` raises.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function intXor(x: unknown, y: unknown): unknown {
  if (rbIntegerTypeP(x) && rbIntegerTypeP(y)) {
    if (typeof x === "number" && typeof y === "number" && (x | 0) === x && (y | 0) === y) {
      return x ^ y;
    }
    return rbBigNorm(BigInt(x) ^ BigInt(y));
  }
  return rbNumCoerceBit(x, y);
}

const numFuncallBit1Running: [unknown, unknown][] = [];

/**
 * `num_funcall_bit_1` (`vendor/ruby/v3.3.11/numeric.c:4912`) under the
 * `rb_exec_recursive_paired` guard `rb_num_coerce_bit` runs it in
 * (`numeric.c:4931`): sends `^` to `x` with `y`, answering `undefined` when
 * `x` has no `^`, and raising `NameError` (`num_funcall_op_1_recursion`,
 * `numeric.c:362`) when the same pair is already being sent.
 */
function numFuncallBit1(y: unknown, x: unknown): unknown {
  if (numFuncallBit1Running.some(([obj, paired]) => obj === y && paired === x)) {
    throw new NameError(`${toS(x)}^${toS(y)}`, "^");
  }
  numFuncallBit1Running.push([y, x]);
  try {
    if (rbIntegerTypeP(x)) return intXor(x, y);
    const func = (x as Record<string, unknown> | null)?.["^"];
    if (typeof func !== "function") return undefined;
    return func.call(x, y);
  } finally {
    numFuncallBit1Running.pop();
  }
}

/** `rb_num_coerce_bit` for `^` (`vendor/ruby/v3.3.11/numeric.c:4923`). */
function rbNumCoerceBit(x: unknown, y: unknown): unknown {
  const args = doCoerce(x, y);
  const ret = numFuncallBit1(args[1], args[0]);
  if (ret === undefined) {
    coerceFailed(x, y);
  }
  return ret;
}

/**
 * The `+` send (`rb_funcallv(v, idPLUS, 1, &i)`, `vendor/ruby/v3.3.11/enum.c:4583`),
 * over `vm_opt_plus`'s String and Array arms (`vendor/ruby/v3.3.11/vm_insnhelper.c:6010`).
 * @nativeForm `a + b` member=plus maxArgs=2 kinds=string,number
 * @noRailsEquivalent PERMANENT
 */
export function rbPlus(v: unknown, i: unknown): unknown {
  if (rbIntegerTypeP(v) || rbFloatTypeP(v) || v instanceof Rational) return numericPlus(v, i);
  if (v instanceof Uint8Array) return rbStrPlus(v, i);
  if (typeof v === "string") {
    if (typeof i !== "string") {
      throw new TypeError(`no implicit conversion of ${rbBuiltinClassName(i)} into String`);
    }
    return v + i;
  }
  if (Array.isArray(v)) {
    if (!Array.isArray(i)) {
      throw new TypeError(`no implicit conversion of ${rbBuiltinClassName(i)} into Array`);
    }
    return [...v, ...i];
  }
  const plus = (v as { plus?: unknown } | null)?.plus;
  if (typeof plus === "function") return plus.call(v, i);
  throw new NoMethodError(`undefined method '+' for ${nameErrMesgReceiver(v)}`);
}

/**
 * `Float::DIG` (`vendor/ruby/v3.3.11/numeric.c:6283`).
 *
 * @noRailsEquivalent PERMANENT
 */
export const FLOAT_DIG = 15;

/**
 * Ruby `Numeric#step(to, step) { |i| }` over the `number` seat, with a block
 * (`num_step`, `vendor/ruby/v3.3.11/numeric.c:3034`). An integral `number` is a
 * Fixnum and takes the `long` loop; any other takes `ruby_float_step`
 * (`numeric.c:2767`), so an infinite or NaN bound yields nothing where a naive
 * `for` loop would never end.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function numStep(
  from: number,
  to: number,
  step: number,
  block: (i: number) => void,
): number {
  if (step === 0) {
    throw new ArgumentError("step can't be 0");
  }
  const desc = step < 0;
  let inf: boolean;
  if (step === 0) {
    inf = true;
  } else if (!Number.isInteger(to)) {
    inf = !Number.isFinite(to) && !Number.isNaN(to) && (to < 0 ? desc : !desc);
  } else inf = false;

  if (Number.isInteger(from) && (inf || Number.isInteger(to)) && Number.isInteger(step)) {
    let i = from;
    if (inf) {
      for (; ; i += step) block(i);
    } else if (desc) {
      for (; i >= to; i += step) block(i);
    } else {
      for (; i <= to; i += step) block(i);
    }
  } else {
    rubyFloatStep(from, to, step, false, block);
  }
  return from;
}

/**
 * `rb_num2dbl` (`vendor/ruby/v3.3.11/object.c:3727`), `NUM2DBL`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbNum2dbl(x: unknown): number {
  if (x == null) throw new TypeError("no implicit conversion to float from nil");
  return typeof x === "object" && x instanceof rbCNumeric && "toF" in x
    ? (x as { toF(): number }).toF()
    : Number(x);
}

/**
 * `ruby_float_step_size` (`vendor/ruby/v3.3.11/numeric.c:2720`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rubyFloatStepSize(beg: number, end: number, unit: number, excl: boolean): number {
  const epsilon = Number.EPSILON;
  let d: number;
  let n: number;
  let err: number;

  if (unit === 0) {
    return Infinity;
  }
  if (!Number.isFinite(unit)) {
    return Number(unit > 0 ? beg <= end : beg >= end);
  }
  n = (end - beg) / unit;
  err = ((Math.abs(beg) + Math.abs(end) + Math.abs(end - beg)) / Math.abs(unit)) * epsilon;
  if (err > 0.5) err = 0.5;
  if (excl) {
    if (n <= 0) return 0;
    if (n < 1) n = 0;
    else n = Math.floor(n - err);
    d = (n + 1) * unit + beg;
    if (beg < end) {
      if (d < end) n++;
    } else if (beg > end) {
      if (d > end) n++;
    }
  } else {
    if (n < 0) return 0;
    n = Math.floor(n + err);
    d = (n + 1) * unit + beg;
    if (beg < end) {
      if (d <= end) n++;
    } else if (beg > end) {
      if (d >= end) n++;
    }
  }
  return n + 1;
}

/**
 * `ruby_float_step` (`vendor/ruby/v3.3.11/numeric.c:2767`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rubyFloatStep(
  beg: number,
  end: number,
  unit: number,
  excl: boolean,
  block: (i: number) => void,
): void {
  const n = rubyFloatStepSize(beg, end, unit, excl);
  if (!Number.isFinite(unit)) {
    if (n) block(beg);
  } else if (unit === 0) {
    for (;;) block(beg);
  } else {
    for (let i = 0; i < n; i++) {
      let d = i * unit + beg;
      if (unit >= 0 ? end < d : d < end) d = end;
      block(d);
    }
  }
}

/**
 * `ruby_num_interval_step_size` (`vendor/ruby/v3.3.11/numeric.c:2798`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rubyNumIntervalStepSize(
  from: unknown,
  to: unknown,
  step: unknown,
  excl: boolean,
): number | bigint {
  if (rbIntegerTypeP(from) && rbIntegerTypeP(to) && rbIntegerTypeP(step)) {
    let diff = BigInt(step);
    if (diff === 0n) {
      return Infinity;
    }
    let delta = BigInt(to) - BigInt(from);
    if (diff < 0n) {
      diff = -diff;
      delta = -delta;
    }
    if (excl) {
      delta--;
    }
    if (delta < 0n) {
      return 0;
    }
    const n = delta / diff + 1n;
    return n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : n;
  } else if (rbFloatTypeP(from) || rbFloatTypeP(to) || rbFloatTypeP(step)) {
    return rubyFloatStepSize(rbNum2dbl(from), rbNum2dbl(to), rbNum2dbl(step), excl);
  } else {
    let result: unknown;
    let sum: unknown;
    let cmpSign = 1;
    switch (rbCmpint(cmp(step, 0), step, 0)) {
      case 0:
        return Infinity;
      case -1:
        cmpSign = -1;
        break;
    }
    if (rbCmpint(cmp(from, to), from, to) === cmpSign) return 0;
    result = (numericMinus(to, from) as { div(step: unknown): number | bigint }).div(step);
    if (
      !excl ||
      rbCmpint(cmp(to, (sum = numericPlus(from, numericMul(result, step)))), to, sum) === cmpSign
    ) {
      result = numericPlus(result, 1);
    }
    return result as number | bigint;
  }
}

/**
 * `Integer#digits` (`rb_int_digits` / `rb_fix_digits`, `vendor/ruby/v3.3.11/numeric.c:5435-5556`)
 * for a Fixnum receiver and radix.
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function intDigits(num: number, base: number = 10): number[] {
  if (num < 0) throw new MathDomainError("out of domain");
  if (base < 0) throw new ArgumentError("negative radix");
  else if (base < 2) throw new ArgumentError(`invalid radix ${base}`);

  if (num === 0) return [0];

  const digits: number[] = [];
  while (num > 0) {
    digits.push(num % base);
    num = Math.floor(num / base);
  }
  return digits;
}

/**
 * Ruby's core `Math::DomainError` (`vendor/ruby/v3.3.11/math.c:1094`
 * `rb_define_class_under(rb_mMath, "DomainError", rb_eStandardError)`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class MathDomainError extends StandardError {}

/**
 * `Integer#to_int` (`vendor/ruby/v3.3.11/numeric.rb:255`).
 * @noRailsEquivalent PERMANENT
 */
rbModDefineMethod(rbCInteger, "toInt", function (this: number | bigint) {
  return this;
});
/**
 * `Float#to_int` (`vendor/ruby/v3.3.11/numeric.c:2597`).
 * @noRailsEquivalent PERMANENT
 */
rbModDefineMethod(rbCFloat, "toInt", function (this: unknown) {
  return toI(Number(this));
});
