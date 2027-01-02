import { rbNumCoerceCmp } from "./comparable.js";
import { classpaths, TopLevel } from "./classpath.js";
import { ArgumentError } from "./argument-error.js";
import { FloatDomainError } from "./float-domain-error.js";
import { rbCNumeric } from "./numeric-class.js";
import { Rational, ZeroDivisionError } from "./rational.js";
import { rbBuiltinClassName, rbObjClassname } from "./object.js";
import { rbHash } from "./rb-hash.js";
import {
  doCoerce,
  FLOAT_DIG,
  numericMinus,
  numericMul,
  numericPlus,
  rbFloatTypeP,
  rbIntegerTypeP,
} from "./numeric.js";
import { RangeError as RbRangeError } from "./range-error.js";
import { strNew } from "./string/bytes.js";
import { num2long, stringValueCStr } from "./string/support.js";

const BASE_FIG = 9;
const BASE = 1000000000n;
const BIGDECIMAL_DOUBLE_FIGURES = 16;

const VP_SIGN_NaN = 0;
const VP_SIGN_POSITIVE_ZERO = 1;
const VP_SIGN_NEGATIVE_ZERO = -1;
const VP_SIGN_POSITIVE_FINITE = 2;
const VP_SIGN_NEGATIVE_FINITE = -2;
const VP_SIGN_POSITIVE_INFINITE = 3;
const VP_SIGN_NEGATIVE_INFINITE = -3;

/**
 * `rbd_rounding_modes` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:4632-4643`), with the
 * camelCase spelling of the two-word names beside each.
 */
const ROUNDING_MODES: ReadonlySet<string> = new Set([
  "up",
  "down",
  "half_up",
  "halfUp",
  "half_down",
  "halfDown",
  "ceil",
  "floor",
  "half_even",
  "halfEven",
  "default",
  "truncate",
  "banker",
  "ceiling",
]);

/** `VP_ROUND_*` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.h:122-128`), by the mode each code names. */
const VP_ROUND_MODES: Readonly<Record<number, string>> = {
  1: ":up",
  2: ":down",
  3: ":half_up",
  4: ":half_down",
  5: ":ceil",
  6: ":floor",
  7: ":half_even",
};

const NON_FINITE_REGEX = /^\s*(?:(NaN)|([+-]?)Infinity)\s*$/;

type RationalLike = { numerator: bigint; denominator: bigint };

type Parsed = {
  sign: "" | "-";
  digits: string;
  exp: number;
  nonFinite: "NaN" | "Infinity" | null;
  maxPrec: number;
};

/**
 * Mirrors: `vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:4392` `Init_bigdecimal`.
 *
 * @noRailsEquivalent PERMANENT
 */
export class BigDecimal extends rbCNumeric {
  private _sign: "" | "-";
  private digits: string;
  private exp: number;
  private readonly nonFinite: "NaN" | "Infinity" | null;
  #maxPrec: number;

  /**
   * `rb_convert_to_BigDecimal` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:3612`).
   * `ndigits` rounds a Float or a Rational; an Integer, a whole `number`
   * included, goes to `rb_inum_convert_to_BigDecimal` (`bigdecimal.c:3406`),
   * which leaves it unread.
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(
    value: string | number | bigint | BigDecimal | { numerator: bigint; denominator: bigint },
    ndigits = 0,
  ) {
    super();
    if (value instanceof BigDecimal) {
      this._sign = value._sign;
      this.digits = value.digits;
      this.exp = value.exp;
      this.nonFinite = value.nonFinite;
      this.#maxPrec = value.#maxPrec;
      return;
    }
    const boxed: unknown = value;
    const isFloat = typeof value === "number" || boxed instanceof Number;
    const isRational = !isFloat && typeof value === "object";
    const isFloatZero = rbFloatTypeP(value) && value.valueOf() === 0;
    const isRubyFloat = rbFloatTypeP(value) && Number.isFinite(value.valueOf()) && !isFloatZero;
    if (isRubyFloat && ndigits > FLOAT_DIG + 1) throw new ArgumentError("precision too large.");
    const parsed = isRational
      ? parseRational(value, ndigits)
      : parse(
          isRubyFloat && ndigits > 0
            ? _dtoa(value.valueOf(), ndigits)
            : isFloatZero && Object.is(value.valueOf(), -0)
              ? "-0"
              : (value.valueOf() as string | number | bigint),
          ndigits,
        );
    if (parsed === null) {
      if (typeof value === "string") {
        throw new ArgumentError(
          `invalid value for BigDecimal(): ${JSON.stringify(stringValueCStr(value))}`,
        );
      }
      throw new TypeError(`BigDecimal: cannot parse ${String(value)}`);
    }
    this._sign = parsed.sign;
    this.digits = parsed.digits;
    this.exp = parsed.exp;
    this.nonFinite = parsed.nonFinite;
    this.#maxPrec = parsed.maxPrec;
    if (parsed.nonFinite === null && ndigits > 0 && (isRational || rbFloatTypeP(value))) {
      const mode = isRubyFloat ? ":half_even" : ":default";
      const rounded = this.round(ndigits - this.exponent(), mode);
      this._sign = rounded._sign;
      this.digits = rounded.digits;
      this.exp = rounded.exp;
    }
    if (isRubyFloat) this.digits = this.digits.slice(0, FLOAT_DIG + 1).replace(/0+$/, "");
    if (isFloat && this.nonFinite === null && this.digits !== "") {
      this.#maxPrec = floatMaxPrec(this.digits, this.exp);
    }
  }

  /** @noRailsEquivalent PERMANENT */
  static readonly NAN = new BigDecimal("NaN");

  /** @noRailsEquivalent PERMANENT */
  static readonly INFINITY = new BigDecimal("Infinity");

  /** @noRailsEquivalent PERMANENT */
  isNan(): boolean {
    return this.nonFinite === "NaN";
  }

