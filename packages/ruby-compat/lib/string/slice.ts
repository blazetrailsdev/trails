import { Range } from "../range.js";
import { num2long } from "./support.js";

/**
 * Ruby core `String#slice!` (`vendor/ruby/v3.3.11/string.c:5588` `rb_str_slice_bang`): the
 * substring `str[*args]` selects — an Integer index, an index and length, a
 * `Range`, a `Regexp` (with an optional capture) or a String — removed from
 * the receiver. A JS string is immutable, so the remaining string is returned
 * beside the slice, and `null` stands for Ruby's nil when nothing is selected.
 * An ASCII-8BIT receiver, a `Uint8Array`, is sliced by byte.
 *
 * @noRailsEquivalent PERMANENT
 */
export function sliceBang(
  string: Uint8Array,
  ...args: [number] | [number, number] | [Range<number | null>]
): [Uint8Array | null, Uint8Array];
/** @noRailsEquivalent PERMANENT — Ruby core `String#slice!` (`vendor/ruby/v3.3.11/string.c:5588`). */
export function sliceBang(
  string: string,
  ...args:
    | [number]
    | [number, number]
    | [Range<number | null>]
    | [RegExp, (number | string)?]
    | [string]
    | [number | Range<number | null> | RegExp | string]
): [string | null, string];
/** @noRailsEquivalent PERMANENT — Ruby core `String#slice!` (`vendor/ruby/v3.3.11/string.c:5588`). */
export function sliceBang(
  string: string | Uint8Array,
  ...args:
    | [number]
    | [number, number]
    | [Range<number | null>]
    | [RegExp, (number | string)?]
    | [string]
    | [number | Range<number | null> | RegExp | string]
): [string | Uint8Array | null, string | Uint8Array] {
  const [arg, arg2] = args;
  if (arg instanceof RegExp && typeof string === "string") {
    const m = new RegExp(arg.source, arg.flags.replace(/[gyd]/g, "") + "d").exec(string);
    const capture = arg2 ?? 0;
    const text =
      m?.[capture as number] ?? (typeof capture === "string" ? m?.groups?.[capture] : undefined);
    const span =
      typeof capture === "string" ? m?.indices?.groups?.[capture] : m?.indices?.[capture];
    if (text == null || span == null) return [null, string];
    return [text, string.slice(0, span[0]) + string.slice(span[1])];
  }
  if (args.length === 1 && typeof arg === "string" && typeof string === "string") {
    const index = string.indexOf(arg);
    if (index === -1) return [null, string];
    return [arg, string.slice(0, index) + string.slice(index + arg.length)];
  }
  const indx = arg as number | Range<number | null>;
  const chars = typeof string === "string" ? [...string] : [];
  const n = typeof string === "string" ? chars.length : string.length;
  let start: number;
  let len: number;
  if (arg2 !== undefined) {
    start = num2long(indx);
    if (start < 0) start += n;
    len = num2long(arg2);
    if (start < 0 || start > n || len < 0) return [null, string];
  } else if (indx instanceof Range) {
    start = indx.begin ?? 0;
    let end = indx.end ?? -1;
    if (start < 0) start += n;
    if (start < 0 || start > n) return [null, string];
    if (end < 0) end += n;
    if (indx.excludeEnd && indx.end !== null) end -= 1;
    len = Math.max(end - start + 1, 0);
  } else {
    start = indx < 0 ? indx + n : indx;
    if (start < 0 || start >= n) return [null, string];
    len = 1;
  }
  if (typeof string !== "string") {
    const end = Math.min(start + len, n);
    const rest = new Uint8Array(n - (end - start));
    rest.set(string.subarray(0, start));
    rest.set(string.subarray(end), start);
    return [string.slice(start, end), rest];
  }
  const sliced = chars.splice(start, len).join("");
  return [sliced, chars.join("")];
}

/**
 * Ruby core `String#slice` / `String#[]` (`vendor/ruby/v3.3.11/string.c:5282`
 * `rb_str_aref_m`): the substring `sliceBang` would remove, with the receiver
 * left as it is. A receiver that is not a JS string, such as a `Chars`, answers
 * its own `slice`.
 *
 * @noRailsEquivalent PERMANENT
 */
export function strSlice(
  str: string | { slice(...args: unknown[]): unknown },
  ...args:
    | [number]
    | [number, number]
    | [Range<number | null>]
    | [RegExp, (number | string)?]
    | [string]
    | [number | Range<number | null> | RegExp | string]
): string | null {
  if (typeof str !== "string") return str.slice(...args) as string | null;
  return sliceBang(str, ...args)[0];
}
