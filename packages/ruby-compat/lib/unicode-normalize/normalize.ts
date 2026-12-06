import { ArgumentError } from "../argument-error.js";
import { classModule } from "../class-module.js";
import { Hash } from "../hash.js";
import { rbObjAsString, TopLevel } from "../object.js";
import * as tables from "./tables.js";

/**
 * `UnicodeNormalize` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:24`), over
 * the Unicode 15.0 tables MRI ships rather than the engine's ICU ones. Its constants
 * are seated by `rbRequire`, which `unicode_normalize_common`
 * calls on the first normalization, as `rb_require` loads the file.
 *
 * @noRailsEquivalent PERMANENT
 */
export class UnicodeNormalize {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /**
   * `MAX_HASH_LENGTH` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:26`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly MAX_HASH_LENGTH = 18000;

  /**
   * `REGEXP_D` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:29`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static REGEXP_D: RegExp;
  /**
   * `REGEXP_C` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:30`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static REGEXP_C: RegExp;
  /**
   * `REGEXP_K` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:31`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static REGEXP_K: RegExp;
  /**
   * `NF_HASH_D` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:32`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static NF_HASH_D: Hash<string, string>;
  /**
   * `NF_HASH_C` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:36`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static NF_HASH_C: Hash<string, string>;
  /**
   * `CLASS_TABLE` (`vendor/ruby/v3.3.11/lib/unicode_normalize/tables.rb:2435`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static CLASS_TABLE: Record<string, number>;
  /**
   * `DECOMPOSITION_TABLE` (`vendor/ruby/v3.3.11/lib/unicode_normalize/tables.rb:2437`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static DECOMPOSITION_TABLE: Record<string, string>;
  /**
   * `KOMPATIBLE_TABLE` (`vendor/ruby/v3.3.11/lib/unicode_normalize/tables.rb:4501`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static KOMPATIBLE_TABLE: Record<string, string>;
  /**
   * `COMPOSITION_TABLE` (`vendor/ruby/v3.3.11/lib/unicode_normalize/tables.rb:8316`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static COMPOSITION_TABLE: Record<string, string>;

  /**
   * `SBASE` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:44`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly SBASE = 0xac00;
  /**
   * `LBASE` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:45`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly LBASE = 0x1100;
  /**
   * `VBASE` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:46`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly VBASE = 0x1161;
  /**
   * `TBASE` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:47`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly TBASE = 0x11a7;
  /**
   * `LCOUNT` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:48`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly LCOUNT = 19;
  /**
   * `VCOUNT` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:49`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly VCOUNT = 21;
  /**
   * `TCOUNT` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:50`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly TCOUNT = 28;
  /**
   * `NCOUNT` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:51`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly NCOUNT = UnicodeNormalize.VCOUNT * UnicodeNormalize.TCOUNT;
  /**
   * `SCOUNT` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:52`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static readonly SCOUNT = UnicodeNormalize.LCOUNT * UnicodeNormalize.NCOUNT;

  /**
   * `UnicodeNormalize.hangul_decomp_one` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:59`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static hangulDecompOne(target: string): string {
    const { SBASE, LBASE, VBASE, TBASE, SCOUNT, NCOUNT, TCOUNT } = UnicodeNormalize;
    const syllableIndex = target.codePointAt(0)! - SBASE;
    if (syllableIndex < 0 || syllableIndex >= SCOUNT) return target;
    const l = LBASE + Math.floor(syllableIndex / NCOUNT);
    const v = VBASE + Math.floor((syllableIndex % NCOUNT) / TCOUNT);
    const t = TBASE + (syllableIndex % TCOUNT);
    return (
      String.fromCodePoint(...(t === TBASE ? [l, v] : [l, v, t])) + [...target].slice(1).join("")
    );
  }

  /**
   * `UnicodeNormalize.hangul_comp_one` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:68`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static hangulCompOne(string: string): string {
    const { SBASE, LBASE, VBASE, TBASE, LCOUNT, VCOUNT, TCOUNT } = UnicodeNormalize;
    const chars = [...string];
    const length = chars.length;
    let lead: number, vowel: number, trail: number;
    if (
      length > 1 &&
      0 <= (lead = chars[0].codePointAt(0)! - LBASE) &&
      lead < LCOUNT &&
      0 <= (vowel = chars[1].codePointAt(0)! - VBASE) &&
      vowel < VCOUNT
    ) {
      const leadVowel = SBASE + (lead * VCOUNT + vowel) * TCOUNT;
      if (length > 2 && 0 < (trail = chars[2].codePointAt(0)! - TBASE) && trail < TCOUNT) {
        return String.fromCodePoint(leadVowel + trail) + chars.slice(3).join("");
      } else {
        return String.fromCodePoint(leadVowel) + chars.slice(2).join("");
      }
    } else {
      return string;
    }
  }

  /**
   * `UnicodeNormalize.canonical_ordering_one` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:84`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static canonicalOrderingOne(string: string): string {
    let result = "";
    const unordered: number[] = [];
    const chars = [...string];
    const n = chars.length;
    chars.forEach((char, i) => {
      const ccc = UnicodeNormalize.CLASS_TABLE[char] ?? 0;
      if (ccc === 0) {
        unordered.sort((a, b) => a - b).forEach((i) => (result += chars[i % n]));
        unordered.length = 0;
        result += char;
      } else {
        unordered.push(ccc * n + i);
      }
    });
    unordered.sort((a, b) => a - b).forEach((i) => (result += chars[i % n]));
    return result;
  }

  /**
   * `UnicodeNormalize.nfd_one` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:104`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static nfdOne(string: string): string {
    string = [...string].map((c) => UnicodeNormalize.DECOMPOSITION_TABLE[c] ?? c).join("");
    return UnicodeNormalize.canonicalOrderingOne(UnicodeNormalize.hangulDecompOne(string));
  }

  /**
   * `UnicodeNormalize.nfc_one` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:109`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static nfcOne(string: string): string {
    const { CLASS_TABLE, COMPOSITION_TABLE } = UnicodeNormalize;
    const nfdString = [...UnicodeNormalize.nfdOne(string)];
    let start = nfdString[0];
    let lastClass = (CLASS_TABLE[start] ?? 0) - 1;
    let accents = "";
    let composite: string | undefined;
    for (const accent of nfdString.slice(1)) {
      const accentClass = CLASS_TABLE[accent] ?? 0;
      if (lastClass < accentClass && (composite = COMPOSITION_TABLE[start + accent]) != null) {
        start = composite;
      } else {
        accents += accent;
        lastClass = accentClass;
      }
    }
    return UnicodeNormalize.hangulCompOne(start + accents);
  }

  /**
   * `UnicodeNormalize.normalize` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:126`), the UTF-8 arm. A Symbol is a
   * `":name"` string, so `"#{form}"` drops its colon.
   *
   * @noRailsEquivalent PERMANENT
   */
  static normalize(string: string, form: unknown = ":nfc"): string {
    const { REGEXP_C, REGEXP_D, REGEXP_K, NF_HASH_C, NF_HASH_D, KOMPATIBLE_TABLE } =
      UnicodeNormalize;
    switch (form) {
      case ":nfc":
        return string.replace(REGEXP_C, (m) => NF_HASH_C.get(m)!);
      case ":nfd":
        return string.replace(REGEXP_D, (m) => NF_HASH_D.get(m)!);
      case ":nfkc":
        return string
          .replace(REGEXP_K, (m) => KOMPATIBLE_TABLE[m])
          .replace(REGEXP_C, (m) => NF_HASH_C.get(m)!);
      case ":nfkd":
        return string
          .replace(REGEXP_K, (m) => KOMPATIBLE_TABLE[m])
          .replace(REGEXP_D, (m) => NF_HASH_D.get(m)!);
      default:
        throw new ArgumentError(
          `Invalid normalization form ${rbObjAsString(form).replace(/^:/, "")}.`,
        );
    }
  }