  /** @noRailsEquivalent PERMANENT */
  isFinite(): boolean {
    return this.nonFinite === null;
  }

  /** @noRailsEquivalent PERMANENT */
  isInfinite(): number | null {
    if (this.nonFinite !== "Infinity") return null;
    return this._sign === "-" ? -1 : 1;
  }

  /**
   * Ruby's `BigDecimal#to_s` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:2710`
   * `BigDecimal_to_s`): with no format it is engineering notation
   * (`0.123456789e6`). `"F"` is only the default once ActiveSupport's
   * `BigDecimalWithDefaultFormat` is prepended.
   *
   * @noRailsEquivalent PERMANENT
   */
  toString(format = "E"): string {
    const { signFlag, group, scientific } = parseFormat(format);
    let prefix = "";
    if (this._sign === "-") prefix = "-";
    else if (signFlag === "+") prefix = "+";
    else if (signFlag === " ") prefix = " ";
    if (this.nonFinite !== null) {
      return this.nonFinite === "NaN" ? "NaN" : `${prefix}Infinity`;
    }
    if (scientific) return `${prefix}${this.toScientific(group)}`;
    const intDigits =
      this.digits === "" || this.exp <= 0
        ? "0"
        : this.exp >= this.digits.length
          ? this.digits.padEnd(this.exp, "0")
          : this.digits.slice(0, this.exp);
    const fracDigits =
      this.digits === "" || this.exp >= this.digits.length
        ? ""
        : this.exp >= 0
          ? this.digits.slice(this.exp)
          : "0".repeat(-this.exp) + this.digits;
    const frac = fracDigits === "" ? "0" : fracDigits;
    const intPart = group > 0 ? groupFromRight(intDigits, group) : intDigits;
    const fracPart = group > 0 ? groupFromLeft(frac, group) : frac;
    return `${prefix}${intPart}.${fracPart}`;
  }

  /**
   * `BigDecimal#inspect` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:2854`
   * `BigDecimal_inspect`): engineering notation, `VpToString` with no grouping.
   *
   * @noRailsEquivalent PERMANENT
   */
  inspect(): string {
    return this.toString("E");
  }

  /** @noRailsEquivalent PERMANENT */
  toJSON(): string {
    return this.toString("F");
  }

  /** `BigDecimal#to_i` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1250`
   * `BigDecimal_to_i`): an exponent within one base word answers that word,
   * truncated; past it the signed digits are `div`ed by a power of ten, which
   * floors a negative.
   *
   * @noRailsEquivalent PERMANENT */
  toI(): number {
    if (this.isNan()) {
      throw new FloatDomainError("Computation results in 'NaN' (Not a Number)");
    }
    if (this.nonFinite !== null) {
      throw new FloatDomainError(`Computation results in '${this._sign}Infinity'`);
    }
    const e = this.exponent();
    if (e <= 0) return 0;
    const nf = BASE_FIG;
    let ret: bigint;
    if (e <= nf) {
      ret = BigInt(this.digits.slice(0, e).padEnd(e, "0"));
      if (this._sign === "-") ret = -ret;
    } else {
      let numerator = BigInt(this.digits);
      const dpower = e - this.digits.length;
      if (this._sign === "-") numerator = numerator * -1n;
      if (dpower < 0) {
        const d = 10n ** BigInt(-dpower);
        ret = numerator / d - (numerator % d !== 0n && numerator < 0n ? 1n : 0n);
      } else {
        ret = numerator * 10n ** BigInt(dpower);
      }
    }
    const num = Number(ret);
    return Number.isSafeInteger(num) ? num : (ret as unknown as number);
  }

  /** @noRailsEquivalent PERMANENT */
  toF(): number {
    return Number(this.toString("F"));
  }

  /** @noRailsEquivalent PERMANENT */
  isZero(): boolean {
    if (this.nonFinite !== null) return false;
    return this.digits === "";
  }

  /** @noRailsEquivalent PERMANENT */
  isNegative(): boolean {
    return this._sign === "-" && !this.isZero();
  }

  /**
   * `BigDecimal#to_r` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1344` `BigDecimal_to_r`).
   *
   * @noRailsEquivalent PERMANENT
   */
  toR(): Rational {
    if (this.nonFinite !== null) {
      const num = this.isNan() ? "'NaN' (Not a Number)" : `'${this._sign}Infinity'`;
      throw new FloatDomainError(`Computation results in ${num}`);
    }
    const denomiPower = this.exponent() - this.digits.length;
    let numerator = BigInt(this.digits || "0");
    if (this._sign === "-") numerator *= -1n;
    if (denomiPower < 0) return new Rational(numerator, 10n ** BigInt(-denomiPower));
    return new Rational(numerator * 10n ** BigInt(denomiPower), 1);
  }

  /** @noRailsEquivalent PERMANENT */
  abs(): BigDecimal {
    const mx = this.prec() * (BASE_FIG + 1);
    const c = this.vpAsgn(mx);
    c._sign = "";
    return c;
  }

  /** @noRailsEquivalent PERMANENT */
  mult(r: BigDecimal | number | bigint | Rational): BigDecimal;
  /** @returnsUnknown PERMANENT */
  mult(r: unknown): unknown;
  mult(r: unknown): unknown {
    if (!(
      r instanceof BigDecimal ||
      r instanceof Rational ||
      rbIntegerTypeP(r) ||
      rbFloatTypeP(r)
    )) {
      const [x, y] = doCoerce(this, r);
      return numericMul(x, y);
    }
    const other = this._divisor(r);
    const mx = (this.prec() + other.prec()) * (BASE_FIG + 1);
    if (this.nonFinite !== null || other.nonFinite !== null) {
      if (this.isNan() || other.isNan() || this.isZero() || other.isZero()) {
        return BigDecimal.NAN.vpAsgn(mx);
      }
      return this.isNegative() !== other.isNegative()
        ? new BigDecimal("-Infinity").vpAsgn(mx)
        : BigDecimal.INFINITY.vpAsgn(mx);
    }
    const negative = (this._sign === "-") !== (other._sign === "-");
    const [a, b] = [this, other].map((v) => {
      const magnitude =
        v.digits === ""
          ? 0n
          : BigInt(v.digits) * 10n ** BigInt(Math.max(v.exp - v.digits.length, 0));
      return v._sign === "-" ? -magnitude : magnitude;
    });
    return BigDecimal.fromUnscaled(a * b, this.scale() + other.scale(), negative, mx);
  }

