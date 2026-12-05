import { RangeError } from "./range-error.js";
import { rbStrBytesize } from "./string/byte-methods.js";

const HEADONLY = new WeakMap<RegExp, RegExp>();
const SEARCH = new WeakMap<RegExp, RegExp>();
const REGS = new WeakMap<StringScanner, RegExpExecArray | null>();
const PREV = new WeakMap<StringScanner, [number, number]>();

/**
 * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:1667` `rb_define_class("StringScanner", rb_cObject)`.
 *
 * @noRailsEquivalent PERMANENT
 */
export class StringScanner {
  #str: string;
  #curr = 0;
  #pos = 0;
  #unaligned = false;

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:233` `strscan_initialize`.
   *
   * @noRailsEquivalent PERMANENT
   */
  constructor(str: string) {
    this.#str = str;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:357` `strscan_get_string`.
   *
   * @noRailsEquivalent PERMANENT
   */
  get string(): string {
    return this.#str;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:372` `strscan_set_string`, which
   * also resets the scan pointer and clears the match.
   *
   * @noRailsEquivalent PERMANENT
   */
  set string(str: string) {
    this.#str = str;
    this.#curr = 0;
    this.#pos = 0;
    this.#unaligned = false;
    REGS.set(this, null);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:314` `strscan_reset`.
   *
   * @noRailsEquivalent PERMANENT
   */
  reset(): this {
    this.#curr = 0;
    this.#pos = 0;
    this.#unaligned = false;
    REGS.set(this, null);
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:423` `strscan_get_pos`.
   *
   * @noRailsEquivalent PERMANENT
   */
  get pos(): number {
    return this.#pos;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:463` `strscan_set_pos`: `n` is
   * a byte offset, stored as given. A JS string has no position inside a
   * character, so a scan resumes at the next character boundary.
   *
   * @inventedArm loop — PERMANENT
   * @noRailsEquivalent PERMANENT
   */
  set pos(v: number) {
    const len = rbStrBytesize(this.#str);
    let i = v;
    if (i < 0) i += len;
    if (i < 0) throw new RangeError("index out of range");
    if (i > len) throw new RangeError("index out of range");
    let curr = 0;
    let bytes = 0;
    for (const c of this.#str) {
      if (bytes >= i) break;
      bytes += rbStrBytesize(c);
      curr += c.length;
    }
    this.#curr = curr;
    this.#pos = i;
    this.#unaligned = bytes !== i;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:441` `strscan_get_charpos`:
   * `rb_enc_strlen` of the scanned part, its length in characters.
   *
   * @noRailsEquivalent PERMANENT
   */
  charpos(): number {
    let n = 0;
    for (const _c of this.#str.slice(0, this.#curr)) n++;
    return n;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:681` `strscan_scan`. The match
   * runs over the rest of the string (`strscan_do_scan`, `:605`), so `^` and
   * `\A` anchor at the scan pointer.
   *
   * @inventedArm if — PERMANENT
   * @noRailsEquivalent PERMANENT
   */
  scan(pattern: RegExp): string | null {
    if (this.#str.length - this.#curr < 0) return null;
    let re = HEADONLY.get(pattern);
    if (re === undefined) {
      re = new RegExp(pattern.source, `${pattern.flags.replace(/[gy]/g, "")}y`);
      HEADONLY.set(pattern, re);
    }
    re.lastIndex = 0;
    const m = re.exec(this.#str.slice(this.#curr));
    REGS.set(this, m);
    if (m === null) return null;
    if (this.#unaligned) {
      this.#pos = rbStrBytesize(this.#str.slice(0, this.#curr));
      this.#unaligned = false;
    }
    PREV.set(this, [this.#curr, this.#pos]);
    this.#curr += m[0].length;
    this.#pos += rbStrBytesize(m[0]);
    return m[0];
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:884` `strscan_getch`.
   *
   * @noRailsEquivalent PERMANENT
   */
  getch(): string | null {
    if (this.isEos()) {
      REGS.set(this, null);
      return null;
    }
    return this.scan(/[\s\S]/u);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:1000` `strscan_unscan`.
   *
   * @noRailsEquivalent PERMANENT
   */
  unscan(): this {
    if (!REGS.get(this)) throw new Error("unscan failed: previous match record not exist");
    [this.#curr, this.#pos] = PREV.get(this)!;
    REGS.set(this, null);
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:778` `strscan_scan_until`: the
   * match is searched for over the rest of the string (`strscan_do_scan`,
   * `:605`, with `headonly` false), and the answer runs from the old scan
   * pointer to the end of the match.
   *
   * @inventedArm if — PERMANENT
   * @noRailsEquivalent PERMANENT
   */
  scanUntil(pattern: RegExp): string | null {
    let re = SEARCH.get(pattern);
    if (re === undefined) {
      re = new RegExp(pattern.source, `${pattern.flags.replace(/[gy]/g, "")}g`);
      SEARCH.set(pattern, re);
    }
    const rest = this.#str.slice(this.#curr);
    re.lastIndex = 0;
    const m = re.exec(rest);
    REGS.set(this, m);
    if (m === null) return null;
    if (this.#unaligned) {
      this.#pos = rbStrBytesize(this.#str.slice(0, this.#curr));
      this.#unaligned = false;
    }
    const prev = this.#curr;
    PREV.set(this, [prev, this.#pos]);
    this.#curr += m.index + m[0].length;
    const scanned = this.#str.slice(prev, this.#curr);
    this.#pos += rbStrBytesize(scanned);
    return scanned;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:797` `strscan_exist_p`: a
   * search over the rest of the string (`strscan_do_scan` with `succptr` and
   * `getstr` false) that records the match but leaves the scan pointer, and
   * answers the distance from it to the end of the match.
   *
   * @noRailsEquivalent PERMANENT
   */
  isExist(pattern: RegExp): number | null {
    let re = SEARCH.get(pattern);
    if (re === undefined) {
      re = new RegExp(pattern.source, `${pattern.flags.replace(/[gy]/g, "")}g`);
      SEARCH.set(pattern, re);
    }
    re.lastIndex = 0;
    const m = re.exec(this.#str.slice(this.#curr));
    REGS.set(this, m);
    if (m === null) return null;
    return m.index + m[0].length;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:1132` `strscan_matched_size`.
   *
   * @noRailsEquivalent PERMANENT
   */
  matchedSize(): number | null {
    const regs = REGS.get(this) ?? null;
    if (regs === null) return null;
    return rbStrBytesize(regs[0]);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:1186` `strscan_aref`, `StringScanner#[]`
   * by group number.
   *
   * @noRailsEquivalent PERMANENT
   */
  get(idx: number): string | null {
    const regs = REGS.get(this) ?? null;
    if (regs === null) return null;
    let i = idx;
    if (i < 0) i += regs.length;
    if (i < 0) return null;
    if (i >= regs.length) return null;
    return regs[i] ?? null;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:723` `strscan_skip`.
   *
   * @noRailsEquivalent PERMANENT
   */
  skip(pattern: RegExp): number | null {
    const matched = this.scan(pattern);
    return matched === null ? null : rbStrBytesize(matched);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:962` `strscan_peek`.
   *
   * @noRailsEquivalent PERMANENT
   */
  peek(len: number): string {
    return this.#str.slice(this.#curr, this.#curr + len);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:1046` `strscan_eos_p`.
   *
   * @noRailsEquivalent PERMANENT
   */
  isEos(): boolean {
    return this.#curr >= this.#str.length;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:332` `strscan_terminate`.
   *
   * @noRailsEquivalent PERMANENT
   */
  terminate(): this {
    this.#curr = this.#str.length;
    this.#pos = rbStrBytesize(this.#str);
    this.#unaligned = false;
    REGS.set(this, null);
    return this;
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:1109` `strscan_matched`.
   *
   * @noRailsEquivalent PERMANENT
   */
  matched(): string | null {
    const regs = REGS.get(this) ?? null;
    if (regs === null) return null;
    return regs[0];
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:1320` `strscan_pre_match`.
   *
   * @noRailsEquivalent PERMANENT
   */
  preMatch(): string | null {
    const regs = REGS.get(this) ?? null;
    if (regs === null) return null;
    return this.#str.slice(0, this.#curr - regs[0].length);
  }

  /**
   * `vendor/ruby/v3.3.11/ext/strscan/strscan.c:1357` `strscan_rest`.
   *
   * @noRailsEquivalent PERMANENT
   */
  rest(): string {
    return this.#str.slice(this.#curr);
  }
}