  /**
   * `UnicodeNormalize.normalized?` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:151`), the UTF-8 arm.
   *
   * @noRailsEquivalent PERMANENT
   */
  static isNormalized(string: string, form: unknown = ":nfc"): boolean {
    const { REGEXP_C, REGEXP_D, REGEXP_K, NF_HASH_C, NF_HASH_D } = UnicodeNormalize;
    switch (form) {
      case ":nfc":
        for (const [match] of string.matchAll(REGEXP_C)) {
          if (NF_HASH_C.get(match) !== match) return false;
        }
        return true;
      case ":nfd":
        for (const [match] of string.matchAll(REGEXP_D)) {
          if (NF_HASH_D.get(match) !== match) return false;
        }
        return true;
      case ":nfkc":
        return UnicodeNormalize.isNormalized(string, ":nfc") && string.search(REGEXP_K) === -1;
      case ":nfkd":
        return UnicodeNormalize.isNormalized(string, ":nfd") && string.search(REGEXP_K) === -1;
      default:
        throw new ArgumentError(
          `Invalid normalization form ${rbObjAsString(form).replace(/^:/, "")}.`,
        );
    }
  }
  /**
   * `rb_require("unicode_normalize/normalize.rb")` (`vendor/ruby/v3.3.11/string.c:11390`):
   * the body of `normalize.rb:28-39`, with the `tables.rb` it requires, run once.
   *
   * @noRailsEquivalent PERMANENT
   */
  static rbRequire(): void {
    UnicodeNormalize.CLASS_TABLE = JSON.parse(tables.CLASS_TABLE);
    UnicodeNormalize.DECOMPOSITION_TABLE = JSON.parse(tables.DECOMPOSITION_TABLE);
    UnicodeNormalize.KOMPATIBLE_TABLE = JSON.parse(tables.KOMPATIBLE_TABLE);
    UnicodeNormalize.COMPOSITION_TABLE = JSON.parse(tables.COMPOSITION_TABLE);
    UnicodeNormalize.REGEXP_D = new RegExp(JSON.parse(tables.REGEXP_D_STRING), "gu");
    UnicodeNormalize.REGEXP_C = new RegExp(JSON.parse(tables.REGEXP_C_STRING), "gu");
    UnicodeNormalize.REGEXP_K = new RegExp(JSON.parse(tables.REGEXP_K_STRING), "gu");
    UnicodeNormalize.NF_HASH_D = new Hash<string, string>((hash, key) => {
      if (hash.length() > UnicodeNormalize.MAX_HASH_LENGTH) hash.shift();
      hash.set(key, UnicodeNormalize.nfdOne(key));
      return hash.get(key)!;
    });
    UnicodeNormalize.NF_HASH_C = new Hash<string, string>((hash, key) => {
      if (hash.length() > UnicodeNormalize.MAX_HASH_LENGTH) hash.shift();
      hash.set(key, UnicodeNormalize.nfcOne(key));
      return hash.get(key)!;
    });
  }
}

TopLevel.UnicodeNormalize = UnicodeNormalize;