  /**
   * `BigDecimal_add` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1448`).
   *
   * @noRailsEquivalent PERMANENT
   */
  plus(r: BigDecimal | number | bigint | Rational): BigDecimal;
  /** @returnsUnknown PERMANENT */
  plus(r: unknown): unknown;
  plus(r: unknown): unknown {
    let b: BigDecimal | null;
    if (rbFloatTypeP(r)) {
      b = new BigDecimal(r);
    } else if (r instanceof Rational) {
      b = new BigDecimal(r, this.prec() * BASE_FIG);
    } else {
      b = _getVpValue(r);
    }

    if (!b) {
      const [x, y] = doCoerce(this, r);
      return numericPlus(x, y);
    }

    if (b.isNan()) return b;
    if (this.isNan()) return this;

    const mx = BigDecimal._getAddSubPrec(this, b);
    if (mx === -1) {
      return this._vpAddSub(b, 1, BASE_FIG + 1);
    }
    if (!mx) {
      return new BigDecimal(this.isNegative() ? "-Infinity" : "Infinity");
    }
    return this._vpAddSub(b, 1, mx * (BASE_FIG + 1));
  }

  /**
   * `BigDecimal_sub` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1503`).
   *
   * @noRailsEquivalent PERMANENT
   */
  minus(r: BigDecimal | number | bigint | Rational): BigDecimal;
  /** @returnsUnknown PERMANENT */
  minus(r: unknown): unknown;
  minus(r: unknown): unknown {
    let b: BigDecimal | null;
    if (rbFloatTypeP(r)) {
      b = new BigDecimal(r);
    } else if (r instanceof Rational) {
      b = new BigDecimal(r, this.prec() * BASE_FIG);
    } else {
      b = _getVpValue(r);
    }

    if (!b) {
      const [x, y] = doCoerce(this, r);
      return numericMinus(x, y);
    }

    if (b.isNan()) return b;
    if (this.isNan()) return this;

    const mx = BigDecimal._getAddSubPrec(this, b);
    if (mx === -1) {
      return this._vpAddSub(b, -1, BASE_FIG + 1);
    }
    if (!mx) {
      return new BigDecimal(this.isNegative() ? "-Infinity" : "Infinity");
    }
    return this._vpAddSub(b, -1, mx * (BASE_FIG + 1));
  }

  /**
   * `BigDecimal_quo` with no digits (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1911`):
   * `BigDecimal_div` (`:1880`) over `BigDecimal_divide` (`:1811`) and `VpDivd` (`:6071`).
   *
   * @noRailsEquivalent PERMANENT
   */
  quo(r: BigDecimal | number | bigint | Rational): BigDecimal;
  /** @returnsUnknown PERMANENT */
  quo(r: unknown): unknown;
  quo(r: unknown): unknown {
    if (!(
      r instanceof BigDecimal ||
      r instanceof Rational ||
      rbIntegerTypeP(r) ||
      rbFloatTypeP(r)
    )) {
      const [x, y] = doCoerce(this, r);
      return (x as { quo(other: unknown): unknown }).quo(y);
    }
    const b = this._divisor(r);
    const [aPrec, bPrec] = [this, b].map((v) =>
      v.nonFinite !== null || v.digits === ""
        ? 0
        : Math.max(v.digits.length, v.exp, v.digits.length - v.exp),
    );
    const mx = Math.max(aPrec * 2, bPrec * 2, 2 * BIGDECIMAL_DOUBLE_FIGURES) + 2 * BASE_FIG;
    const sign = this._sign === b._sign ? "" : "-";

    if (this.isNan() || b.isNan()) return BigDecimal.NAN.vpAsgn(mx);
    if (this.nonFinite !== null) {
      return (b.nonFinite !== null ? BigDecimal.NAN : new BigDecimal(`${sign}Infinity`)).vpAsgn(mx);
    }
    if (b.nonFinite !== null) return new BigDecimal(`${sign}0`).vpAsgn(mx);
    if (b.digits === "") {
      return (this.digits === "" ? BigDecimal.NAN : new BigDecimal(`${sign}Infinity`)).vpAsgn(mx);
    }
    if (this.digits === "") return new BigDecimal(`${sign}0`).vpAsgn(mx);

    const [[aFrac, aExponent], [bFrac, bExponent]] = [this, b].map((v) => {
      const exponent = Math.ceil(v.exp / BASE_FIG);
      return [
        BigInt(v.digits.padEnd((v.prec() - exponent) * BASE_FIG + v.exp, "0")),
        exponent,
      ] as const;
    });
    const words = roomof(mx, BASE_FIG) - 2;
    const shift = b.prec() + words - this.prec();
    const n = aFrac * BASE ** BigInt(Math.max(shift, 0));
    const d = bFrac * BASE ** BigInt(Math.max(-shift, 0));
    let c = n / d;
    let exponent = aExponent - bExponent - words;
    while (c % BASE === 0n) {
      c /= BASE;
      exponent++;
    }
    const frac0 = (v: bigint): bigint => {
      const str = v.toString();
      return BigInt(str.slice(0, str.length % BASE_FIG || BASE_FIG));
    };
    const v = BigInt.asUintN(32, (BASE * frac0(n % d)) / frac0(bFrac));
    if (v / (BASE / 10n) >= 5n) c++;
    if (exponent > 0) c *= BASE ** BigInt(exponent);
    return BigDecimal.fromUnscaled(
      sign === "-" ? -c : c,
      Math.max(-exponent, 0) * BASE_FIG,
      sign === "-",
      mx,
    );
  }

