import { ArgumentError } from "./argument-error.js";
import { classpaths, TopLevel } from "./classpath.js";
import { cmp, rbNumCoerceCmp } from "./comparable.js";
import { kernelInteger } from "./kernel-integer.js";
import {
  doCoerce,
  numericMinus,
  numericMul,
  numericPlus,
  rbDbl2num,
  rbFloatTypeP,
  rbIntegerTypeP,
  rbPlus,
  toF,
  toI,
} from "./numeric.js";
import { rbCNumeric } from "./numeric-class.js";
import {
  rbCheckFuncall,
  rbConvertType,
  rbCString,
  rbInspect,
  rbObjClass,
  rbObjClassname,
  rbObjRespondTo,
  rtest,
  toS,
} from "./object.js";
import { RangeError } from "./range-error.js";
import { Rational, rational } from "./rational.js";
import { rbEqual } from "./rb-equal.js";
import { rbHash } from "./rb-hash.js";
import { cos, sin } from "./s-sin.js";
import { stringInspect } from "./string/inspect.js";
import { stringValue } from "./string/support.js";
import { TypeError } from "./type-error.js";

function fAdd(x: unknown, y: unknown): unknown {
  if (rbIntegerTypeP(x)) {
    if (x === 0 || x === 0n) return y;
    if (y === 0 || y === 0n) return x;
    return numericPlus(x, y);
  } else if (rbFloatTypeP(x)) {
    if (y === 0 || y === 0n) return x;
    return numericPlus(x, y);
  } else if (x instanceof Rational) {
    if (y === 0 || y === 0n) return x;
    return numericPlus(x, y);
  }
  return rbPlus(x, y);
}

function fMul(x: unknown, y: unknown): unknown {
  if (rbIntegerTypeP(x)) {
    if (y === 0 || y === 0n) return 0;
    if ((x === 0 || x === 0n) && rbIntegerTypeP(y)) return 0;
    if (x === 1 || x === 1n) return y;
  }
  if (y === 1 || y === 1n) return x;
  return numericMul(x, y);
}

function fZeroP(x: unknown): boolean {
  if (rbFloatTypeP(x)) return x.valueOf() === 0;
  if (rbIntegerTypeP(x)) return x === 0 || x === 0n;
  if (x instanceof Rational) return x.numerator === 0n;
  return rbEqual(x, 0);
}

/** `f_real_p` (`vendor/ruby/v3.3.11/complex.c:245`). */
function fRealP(x: unknown): boolean {
  if (x instanceof Complex) return fZeroP(x.imaginary);
  return rbIntegerTypeP(x) || rbFloatTypeP(x) || x instanceof rbCNumeric;
}

function fComplexNew2(x: unknown, y: unknown): Complex {
  if (x instanceof Complex) {
    y = fAdd(x.imaginary, y);
    x = x.real;
  }
  return new Complex(x, y);
}

/**
 * `rb_cComplex` (`vendor/ruby/v3.3.11/complex.c:2529`).
 *
 * @noRailsEquivalent PERMANENT — Ruby core. Rails defines no Complex; its
 * `Enumerable#sum` tests (`core_ext/enumerable_test.rb:112-115`) sum one.
 */
export class Complex extends rbCNumeric {
  /** `Complex::I` (`vendor/ruby/v3.3.11/complex.c:2638`).
   * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
  static readonly I = new Complex(0, 1);

  /** `nucomp_s_new_internal` (`vendor/ruby/v3.3.11/complex.c:393`).
   * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
  constructor(
    /** `Complex#real` (`vendor/ruby/v3.3.11/complex.c:771` `rb_complex_real`).
     * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
    readonly real: unknown,
    /** `Complex#imaginary` (`vendor/ruby/v3.3.11/complex.c:794` `rb_complex_imag`).
     * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
    readonly imaginary: unknown,
  ) {
    super();
  }

  /** `nucomp_s_polar` (`vendor/ruby/v3.3.11/complex.c:739`, `Complex.polar`), over
   * `f_complex_polar_real` (`:645`).
   * @noRailsEquivalent PERMANENT */
  static polar(x: unknown, y: unknown = 0): Complex {
    x = nucompRealCheck(x);
    y = nucompRealCheck(y);
    if (fZeroP(x) || fZeroP(y)) return new Complex(x, rbDbl2num(0));
    if (rbFloatTypeP(y)) {
      if (y.valueOf() === Math.PI) return new Complex(numericMul(x, -1), rbDbl2num(0));
      if (y.valueOf() === Math.PI / 2) return new Complex(rbDbl2num(0), x);
      if (y.valueOf() === Math.PI / 2 + Math.PI) {
        return new Complex(rbDbl2num(0), numericMul(x, -1));
      }
    }
    const arg = toF(y);
    return new Complex(numericMul(x, rbDbl2num(cos(arg))), numericMul(x, rbDbl2num(sin(arg))));
  }

