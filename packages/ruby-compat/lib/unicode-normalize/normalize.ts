import { ArgumentError } from "../argument-error.js";
import {
  CLASS_TABLE,
  COMPOSITION_TABLE,
  DECOMPOSITION_TABLE,
  KOMPATIBLE_TABLE,
  REGEXP_C_STRING,
  REGEXP_D_STRING,
  REGEXP_K_STRING,
} from "./tables.js";

const MAX_HASH_LENGTH = 18000;

const REGEXP_D = new RegExp(REGEXP_D_STRING, "gu");
const REGEXP_C = new RegExp(REGEXP_C_STRING, "gu");
const REGEXP_K = new RegExp(REGEXP_K_STRING, "gu");

function hashDefault(
  hash: Map<string, string>,
  key: string,
  block: (key: string) => string,
): string {
  const stored = hash.get(key);
  if (stored !== undefined) return stored;
  if (hash.size > MAX_HASH_LENGTH) hash.delete(hash.keys().next().value!);
  const value = block(key);
  hash.set(key, value);
  return value;
}

const NF_HASH_D = new Map<string, string>();
const NF_HASH_C = new Map<string, string>();

const SBASE = 0xac00;
const LBASE = 0x1100;
const VBASE = 0x1161;
const TBASE = 0x11a7;
const LCOUNT = 19;
const VCOUNT = 21;
const TCOUNT = 28;
const NCOUNT = VCOUNT * TCOUNT;
const SCOUNT = LCOUNT * NCOUNT;

function classTable(char: string): number {
  return CLASS_TABLE[char] ?? 0;
}

function hangulDecompOne(target: string): string {
  const syllableIndex = target.codePointAt(0)! - SBASE;
  if (syllableIndex < 0 || syllableIndex >= SCOUNT) return target;
  const l = LBASE + Math.floor(syllableIndex / NCOUNT);
  const v = VBASE + Math.floor((syllableIndex % NCOUNT) / TCOUNT);
  const t = TBASE + (syllableIndex % TCOUNT);
  return (
    String.fromCodePoint(...(t === TBASE ? [l, v] : [l, v, t])) + [...target].slice(1).join("")
  );
}

function hangulCompOne(string: string): string {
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

function canonicalOrderingOne(string: string): string {
  let result = "";
  const unordered: number[] = [];
  const chars = [...string];
  const n = chars.length;
  chars.forEach((char, i) => {
    const ccc = classTable(char);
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

function nfdOne(string: string): string {
  string = [...string].map((c) => DECOMPOSITION_TABLE[c] ?? c).join("");
  return canonicalOrderingOne(hangulDecompOne(string));
}

function nfcOne(string: string): string {
  const nfdString = [...nfdOne(string)];
  let start = nfdString[0];
  let lastClass = classTable(start) - 1;
  let accents = "";
  let composite: string | undefined;
  for (const accent of nfdString.slice(1)) {
    const accentClass = classTable(accent);
    if (lastClass < accentClass && (composite = COMPOSITION_TABLE[start + accent]) != null) {
      start = composite;
    } else {
      accents += accent;
      lastClass = accentClass;
    }
  }
  return hangulCompOne(start + accents);
}

function nfHashD(key: string): string {
  return hashDefault(NF_HASH_D, key, nfdOne);
}

function nfHashC(key: string): string {
  return hashDefault(NF_HASH_C, key, nfcOne);
}

function kompatibleTable(key: string): string {
  return KOMPATIBLE_TABLE[key] ?? "";
}

function formName(form: string): string {
  return typeof form === "string" && form.startsWith(":") ? form.slice(1) : String(form);
}

/**
 * `UnicodeNormalize.normalize` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:126`),
 * the UTF-8 arm, over MRI's Unicode 15.0 tables rather than the engine's ICU ones.
 *
 * @nativeForm String.prototype.normalize
 * @noRailsEquivalent PERMANENT
 */
export function normalize(string: string, form: string = ":nfc"): string {
  switch (form) {
    case ":nfc":
      return string.replace(REGEXP_C, nfHashC);
    case ":nfd":
      return string.replace(REGEXP_D, nfHashD);
    case ":nfkc":
      return string.replace(REGEXP_K, kompatibleTable).replace(REGEXP_C, nfHashC);
    case ":nfkd":
      return string.replace(REGEXP_K, kompatibleTable).replace(REGEXP_D, nfHashD);
    default:
      throw new ArgumentError(`Invalid normalization form ${formName(form)}.`);
  }
}

/**
 * `UnicodeNormalize.normalized?` (`vendor/ruby/v3.3.11/lib/unicode_normalize/normalize.rb:151`),
 * the UTF-8 arm.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function isNormalized(string: string, form: string = ":nfc"): boolean {
  switch (form) {
    case ":nfc":
      for (const [match] of string.matchAll(REGEXP_C)) {
        if (nfHashC(match) !== match) return false;
      }
      return true;
    case ":nfd":
      for (const [match] of string.matchAll(REGEXP_D)) {
        if (nfHashD(match) !== match) return false;
      }
      return true;
    case ":nfkc":
      return isNormalized(string, ":nfc") && !new RegExp(REGEXP_K_STRING, "u").test(string);
    case ":nfkd":
      return isNormalized(string, ":nfd") && !new RegExp(REGEXP_K_STRING, "u").test(string);
    default:
      throw new ArgumentError(`Invalid normalization form ${formName(form)}.`);
  }
}