  /**
   * `BigDecimal#div` with no digits (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:2175`
   * `BigDecimal_div2`'s nil arm): `BigDecimal_DoDivmod`'s floored quotient
   * (`:1936`), answered `to_i`.
   *
   * @noRailsEquivalent PERMANENT
   */
  div(b: unknown): number | bigint {
    const rr = this._divisor(b);
    if (this.isNan() || rr.isNan()) return BigDecimal.NAN.toI();
    if (this.nonFinite !== null && rr.nonFinite !== null) return BigDecimal.NAN.toI();
    if (rr.isZero()) {
      throw new ZeroDivisionError("divided by 0");
    }
    if (this.nonFinite !== null) {
      return new BigDecimal(this.isNegative() === rr.isNegative() ? "Infinity" : "-Infinity").toI();
    }
    if (rr.nonFinite !== null) return 0;
    const s = Math.max(this.scale(), rr.scale());
    const n = this._unscaled(s);
    const d = rr._unscaled(s);
    const q = n / d - (n % d !== 0n && n < 0n !== d < 0n ? 1n : 0n);
    const num = Number(q);
    return Number.isSafeInteger(num) ? num : q;
  }

  /**
   * `BigDecimal#%` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:2053` `BigDecimal_mod`):
   * the modulus `BigDecimal_DoDivmod` answers (`:1936`), which takes the divisor's sign.
   *
   * @noRailsEquivalent PERMANENT
   */
  mod(r: unknown): BigDecimal {
    const b = this._divisor(r);

    if (this.isNan() || b.isNan()) return BigDecimal.NAN;
    if (this.nonFinite !== null && b.nonFinite !== null) return BigDecimal.NAN;
    if (b.isZero()) {
      throw new ZeroDivisionError("divided by 0");
    }
    if (this.nonFinite !== null) return BigDecimal.NAN;
    if (b.nonFinite !== null) return this;
    if (this.isZero()) return new BigDecimal("0");

    const s = Math.max(this.scale(), b.scale());
    const d = b._unscaled(s);
    let c = this._unscaled(s) % d;
    if (c !== 0n && c < 0n !== d < 0n) c += d;
    const mx = BigDecimal._getAddSubPrec(this, b) * 2 * BASE_FIG;
    return BigDecimal.fromUnscaled(c, s, c < 0n, mx);
  }

  /**
   * `BigDecimal#coerce` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1390`
   * `BigDecimal_coerce`): `other` as a BigDecimal, with the receiver.
   *
   * @noRailsEquivalent PERMANENT
   */
  coerce(other: unknown): [BigDecimal, BigDecimal] {
    return [this._divisor(other), this];
  }

  /**
   * The operand conversion of `BigDecimal_DoDivmod` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1946`).
   *
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _divisor(b: unknown): BigDecimal {
    if (b instanceof BigDecimal) return b;
    if (rbIntegerTypeP(b)) return new BigDecimal(b);
    if (rbFloatTypeP(b)) return new BigDecimal(b);
    if (b instanceof Rational) return new BigDecimal(b, this.prec() * BASE_FIG);
    throw new TypeError(`${rbBuiltinClassName(b)} can't be coerced into ${rbObjClassname(this)}`);
  }

  /**
   * Ruby's `BigDecimal#<=>` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1657`
   * `BigDecimal_comp`), which coerces an Integer or Float operand through
   * `GetVpValueWithPrec` rather than answering nil for it. This is the
   * `compareTo` spelling `ruby-compat`'s `cmp` dispatches on, so a BigDecimal
   * orders against a Float — which `Range#cover?` needs for
   * `INFINITE_FLOAT_RANGE.cover?(BigDecimal("Infinity"))`.
   *
   * @noRailsEquivalent PERMANENT
   */
  compareTo(other: unknown): number | null {
    if (other instanceof BigDecimal) return this.compare(other);
    if (typeof other === "bigint") return this.compare(new BigDecimal(other));
    if (typeof other === "number") {
      if (Number.isNaN(other)) return null;
      return this.compare(new BigDecimal(other));
    }
    if (other instanceof Rational) return this.compare(this._divisor(other));
    return rbNumCoerceCmp(this, other);
  }

  /**
   * Ruby's `BigDecimal#==` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1673`
   * `BigDecimal_eq`), which is `<=>`-based and so is true for an equal
   * Integer or Float.
   *
   * @noRailsEquivalent PERMANENT
   */
  equals(other: unknown): boolean {
    return this.compareTo(other) === 0;
  }

  /**
   * Ruby's `BigDecimal#eql?` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:4606`),
   * the same `BigDecimal_eq` as `==`.
   *
   * @noRailsEquivalent PERMANENT
   */
  eql(other: unknown): boolean {
    return this.equals(other);
  }

  /** `BigDecimal_hash` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:752`).
   * @noRailsEquivalent PERMANENT */
  hash(): number {
    return rbHash([BigDecimal, this.toString("E")]);
  }

  /** @noRailsEquivalent PERMANENT */
  compare(other: BigDecimal): number | null {
    if (this.isNan() || other.isNan()) return null;
    if (this.nonFinite !== null || other.nonFinite !== null) {
      const thisRank = this.isInfinite() ?? 0;
      const otherRank = other.isInfinite() ?? 0;
      return thisRank < otherRank ? -1 : thisRank > otherRank ? 1 : 0;
    }
    const thisSign = this.isZero() ? 0 : this._sign === "-" ? -1 : 1;
    const otherSign = other.isZero() ? 0 : other._sign === "-" ? -1 : 1;
    if (thisSign !== otherSign) return thisSign < otherSign ? -1 : 1;
    if (thisSign === 0) return 0;
    if (this.exp !== other.exp) return this.exp < other.exp ? -thisSign : thisSign;
    const width = Math.max(this.digits.length, other.digits.length);
    const left = this.digits.padEnd(width, "0");
    const right = other.digits.padEnd(width, "0");
    return left === right ? 0 : left < right ? -thisSign : thisSign;
  }