  /** `nucomp_s_new` (`vendor/ruby/v3.3.11/complex.c:493`, `Complex.rect`).
   * @noRailsEquivalent PERMANENT */
  static rect(real: unknown, imag: unknown = 0): Complex {
    return new Complex(nucompRealCheck(real), nucompRealCheck(imag));
  }

  /** `Complex#imag` (`vendor/ruby/v3.3.11/complex.c:2557`).
   * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
  get imag(): unknown {
    return this.imaginary;
  }

  /** `rb_complex_plus` (`vendor/ruby/v3.3.11/complex.c:832`, `Complex#+`).
   * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
  plus(other: unknown): unknown {
    if (other instanceof Complex) {
      const real = fAdd(this.real, other.real);
      const imag = fAdd(this.imaginary, other.imaginary);
      return fComplexNew2(real, imag);
    }
    if (fRealP(other)) return fComplexNew2(fAdd(this.real, other), this.imaginary);
    return numericPlus(this, other);
  }

  /** `rb_complex_minus` (`vendor/ruby/v3.3.11/complex.c:867`, `Complex#-`).
   * @noRailsEquivalent PERMANENT */
  minus(other: unknown): unknown {
    if (other instanceof Complex) {
      const real = numericMinus(this.real, other.real);
      const imag = numericMinus(this.imaginary, other.imaginary);
      return fComplexNew2(real, imag);
    }
    if (fRealP(other)) return fComplexNew2(numericMinus(this.real, other), this.imaginary);
    const [a, b] = doCoerce(this, other);
    return numericMinus(a, b);
  }

  /** `rb_complex_mul` (`vendor/ruby/v3.3.11/complex.c:928`, `Complex#*`), over `comp_mul`
   * (`:902`) and `safe_mul` (`:889`).
   * @noRailsEquivalent PERMANENT */
  multiply(other: unknown): unknown {
    if (other instanceof Complex) {
      const safeMul = (a: unknown, b: unknown): unknown => {
        const [az, bz] = [fZeroP(a), fZeroP(b)];
        const unit = (v: number): number => rbDbl2num(fSignbit(v) ? -1 : 1);
        if (!az && bz && rbFloatTypeP(a) && !Number.isNaN(a.valueOf())) a = unit(a);
        if (!bz && az && rbFloatTypeP(b) && !Number.isNaN(b.valueOf())) b = unit(b);
        return fMul(a, b);
      };
      const [areal, aimag, breal, bimag] = [this.real, this.imaginary, other.real, other.imaginary];
      const real = numericMinus(safeMul(areal, breal), safeMul(aimag, bimag));
      const imag = fAdd(safeMul(areal, bimag), safeMul(aimag, breal));
      return fComplexNew2(real, imag);
    }
    if (fRealP(other)) return fComplexNew2(fMul(this.real, other), fMul(this.imaginary, other));
    const [a, b] = doCoerce(this, other);
    return numericMul(a, b);
  }

