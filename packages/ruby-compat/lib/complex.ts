import { classpaths, TopLevel } from "./classpath.js";
import {
  doCoerce,
  numericMinus,
  numericMul,
  numericPlus,
  rbBigNorm,
  rbDbl2num,
  rbFloatTypeP,
  rbIntegerTypeP,
  rbPlus,
  toI,
} from "./numeric.js";
import { rbCNumeric } from "./numeric-class.js";
import { rbInspect, rbObjClassname, toS } from "./object.js";
import { RangeError } from "./range-error.js";
import { Rational } from "./rational.js";
import { rbEqual } from "./rb-equal.js";
import { TypeError } from "./type-error.js";

function fixnumZeroP(x: unknown): boolean {
  return x === 0 || x === 0n;
}

function fAdd(x: unknown, y: unknown): unknown {
  if (rbIntegerTypeP(x)) {
    if (fixnumZeroP(x)) return y;
    if (fixnumZeroP(y)) return x;
    return numericPlus(x, y);
  } else if (rbFloatTypeP(x)) {
    if (fixnumZeroP(y)) return x;
    return numericPlus(x, y);
  } else if (x instanceof Rational) {
    if (fixnumZeroP(y)) return x;
    return numericPlus(x, y);
  }
  return rbPlus(x, y);
}

function fixnumOneP(x: unknown): boolean {
  return x === 1 || x === 1n;
}

function fMul(x: unknown, y: unknown): unknown {
  if (rbIntegerTypeP(x)) {
    if (fixnumZeroP(y)) return 0;
    if (fixnumZeroP(x) && rbIntegerTypeP(y)) return 0;
    if (fixnumOneP(x)) return y;
    if (fixnumOneP(y)) return x;
    if (rbFloatTypeP(y)) return rbDbl2num(Number(x) * y.valueOf());
    if (y instanceof Rational) return y.mul(x);
    if (typeof x === "number" && typeof y === "number" && Number.isSafeInteger(x * y)) {
      return x * y;
    }
    return rbBigNorm(BigInt(x) * BigInt(y as number | bigint));
  } else if (rbFloatTypeP(x)) {
    if (fixnumOneP(y)) return x;
    if (y instanceof Rational) return rbDbl2num(x.valueOf() * y.toF());
    return rbDbl2num(x.valueOf() * Number((y as number | bigint).valueOf()));
  } else if (x instanceof Rational) {
    if (fixnumOneP(y)) return x;
    if (rbFloatTypeP(y)) return rbDbl2num(x.toF() * y.valueOf());
    return x.mul(y as number | bigint);
  }
  if (fixnumOneP(y)) return x;
  return (x as { multiply(other: unknown): unknown }).multiply(y);
}

function fZeroP(x: unknown): boolean {
  if (rbFloatTypeP(x)) return x.valueOf() === 0;
  if (rbIntegerTypeP(x)) return fixnumZeroP(x);
  if (x instanceof Rational) return x.numerator === 0n;
  return rbEqual(x, 0);
}

function kRealP(x: unknown): boolean {
  return rbIntegerTypeP(x) || rbFloatTypeP(x) || x instanceof Rational;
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
    if (kRealP(other)) return fComplexNew2(fAdd(this.real, other), this.imaginary);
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
    if (kRealP(other)) return fComplexNew2(numericMinus(this.real, other), this.imaginary);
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
    if (kRealP(other)) return fComplexNew2(fMul(this.real, other), fMul(this.imaginary, other));
    const [a, b] = doCoerce(this, other);
    return numericMul(a, b);
  }

  /** `nucomp_eqeq_p` (`vendor/ruby/v3.3.11/complex.c:1225`, `Complex#==`).
   * @noRailsEquivalent PERMANENT — Ruby core, part of the Complex above. */
  equals(other: unknown): boolean {
    if (other instanceof Complex) {
      return rbEqual(this.real, other.real) && rbEqual(this.imaginary, other.imaginary);
    }
    if (kRealP(other)) return rbEqual(this.real, other) && fZeroP(this.imaginary);
    return rbEqual(other, this);
  }

  /** `nucomp_to_i` (`vendor/ruby/v3.3.11/complex.c:1799`, `Complex#to_i`).
   * @noRailsEquivalent PERMANENT */
  toI(): number | bigint {
    if (rbFloatTypeP(this.imaginary) || !fZeroP(this.imaginary)) {
      throw new RangeError(`can't convert ${this.toS()} into Integer`);
    }
    return toI(this.real);
  }

  /** `nucomp_to_r` (`vendor/ruby/v3.3.11/complex.c:1849`, `Complex#to_r`).
   * @noRailsEquivalent PERMANENT */
  toR(): Rational {
    if (rbFloatTypeP(this.imaginary) || !fZeroP(this.imaginary)) {
      throw new RangeError(`can't convert ${this.toS()} into Rational`);
    }
    if (this.real instanceof Rational) return this.real;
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
    if (kRealP(other)) return [new Complex(other, 0), this];
    throw new TypeError(`${rbObjClassname(other)} can't be coerced into Complex`);
  }
}

/** `f_negative_p` (`vendor/ruby/v3.3.11/complex.c:307`). */
function fNegativeP(x: unknown): boolean {
  if (x instanceof Rational) return x.cmp(0) < 0;
  return typeof x === "bigint" ? x < 0n : Number(x) < 0;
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

/** `f_abs` (`vendor/ruby/v3.3.11/complex.c:162`), for the real parts a Complex holds. */
function fAbs(x: unknown): unknown {
  if (rbFloatTypeP(x)) return rbDbl2num(Math.abs(x.valueOf()));
  if (x instanceof Rational) return x.cmp(0) < 0 ? x.mul(-1) : x;
  if (typeof x === "bigint") return x < 0n ? -x : x;
  return Math.abs(x as number);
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
export function complex(a1: unknown, a2: unknown = 0): Complex {
  return new Complex(a1, a2);
}

classpaths.set(Complex, { path: "Complex", permanent: true });
TopLevel.Complex = Complex;