  /** `BigDecimal#round` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:2473`
   * `BigDecimal_round`): with no argument, or one below 1 and no mode, the
   * rounded value is answered `to_i`; a lone options hash sets only the mode
   * (`check_rounding_mode_option`, `:831`). The rounding is `VpActiveRound`
   * (`:7461`).
   * `BigDecimal.mode` is not ported, so `VpGetRoundMode()` is its initial
   * `ROUND_HALF_UP`, spelled `":default"`. A named mode goes through
   * `check_rounding_mode` (`:879`).
   *
   * @noRailsEquivalent PERMANENT */
  round(): number;
  round(opts: { half?: string | null }): BigDecimal;
  round(n: number): BigDecimal | number;
  round(n: number, mode: string | number | bigint | { half?: string | null }): BigDecimal;
  round(
    ...argv:
      | []
      | [number | { half?: string | null }]
      | [number, string | number | bigint | { half?: string | null }]
  ): BigDecimal | number {
    const checkRoundingModeOption = (opts: { half?: string | null }): string => {
      const mode = opts.half;
      if (mode === undefined || mode === null) return ":default";
      const s = mode.replace(/^:/, "");
      switch (s.length) {
        case 2:
          if (s.toLowerCase() === "up") return ":half_up";
          break;
        case 4:
          if (s.toLowerCase() === "even") return ":half_even";
          else if (s.toLowerCase() === "down") return ":half_down";
          break;
        default:
          break;
      }
      throw new ArgumentError(`invalid rounding mode (${s})`);
    };
    const checkRoundingMode = (v: string | number | bigint): string => {
      if (typeof v !== "string") {
        const num = num2long(v);
        if (num < -32768 || num > 65535) {
          throw new RbRangeError(
            `integer ${num} too ${num < 0 ? "small" : "big"} to convert to \`unsigned short'`,
          );
        }
        const sw = VP_ROUND_MODES[num];
        if (sw === undefined) throw new ArgumentError(`invalid rounding mode (${v})`);
        return sw;
      }
      const id = v.replace(/^:/, "");
      if (!ROUNDING_MODES.has(id)) throw new ArgumentError(`invalid rounding mode (${id})`);
      return v;
    };
    const vpActiveRound = (mode: string, n: number): BigDecimal => {
      const mx = this.prec() * (BASE_FIG + 1);
      if (this.nonFinite !== null) return this.vpAsgn(mx);
      if (n >= this.scale()) return this.vpAsgn(mx);
      const negative = this._sign === "-";
      const f = mode.replace(/^:/, "");
      const exponent = Math.ceil(this.exp / BASE_FIG);
      const frac = "0".repeat(exponent * BASE_FIG - this.exp) + this.digits;
      let nf = n + exponent * BASE_FIG;
      if (nf < 0) {
        if (f !== "ceiling" && f !== "ceil" && f !== "floor") {
          return BigDecimal.fromUnscaled(0n, 0, negative, mx);
        }
        nf = 0;
      }
      const kept = frac.padEnd(nf, "0").slice(0, nf);
      const rest = frac.slice(nf);
      let value = BigInt(kept === "" ? "0" : kept);
      if (roundsAway(rest, kept, negative, mode)) value += 1n;
      if (n < 0) value *= 10n ** BigInt(-n);
      return BigDecimal.fromUnscaled(negative ? -value : value, Math.max(n, 0), negative, mx);
    };
    let iLoc = 0;
    let roundToInt = false;
    let sw = ":default";
    switch (argv.length) {
      case 0:
        iLoc = 0;
        roundToInt = true;
        break;
      case 1:
        if (typeof argv[0] === "object") {
          sw = checkRoundingModeOption(argv[0]);
        } else {
          iLoc = argv[0];
          if (iLoc < 1) roundToInt = true;
        }
        break;
      case 2:
        iLoc = argv[0];
        if (typeof argv[1] === "object") {
          sw = checkRoundingModeOption(argv[1]);
        } else {
          sw = checkRoundingMode(argv[1]);
        }
        break;
    }
    const c = vpActiveRound(sw, iLoc);
    if (roundToInt) return c.toI();
    return c;
  }

  /** @noRailsEquivalent PERMANENT */
  exponent(): number {
    return this.digits === "" ? 0 : this.exp;
  }

  /**
   * Ruby's `BigDecimal#sign` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:3818`
   * `BigDecimal_sign`), answering the `VP_SIGN_*` code
   * (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.h:148-154`).
   *
   * @noRailsEquivalent PERMANENT
   */
  sign(): number {
    const negative = this._sign === "-";
    if (this.nonFinite === "NaN") return VP_SIGN_NaN;
    if (this.nonFinite !== null)
      return negative ? VP_SIGN_NEGATIVE_INFINITE : VP_SIGN_POSITIVE_INFINITE;
    if (this.digits === "") return negative ? VP_SIGN_NEGATIVE_ZERO : VP_SIGN_POSITIVE_ZERO;
    return negative ? VP_SIGN_NEGATIVE_FINITE : VP_SIGN_POSITIVE_FINITE;
  }

  /**
   * Ruby's `BigDecimal#_dump` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:781`
   * `BigDecimal_dump`): `VpMaxPrec(vp)*VpBaseFig()`, a colon, then the bare
   * `to_s`.
   */
  _dump(_dummy?: unknown): string {
    return `${this.#maxPrec * BASE_FIG}:${this.toString("E")}`;
  }

