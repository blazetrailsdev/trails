import { ArgumentError } from "./argument-error.js";
import { rbBuiltinClassName, rbInspect, rbObjClassname } from "./object.js";

const DECIMAL_REGEX =
  /^[+-]?(?:\d(?:_?\d)*(?:\.\d(?:_?\d)*)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?$/;

const HEXADECIMAL_REGEX =
  /^([+-]?)0[xX]([\da-fA-F](?:_?[\da-fA-F])*)(?:\.([\da-fA-F](?:_?[\da-fA-F])*))?(?:[pP]([+-]?\d+))?$/;

const DIGIT_SEPARATOR_REGEX = /_/g;

/**
 * `vendor/ruby/v3.3.11/object.c:3605` `rb_convert_to_float` with `raise_exception`
 * true, or nil for any error under `exception: false`. A Numeric answers itself, a
 * String is parsed by `rb_str_to_dbl` and raises `ArgumentError` when it does
 * not parse, and anything else is converted through `to_f`, raising
 * `TypeError` when the value does not define one.
 *
 * `rb_cstr_to_dbl` strips surrounding whitespace and then requires the WHOLE
 * remainder to match Ruby's float grammar, so the parse is validated against
 * that grammar rather than delegated to `Number()`, which reads `0b…`, `0o…`,
 * `"Infinity"`, `"NaN"`, `"5."` and `"1e"` that Ruby rejects and rejects the
 * `1_000` separators and `0x1p3` hex floats Ruby reads.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `Kernel#Float`
 * (`vendor/ruby/v3.3.11/object.c:3648`), which Rails calls without defining, so there
 * is no Ruby file in any gem for the port to mirror.
 */
export function kernelFloat(val: unknown): number;
/** `Kernel#Float` with `exception: false` (`vendor/ruby/v3.3.11/object.c:3648`).
 * @noRailsEquivalent PERMANENT */
export function kernelFloat(val: unknown, options: { exception: false }): number | null;
/** `Kernel#Float` (`vendor/ruby/v3.3.11/object.c:3648`).
 * @noRailsEquivalent PERMANENT */
export function kernelFloat(
  val: unknown,
  { exception = true }: { exception?: boolean } = {},
): number | null {
  if (!exception) {
    try {
      return kernelFloat(val);
    } catch {
      return null;
    }
  }
  if (typeof val === "number") return val;
  if (val instanceof Number) return val.valueOf();
  if (typeof val === "bigint") return Number(val);
  if (typeof val === "string") {
    if (val.includes("\0")) throw new ArgumentError("string for Float contains null byte");
    const str = val.replace(/^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g, "");
    if (DECIMAL_REGEX.test(str)) return Number(str.replace(DIGIT_SEPARATOR_REGEX, ""));
    const hex = HEXADECIMAL_REGEX.exec(str);
    if (hex !== null) return hexFloat(hex);
    throw new ArgumentError(
      `invalid value for Float(): ${rbInspect(new TextEncoder().encode(val))}`,
    );
  }
  if (val !== null && val !== undefined && typeof val === "object") {
    const toF = (val as { toF?: unknown }).toF;
    if (typeof toF === "function") {
      const v: unknown = (toF as () => unknown).call(val);
      if (typeof v === "number" || v instanceof Number) return v.valueOf();
      const cname = rbBuiltinClassName(val);
      throw new TypeError(
        `can't convert ${cname} to Float (${cname}#to_f gives ${rbObjClassname(v)})`,
      );
    }
  }
  throw new TypeError(`can't convert ${rbBuiltinClassName(val)} into Float`);
}

function hexFloat(hex: RegExpExecArray): number {
  const [, sign, intDigits, fracDigits, exponent] = hex;
  const digits = intDigits.replace(DIGIT_SEPARATOR_REGEX, "");
  const frac = (fracDigits ?? "").replace(DIGIT_SEPARATOR_REGEX, "");
  const mantissa = Number.parseInt(digits + frac, 16) / 16 ** frac.length;
  const scaled = mantissa * 2 ** Number(exponent ?? "0");
  return sign === "-" ? -scaled : scaled;
}