  /** `rb_complex_div` (`vendor/ruby/v3.3.11/complex.c:1004`, `Complex#quo`), over `f_divide` (`:949`).
   * @noRailsEquivalent PERMANENT */
  quo(other: unknown): Complex {
    if (other instanceof Complex) {
      const [areal, aimag, breal, bimag] = [this.real, this.imaginary, other.real, other.imaginary];
      const larger = (cmp(fAbs(breal), fAbs(bimag)) ?? 0) > 0;
      const [d, e] = larger ? [breal, bimag] : [bimag, breal];
      const r = fQuo(e, d);
      const n = fMul(d, fAdd(1, fMul(r, r)));
      if (larger) {
        const x = fQuo(fAdd(areal, fMul(aimag, r)), n);
        return fComplexNew2(x, fQuo(numericMinus(aimag, fMul(areal, r)), n));
      }
      const x = fQuo(fAdd(fMul(areal, r), aimag), n);
      return fComplexNew2(x, fQuo(numericMinus(fMul(aimag, r), areal), n));
    }
    if (fRealP(other)) return fComplexNew2(fQuo(this.real, other), fQuo(this.imaginary, other));
    const [a, b] = doCoerce(this, other);
    return (a instanceof Complex ? a.quo(b) : fQuo(a, b)) as Complex;
  }

  /** `nucomp_eqeq_p` (`vendor/ruby/v3.3.11/complex.c:1225`, `Complex#==`).
   * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
  equals(other: unknown): boolean {
    if (other instanceof Complex) {
      return rbEqual(this.real, other.real) && rbEqual(this.imaginary, other.imaginary);
    }
    if (fRealP(other)) return rbEqual(this.real, other) && fZeroP(this.imaginary);
    return rbEqual(other, this);
  }

  /** `nucomp_eql_p` (`vendor/ruby/v3.3.11/complex.c:1564`, `Complex#eql?`).
   * @noRailsEquivalent PERMANENT */
  eql(other: unknown): boolean {
    if (other instanceof Complex) {
      return (
        rbObjClass(this.real) === rbObjClass(other.real) &&
        rbObjClass(this.imaginary) === rbObjClass(other.imaginary) &&
        this.equals(other)
      );
    }
    return false;
  }

  /** `nucomp_cmp` (`vendor/ruby/v3.3.11/complex.c:1272`, `Complex#<=>`).
   * @noRailsEquivalent PERMANENT */
  cmp(other: unknown): number | null {
    if (!(other instanceof Complex) && !fRealP(other)) {
      return rbNumCoerceCmp(this, other);
    }
    if (!fZeroP(this.imaginary)) return null;
    if (!(other instanceof Complex)) return cmp(this.real, other);
    return fZeroP(other.imaginary) ? cmp(this.real, other.real) : null;
  }

  /** `rb_complex_hash` (`vendor/ruby/v3.3.11/complex.c:1530`, `Complex#hash`).
   * @noRailsEquivalent PERMANENT */
  hash(): number {
    return rbHash([this.real, this.imaginary]);
  }

  /** `nucomp_real_p_m` (`vendor/ruby/v3.3.11/complex.c:2584`, `Complex#real?`).
   * @noRailsEquivalent PERMANENT */
  isReal(): boolean {
    return false;
  }

  /** `rb_complex_infinite_p` (`vendor/ruby/v3.3.11/complex.c:1693`, `Complex#infinite?`).
   * @noRailsEquivalent PERMANENT */
  isInfinite(): 1 | null {
    const infinite = [this.real, this.imaginary].some((x) =>
      rbFloatTypeP(x) ? Math.abs(x.valueOf()) === Infinity : rtest(rbCheckFuncall(x, "isInfinite")),
    );
    return infinite ? 1 : null;
  }

  /** `nucomp_to_i` (`vendor/ruby/v3.3.11/complex.c:1799`, `Complex#to_i`).
   * @noRailsEquivalent PERMANENT */
  toI(): number | bigint {
    if (rbFloatTypeP(this.imaginary) || !fZeroP(this.imaginary)) {
      throw new RangeError(`can't convert ${this.toS()} into Integer`);
    }
    return toI(this.real);
  }

  /** `nucomp_to_f` (`vendor/ruby/v3.3.11/complex.c:1823`, `Complex#to_f`).
   * @noRailsEquivalent PERMANENT */
  toF(): number {
    if (rbFloatTypeP(this.imaginary) || !fZeroP(this.imaginary)) {
      throw new RangeError(`can't convert ${this.toS()} into Float`);
    }
    return toF(this.real);
  }