  /**
   * Ruby's `BigDecimal._load` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:805`
   * `BigDecimal_load`), with `VpAlloc`'s `nalloc = Max(nalloc, len)`
   * (`bigdecimal.c:5420-5421`) over the prefix. `str` goes through
   * `StringValueCStr` (`bigdecimal.c:813`), so a binary String loads.
   */
  static _load(str: string | Uint8Array): BigDecimal {
    str = stringValueCStr(str);
    let pch = 0;
    let m = 0;
    while (pch < str.length) {
      const ch = str[pch++];
      if (ch === ":") break;
      if (!(ch >= "0" && ch <= "9")) {
        throw new TypeError("load failed: invalid character in the marshaled string");
      }
      m = m * 10 + Number(ch);
    }
    if (m > BASE_FIG) m -= BASE_FIG;
    const szVal = str.slice(pch);
    const parsed = parse(szVal);
    if (parsed === null) {
      throw new ArgumentError(`invalid value for BigDecimal(): "${szVal}"`);
    }
    const pv = new BigDecimal(szVal);
    if (pv.nonFinite === null) {
      pv.#maxPrec = Math.max(pv.#maxPrec, Math.max(Math.ceil(m / BASE_FIG), 1));
    }
    m = Math.floor(m / BASE_FIG);
    if (m && pv.#maxPrec > m) {
      pv.#maxPrec = m + 1;
    }
    return pv;
  }

  private scale(): number {
    return Math.max(this.digits.length - this.exp, 0);
  }

  private prec(): number {
    if (this.nonFinite !== null || this.digits === "") return 1;
    const nlz10 = Math.ceil(this.exp / BASE_FIG) * BASE_FIG - this.exp;
    return roomof(nlz10 + this.digits.length, BASE_FIG);
  }

  /**
   * `GetAddSubPrec` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:1118`).
   *
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private static _getAddSubPrec(a: BigDecimal, b: BigDecimal): number {
    let mx = a.prec();

    if (a.nonFinite !== null || b.nonFinite !== null) return -1;
    if (mx < b.prec()) mx = b.prec();
    const aExponent = Math.ceil(a.exp / BASE_FIG);
    const bExponent = Math.ceil(b.exp / BASE_FIG);
    if (aExponent !== bExponent) {
      const mxs = mx;
      mx = mx + Math.abs(aExponent - bExponent);
      if (mx < mxs) {
        return 0;
      }
    }
    return mx;
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _unscaled(scale: number): bigint {
    if (this.digits === "") return 0n;
    const magnitude = BigInt(this.digits) * 10n ** BigInt(scale + this.exp - this.digits.length);
    return this._sign === "-" ? -magnitude : magnitude;
  }

  /**
   * `VpAddSub` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:5487`).
   *
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _vpAddSub(b: BigDecimal, operation: 1 | -1, mx: number): BigDecimal {
    if (this.nonFinite !== null || b.nonFinite !== null) {
      const aRank = this.isInfinite() ?? 0;
      const bRank = (b.isInfinite() ?? 0) * operation;
      if (aRank !== 0 && bRank !== 0 && aRank !== bRank) return BigDecimal.NAN.vpAsgn(mx);
      return new BigDecimal((aRank || bRank) > 0 ? "Infinity" : "-Infinity").vpAsgn(mx);
    }
    const scale = Math.max(this.scale(), b.scale());
    const value = this._unscaled(scale) + BigInt(operation) * b._unscaled(scale);
    const negativeZero =
      this.digits === "" &&
      b.digits === "" &&
      this._sign === "-" &&
      (b._sign === "-") === operation > 0;
    return BigDecimal.fromUnscaled(value, scale, value < 0n || negativeZero, mx);
  }

  private vpAsgn(mx: number): BigDecimal {
    const c = new BigDecimal(this);
    c.#maxPrec = roomof(mx, BASE_FIG);
    return c;
  }

  private static fromUnscaled(
    value: bigint,
    scale: number,
    negative: boolean,
    mx: number,
  ): BigDecimal {
    const digits = (negative ? -value : value).toString().padStart(scale + 1, "0");
    const intPart = digits.slice(0, digits.length - scale);
    const fracPart = scale > 0 ? digits.slice(digits.length - scale) : "0";
    return new BigDecimal(`${negative ? "-" : ""}${intPart}.${fracPart}`).vpAsgn(mx);
  }

  /**
   * `BigDecimal.interpret_loosely` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:3762`)
   * over `VpAlloc(..., strict_p = 0)` (`bigdecimal.c:5220`): a value that does not
   * parse is a zero carrying the sign already scanned, unless `_` comes before any
   * digit, which takes `invalid_value`'s unsigned zero.
   *
   * @noRailsEquivalent PERMANENT
   */
  static interpretLoosely(value: string): BigDecimal {
    stringValueCStr(value);
    if (NON_FINITE_REGEX.test(value)) return new BigDecimal(value);
    const [scanned, sign, int = "", frac = "", exp = "0"] = INTERPRET_LOOSELY_REGEX.exec(value)!;
    if (int === "" && frac === "") {
      if (value[scanned.length] === "_" && !/[.ed]/i.test(scanned)) {
        return new BigDecimal("0").vpAsgn(0);
      }
      return new BigDecimal(`${sign}0`).vpAsgn(BASE_FIG);
    }
    return new BigDecimal(`${sign}${int}${frac && `.${frac}`}e${exp}`);
  }

  private toScientific(group: number): string {
    if (this.digits === "") return "0.0";
    const digits = group > 0 ? groupFromLeft(this.digits, group) : this.digits;
    return `0.${digits}e${this.exponent()}`;
  }
}

function roundsAway(rest: string, kept: string, negative: boolean, mode: string): boolean {
  const nonZero = /[1-9]/.test(rest);
  if (!nonZero) return false;
  const first = Number(rest[0]);
  switch (mode.replace(/^:/, "")) {
    case "up":
      return true;
    case "down":
    case "truncate":
      return false;
    case "ceiling":
    case "ceil":
      return !negative;
    case "floor":
      return negative;
    case "half_down":
    case "halfDown":
      return first > 5 || (first === 5 && /[1-9]/.test(rest.slice(1)));
    case "half_even":
    case "halfEven":
    case "banker":
      if (first !== 5) return first > 5;
      if (/[1-9]/.test(rest.slice(1))) return true;
      return Number(kept.slice(-1) || 0) % 2 === 1;
    default:
      return first >= 5;
  }
}

