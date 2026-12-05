import { CR_ALPHA, CR_DIGIT, onigIsInCodeRange } from "../onigmo-ctype.js";

type Neighbor = "notChar" | "found" | "wrapped";

const isAsciiAlpha = (c: number): boolean => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
const isAsciiDigit = (c: number): boolean => c >= 48 && c <= 57;
/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
const _isSurrogate = (c: number): boolean => c >= 0xd800 && c <= 0xdfff;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _utf8WidthBounds(cp: number): [number, number] {
  if (cp < 0x80) return [0x00, 0x7f];
  if (cp < 0x800) return [0x80, 0x7ff];
  if (cp < 0x10000) return [0x800, 0xffff];
  return [0x10000, 0x10ffff];
}

/**
 * `enc_succ_char` (`vendor/ruby/v3.3.11/string.c:4631`) for one UTF-8 character: the
 * next valid character of the same encoded length, or, past the last one, the
 * width's first valid character and `wrapped`.
 */
function encSuccChar(p: { c: number }): Neighbor {
  const [min, max] = _utf8WidthBounds(p.c);
  if (p.c >= max) {
    p.c = min;
    return "wrapped";
  }
  p.c++;
  if (_isSurrogate(p.c)) p.c = 0xe000;
  return "found";
}

/** `enc_pred_char` (`vendor/ruby/v3.3.11/string.c:4680`) for one UTF-8 character. */
function encPredChar(p: { c: number }): Neighbor {
  const [min] = _utf8WidthBounds(p.c);
  if (p.c <= min) return "wrapped";
  p.c--;
  if (_isSurrogate(p.c)) p.c = 0xd7ff;
  return "found";
}

/** `enc_succ_alnum_char` (`vendor/ruby/v3.3.11/string.c:4737`). */
function encSuccAlnumChar(p: { c: number }, carry: { c: number }): Neighbor {
  const maxGaps = 1;
  let ret: Neighbor;
  let ctype: readonly number[];
  if (onigIsInCodeRange(CR_DIGIT, p.c)) ctype = CR_DIGIT;
  else if (onigIsInCodeRange(CR_ALPHA, p.c)) ctype = CR_ALPHA;
  else return "notChar";

  let save = p.c;
  for (let attempt = 0; attempt <= maxGaps; ++attempt) {
    ret = encSuccChar(p);
    if (ret === "found" && onigIsInCodeRange(ctype, p.c)) return "found";
  }
  p.c = save;
  let range = 1;
  while (true) {
    save = p.c;
    ret = encPredChar(p);
    if (ret === "found") {
      if (!onigIsInCodeRange(ctype, p.c)) {
        p.c = save;
        break;
      }
    } else {
      p.c = save;
      break;
    }
    range++;
  }
  if (range === 1) return "notChar";

  if (ctype !== CR_DIGIT) {
    carry.c = p.c;
    return "wrapped";
  }

  carry.c = p.c;
  encSuccChar(carry);
  return "wrapped";
}

/**
 * `String#succ` (`vendor/ruby/v3.3.11/string.c:4868` `rb_str_succ`, `str_succ`): the
 * rightmost alphanumeric is incremented within its Onigmo DIGIT or ALPHA class
 * (Unicode 15.0), carrying leftward; a
 * string with no alphanumeric increments its rightmost character.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — Ruby core `String#succ`
 * (`vendor/ruby/v3.3.11/string.c:4868` `rb_str_succ`), which Rails inherits rather
 * than defines.
 */
export function succ(s: string): string {
  const str = Array.from(s, (ch) => ch.codePointAt(0)!);
  let lastAlnum = -1;
  let foundAlnum = false;
  const carry = { c: 1 };
  let carryPos = 0;
  let neighbor: Neighbor = "found";

  if (str.length === 0) return s;

  for (let i = str.length - 1; i >= 0; i--) {
    if (neighbor === "notChar" && lastAlnum !== -1) {
      const last = str[lastAlnum];
      if (
        isAsciiAlpha(last)
          ? isAsciiDigit(str[i])
          : isAsciiDigit(last)
            ? isAsciiAlpha(str[i])
            : false
      ) {
        break;
      }
    }
    const p = { c: str[i] };
    neighbor = encSuccAlnumChar(p, carry);
    str[i] = p.c;
    if (neighbor === "notChar") continue;
    if (neighbor === "found") return String.fromCodePoint(...str);
    lastAlnum = i;
    foundAlnum = true;
    carryPos = i;
  }
  if (!foundAlnum) {
    for (let i = str.length - 1; i >= 0; i--) {
      const tmp = { c: str[i] };
      if (encSuccChar(tmp) === "found") {
        str[i] = tmp.c;
        return String.fromCodePoint(...str);
      }
      str[i] = tmp.c;
      carryPos = i;
    }
  }
  str.splice(carryPos, 0, carry.c);
  return String.fromCodePoint(...str);
}