  /** `nucomp_to_r` (`vendor/ruby/v3.3.11/complex.c:1849`, `Complex#to_r`).
   * @noRailsEquivalent PERMANENT */
  toR(): Rational {
    if (rbFloatTypeP(this.imaginary) || !fZeroP(this.imaginary)) {
      throw new RangeError(`can't convert ${this.toS()} into Rational`);
    }
    if (this.real instanceof Rational) return this.real;
    if (
      !rbIntegerTypeP(this.real) &&
      !rbFloatTypeP(this.real) &&
      rbObjRespondTo(this.real, "toR")
    ) {
      return (this.real as { toR(): Rational }).toR();
    }
    return new Rational((this.real as number).valueOf(), 1);
  }

  /** `nucomp_to_s` (`vendor/ruby/v3.3.11/complex.c:1628`, `Complex#to_s`).
   * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
  toS(): string {
    return fFormat(this, toS);
  }

  /** `nucomp_inspect` (`vendor/ruby/v3.3.11/complex.c:1647`, `Complex#inspect`).
   * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
  inspect(): string {
    let s = "(";
    s += fFormat(this, rbInspect);
    s += ")";
    return s;
  }

  /** `nucomp_coerce` (`vendor/ruby/v3.3.11/complex.c:1300`, `Complex#coerce`).
   * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
  coerce(other: unknown): [unknown, unknown] {
    if (other instanceof Complex) return [other, this];
    if (fRealP(other)) return [new Complex(other, 0), this];
    throw new TypeError(`${rbObjClassname(other)} can't be coerced into Complex`);
  }
}

/** `f_negative_p` (`vendor/ruby/v3.3.11/complex.c:307`). */
function fNegativeP(x: unknown): boolean {
  if (x instanceof Rational) return x.cmp(0) < 0;
  if (typeof x === "bigint") return x < 0n;
  return typeof x === "number" ? x < 0 : (cmp(x, 0) ?? 0) < 0;
}

/** `f_signbit` (`vendor/ruby/v3.3.11/complex.c:1578`). */
function fSignbit(x: unknown): boolean {
  if (rbFloatTypeP(x)) {
    const f = x.valueOf();
    return !Number.isNaN(f) && (f < 0 || Object.is(f, -0));
  }
  return fNegativeP(x);
}

/** `f_tpositive_p` (`vendor/ruby/v3.3.11/complex.c:1588`). */
function fTpositiveP(x: unknown): boolean {
  return !fSignbit(x);
}

/** `f_quo` (`vendor/ruby/v3.3.11/complex.c:294`), through `rb_rational_canonicalize`. */
function fQuo(x: unknown, y: unknown): unknown {
  if (rbIntegerTypeP(x)) x = rational(x);
  const real = rbIntegerTypeP(y) || rbFloatTypeP(y) || y instanceof Rational;
  let q: unknown;
  if (rbFloatTypeP(x) || (x instanceof Rational && rbFloatTypeP(y))) {
    if (real) return rbDbl2num(toF(x) / toF(y));
  } else if (!(x instanceof Rational) || real) {
    q = (x as { quo(other: unknown): unknown }).quo(y);
  }
  if (q === undefined) {
    const [a, b] = doCoerce(x, y);
    return fQuo(a, b);
  }
  if (!(q instanceof Rational) || q.denominator !== 1n) return q;
  const num = Number(q.numerator);
  return Number.isSafeInteger(num) ? num : q.numerator;
}

/** `nucomp_real_check` (`vendor/ruby/v3.3.11/complex.c:428`). */
function nucompRealCheck(num: unknown): unknown {
  if (!fRealP(num)) throw new TypeError("not a real");
  return num instanceof Complex ? num.real : num;
}

/** `f_abs` (`vendor/ruby/v3.3.11/complex.c:162`), for the real parts a Complex holds. */
function fAbs(x: unknown): unknown {
  if (rbFloatTypeP(x)) return rbDbl2num(Math.abs(x.valueOf()));
  if (x instanceof Rational) return x.cmp(0) < 0 ? x.mul(-1) : x;
  if (typeof x === "bigint") return x < 0n ? -x : x;
  if (typeof x === "number") return Math.abs(x);
  return (x as { abs(): unknown }).abs();
}

/** `f_format` (`vendor/ruby/v3.3.11/complex.c:1594`). */
function fFormat(self: Complex, func: (x: unknown) => string): string {
  const impos = fTpositiveP(self.imaginary);
  let s = func(self.real);
  s += !impos ? "-" : "+";
  s += func(fAbs(self.imaginary));
  if (!/[0-9]/.test(s.at(-1)!)) s += "*";
  s += "i";
  return s;
}

/**
 * `Kernel#Complex()` (`vendor/ruby/v3.3.11/complex.c:2359` `nucomp_s_convert`).
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function complex(a1: unknown, a2?: unknown): Complex {
  if (a1 == null || a2 === null) throw new TypeError("can't convert nil into Complex");

  if (typeof a1 === "string" || a1 instanceof Uint8Array || a1 instanceof rbCString) {
    a1 = stringToCStrict(a1);
  }

  if (typeof a2 === "string" || a2 instanceof Uint8Array || a2 instanceof rbCString) {
    a2 = stringToCStrict(a2);
  }

  if (a1 instanceof Complex) {
    if (!rbFloatTypeP(a1.imaginary) && fZeroP(a1.imaginary)) a1 = a1.real;
  }

  if (a2 instanceof Complex) {
    if (!rbFloatTypeP(a2.imaginary) && fZeroP(a2.imaginary)) a2 = a2.real;
  }

  if (a1 instanceof Complex) {
    if (a2 === undefined || (!rbFloatTypeP(a2) && fZeroP(a2))) return a1;
  }

  if (a2 === undefined) {
    if (a1 instanceof Complex && !fRealP(a1)) return a1;
    if (!(a1 instanceof Complex) && !fRealP(a1))
      return rbConvertType(a1, Complex, "Complex", "to_c");
  } else {
    if (
      (a1 instanceof Complex || fRealP(a1)) &&
      (a2 instanceof Complex || fRealP(a2)) &&
      (!fRealP(a1) || !fRealP(a2))
    ) {
      return fAdd(a1, fMul(a2, new Complex(0, 1))) as Complex;
    }
  }

  return Complex.rect(a1, a2);
}

const DIGITS = "\\d+(?:_\\d+)*";
const RAT_NOS = `(?:${DIGITS}(?:\\.${DIGITS})?|\\.${DIGITS})(?:e[-+]?${DIGITS})?(?:/${DIGITS})?`;
const COMP = new RegExp(
  `^[ \\t\\n\\v\\f\\r]*(?:(?<unit>[-+]?)[ij]|(?<num>[-+]?${RAT_NOS})` +
    `(?:(?<imag>[ij])|@(?<arg>[-+]?${RAT_NOS})|(?<num2>[-+](?:${RAT_NOS})?)[ij])?)[ \\t\\n\\v\\f\\r]*$`,
  "i",
);

/** `string_to_c_strict` (`vendor/ruby/v3.3.11/complex.c:2210`), over `read_comp` (`:2095`). */
function stringToCStrict(self: string | Uint8Array | InstanceType<typeof rbCString>): Complex {
  const s = stringValue(self);
  if (s.includes("\0")) throw new ArgumentError("string contains null byte");
  const md = COMP.exec(s)?.groups;
  if (md === undefined) {
    throw new ArgumentError(
      `invalid value for convert(): ${typeof self === "string" ? stringInspect(self) : rbInspect(self)}`,
    );
  }
  const str2num = (s: string): unknown => {
    if (s.includes("/")) return rational(s);
    if (/[.e]/i.test(s)) return rbDbl2num(Number(s.replaceAll("_", "")));
    return kernelInteger(s, 10);
  };
  const unit = (sign: string): number => (sign === "-" ? -1 : 1);
  if (md.num === undefined) return new Complex(0, unit(md.unit));
  const num = str2num(md.num);
  if (md.imag !== undefined) return new Complex(0, num);
  if (md.arg !== undefined) {
    return Complex.polar(num, str2num(md.arg));
  }
  if (md.num2 === undefined) return new Complex(num, 0);
  return new Complex(num, md.num2.length === 1 ? unit(md.num2) : str2num(md.num2));
}

classpaths.set(Complex, { path: "Complex", permanent: true });
TopLevel.Complex = Complex;