function parseFormat(format: string): {
  signFlag: "" | "+" | " ";
  group: number;
  scientific: boolean;
} {
  const m = format.match(/^([+ ]?)(\d*)([eEfF]?)$/);
  if (!m) return { signFlag: "", group: 0, scientific: false };
  const signFlag = (m[1] as "" | "+" | " ") || "";
  const group = m[2] ? Number(m[2]) : 0;
  const scientific = m[3] === "e" || m[3] === "E";
  return { signFlag, group, scientific };
}

function groupFromRight(s: string, n: number): string {
  let out = "";
  let count = 0;
  for (let i = s.length - 1; i >= 0; i -= 1) {
    out = s[i] + out;
    count += 1;
    if (count % n === 0 && i !== 0) out = ` ${out}`;
  }
  return out;
}

function groupFromLeft(s: string, n: number): string {
  let out = "";
  for (let i = 0; i < s.length; i += 1) {
    if (i > 0 && i % n === 0) out += " ";
    out += s[i];
  }
  return out;
}

function parseRational(value: RationalLike, ndigits: number): Parsed | null {
  if (ndigits <= 0) {
    throw new ArgumentError("can't omit precision for a Rational.");
  }
  const negative = value.numerator < 0n !== value.denominator < 0n;
  const sign: "" | "-" = negative ? "-" : "";
  const n = value.numerator < 0n ? -value.numerator : value.numerator;
  const d = value.denominator < 0n ? -value.denominator : value.denominator;
  if (d === 0n) return null;
  const prec = roomof(ndigits + BASE_FIG * 3, BASE_FIG);
  if (n === 0n) return { sign: "", digits: "", exp: 0, nonFinite: null, maxPrec: prec };

  let fracNeeded: number;
  const intPartDigits = n / d;
  if (intPartDigits > 0n) {
    fracNeeded = Math.max(ndigits - intPartDigits.toString().length, 0) + 2;
  } else {
    fracNeeded = leadingZeroCount(n, d) + ndigits + 2;
  }
  const scaled = ((n * 10n ** BigInt(fracNeeded)) / d).toString();
  const digits = scaled === "0" ? "" : scaled.replace(/0+$/, "");
  if (digits === "") return { sign, digits: "", exp: 0, nonFinite: null, maxPrec: prec };
  return { sign, digits, exp: scaled.length - fracNeeded, nonFinite: null, maxPrec: prec };
}

function leadingZeroCount(n: bigint, d: bigint): number {
  const sn = n.toString();
  const sd = d.toString();
  const zeros = sd.length - sn.length - 1;
  if (zeros < 0) return 0;
  const head = sd.slice(0, sn.length);
  const covers = sn > head || (sn === head && !/[1-9]/.test(sd.slice(sn.length)));
  return covers ? zeros : zeros + 1;
}

/**
 * The `MaxPrec` `VpAlloc` allots a parsed literal
 * (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:5416-5423`); a special
 * value gets one word (`bigdecimal.c:5185-5186`).
 */
function maxPrec(ni: number, nf: number): number {
  return Math.floor((ni + nf + BASE_FIG - 1) / BASE_FIG) + 1;
}

function roomof(x: number, y: number): number {
  return Math.ceil(x / y);
}

function inumMaxPrec(val: bigint): number {
  const negative = val < 0n;
  let uval = negative ? -val : val;
  if (negative ? uval < 2n ** 63n : uval < 2n ** 64n) {
    if (uval < BASE) return 1;
    while (uval % BASE === 0n) uval /= BASE;
    let len = 0;
    for (; uval > 0n; ++len) uval /= BASE;
    return len;
  }
  const str = val.toString();
  return Math.max(maxPrec(uval.toString().length, 0), roomof(str.length + BASE_FIG + 1, BASE_FIG));
}

function floatMaxPrec(digits: string, decpt: number): number {
  let buf = digits.slice(0, BIGDECIMAL_DOUBLE_FIGURES);
  const len10 = buf.length;
  if (decpt > 0) {
    if (decpt < len10) {
      const fracLen10 = len10 - decpt;
      const ntz10 = BASE_FIG - (fracLen10 % BASE_FIG);
      buf += "0".repeat(ntz10);
    } else {
      const exp10 = decpt - len10;
      const ntz10 = exp10 % BASE_FIG;
      buf += "0".repeat(ntz10);
    }
  } else if (decpt === 0) {
    const prec = roomof(len10, BASE_FIG);
    const ntz10 = prec * BASE_FIG - len10;
    buf += "0".repeat(ntz10);
  } else {
    decpt = -decpt;
    const nlz10 = decpt % BASE_FIG;
    const exp = Math.floor(decpt / BASE_FIG);
    const prec = roomof(decpt + len10, BASE_FIG) - exp;
    const ntz10 = prec * BASE_FIG - nlz10 - len10;
    buf = "0".repeat(nlz10) + buf + "0".repeat(ntz10);
  }
  return inumMaxPrec(BigInt(buf));
}

const BIGTENS = [1e16, 1e32, 1e64, 1e128, 1e256];

/**
 * The digits `BigDecimal_dtoa`'s mode 2 rounds half to even
 * (`vendor/ruby/v3.3.11/ext/bigdecimal/missing/dtoa.c:2641`): the exact ones, or the kept
 * ones and a 5 where its floating-point pass (`:2886`) lands within `eps` of a half.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _dtoa(value: number, ndigits: number): string {
  const exact = value.toExponential(99);
  if (ndigits > 14) return exact;

  let d = Math.abs(value);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, d);
  const i = (view.getUint32(0) >>> 20) - 1023;
  view.setUint32(0, (view.getUint32(0) & 0xfffff) | 0x3ff00000);
  let k = Math.floor(
    (view.getFloat64(0) - 1.5) * 0.289529654602168 + 0.1760912590558 + i * 0.301029995663981,
  );
  const kCheck = k < 0 || k > 22;
  if (!kCheck && d < Number(`1e${k}`)) k--;

  let ieps = 2;
  if (k > 0) {
    let ds = Number(`1e${k & 0xf}`);
    let j = k >> 4;
    if (j & 0x10) {
      j &= 0xf;
      d /= 1e256;
      ieps++;
    }
    for (let n = 0; j; j >>= 1, n++) {
      if (j & 1) {
        ieps++;
        ds *= BIGTENS[n];
      }
    }
    d /= ds;
  } else if (k < 0) {
    d *= Number(`1e${-k & 0xf}`);
    for (let j = -k >> 4, n = 0; j; j >>= 1, n++) {
      if (j & 1) {
        ieps++;
        d *= BIGTENS[n];
      }
    }
  }
  if (kCheck && d < 1) {
    d *= 10;
    ieps++;
  }

  const eps = (ieps * d + 7) * 2 ** -52 * Number(`1e${ndigits - 1}`);
  for (let n = 1; ; n++, d *= 10) {
    d -= Math.trunc(d);
    if (d === 0) return exact;
    if (n === ndigits) break;
  }
  if (Math.abs(d - 0.5) > eps) return exact;
  const [mantissa, exponent] = exact.split("e");
  return `${mantissa.slice(0, mantissa.indexOf(".") + ndigits)}5e${exponent}`;
}

function parse(value: string | number | bigint, mx = 0): Parsed | null {
  if (typeof value === "bigint") {
    const negative = value < 0n;
    const magnitude = (negative ? -value : value).toString();
    const digits = magnitude === "0" ? "" : magnitude.replace(/0+$/, "");
    return {
      sign: digits === "" ? "" : negative ? "-" : "",
      digits,
      exp: digits === "" ? 0 : magnitude.length,
      nonFinite: null,
      maxPrec: inumMaxPrec(value),
    };
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    return Number.isNaN(value)
      ? { sign: "", digits: "", exp: 0, nonFinite: "NaN", maxPrec: 1 }
      : { sign: value < 0 ? "-" : "", digits: "", exp: 0, nonFinite: "Infinity", maxPrec: 1 };
  }
  const raw = String(value).replace(/^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g, "");
  if (raw === "") return null;
  const special = NON_FINITE_REGEX.exec(raw);
  if (special !== null) {
    return special[1] !== undefined
      ? { sign: "", digits: "", exp: 0, nonFinite: "NaN", maxPrec: 1 }
      : {
          sign: special[2] === "-" ? "-" : "",
          digits: "",
          exp: 0,
          nonFinite: "Infinity",
          maxPrec: 1,
        };
  }
  let s = raw.replace(/^#/, "");
  let sign: "" | "-" = "";
  if (s.startsWith("-")) {
    sign = "-";
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  const m = s
    .match(/^((?:\d(?:_?\d)*)?)(?:(?:\.(\d(?:_?\d)*))?(?:[eEdD]([+-]?\d(?:_?\d)*))?|_)$/)
    ?.map((part: string | undefined) => part?.replaceAll("_", ""));
  if (!m) return null;
  if (m[1] === "" && (m[2] ?? "") === "") return null;
  const intPart = m[1] || "";
  const fracPart = m[2] ?? "";
  const all = intPart + fracPart;
  const stripped = all.replace(/^0+/, "");
  const digits = stripped.replace(/0+$/, "");
  const prec = Math.max(maxPrec(intPart.length, fracPart.length), roomof(mx, BASE_FIG));
  if (digits === "") return { sign, digits: "", exp: 0, nonFinite: null, maxPrec: prec };
  const e = BigInt(m[3] ?? 0);
  const exp = e + BigInt(intPart.length - (all.length - stripped.length));
  if ((e < 0n ? -e : e) > (2n ** 63n - 1n) / BigInt(BASE_FIG)) {
    return { sign, digits: "", exp: 0, nonFinite: e > 0n ? "Infinity" : null, maxPrec: prec };
  }
  return { sign, digits, exp: Number(exp), nonFinite: null, maxPrec: prec };
}

const INTERPRET_LOOSELY_REGEX =
  /^[ \t\n\v\f\r]*#?([+-]?)(\d(?:_?\d)*)?(?:\.(\d(?:_?\d)*)?)?(?:[eEdD]([+-]?\d(?:_?\d)*))?/;

/**
 * Ruby's `Integer#to_d` (`vendor/ruby/v3.3.11/ext/bigdecimal/lib/bigdecimal/util.rb:23`), with
 * the Float (`:50`), String (`:72`), BigDecimal (`:110`), Rational (`:132`) and nil
 * (`:182`) forms.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function toD(x: unknown, precision?: number): BigDecimal {
  if (typeof x === "string") return BigDecimal.interpretLoosely(x);
  if (x instanceof Uint8Array) return BigDecimal.interpretLoosely(strNew(x));
  if (x == null) return new BigDecimal(0);
  if (x instanceof BigDecimal) return x;
  if (x instanceof Rational && precision === undefined) {
    throw new ArgumentError("wrong number of arguments (given 0, expected 1)");
  }
  return new BigDecimal(x as number, precision);
}

classpaths.set(BigDecimal, { path: "BigDecimal", permanent: true });
TopLevel.BigDecimal = BigDecimal;

/**
 * `GetVpValue(v, 0)` (`vendor/ruby/v3.3.11/ext/bigdecimal/bigdecimal.c:465`): an Integer or a BigDecimal.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _getVpValue(v: unknown): BigDecimal | null {
  if (v instanceof BigDecimal) return v;
  if (rbIntegerTypeP(v)) {
    return new BigDecimal(v);
  }
  return null;
}
