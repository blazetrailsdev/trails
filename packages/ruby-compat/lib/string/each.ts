import {
  CR_EXTENDED_PICTOGRAPHIC,
  CR_GRAPHEME_CLUSTER_BREAK_CONTROL,
  CR_GRAPHEME_CLUSTER_BREAK_EXTEND,
  CR_GRAPHEME_CLUSTER_BREAK_L,
  CR_GRAPHEME_CLUSTER_BREAK_LV,
  CR_GRAPHEME_CLUSTER_BREAK_LVT,
  CR_GRAPHEME_CLUSTER_BREAK_PREPEND,
  CR_GRAPHEME_CLUSTER_BREAK_SPACINGMARK,
  CR_GRAPHEME_CLUSTER_BREAK_T,
  CR_GRAPHEME_CLUSTER_BREAK_V,
  CR_REGIONAL_INDICATOR,
} from "../onigmo-ctype.js";
import { bytes } from "./bytes.js";
import { succ } from "./succ.js";
import { blockArg, checkArity, rbStrCmp, stringValue, type StringReceiver } from "./support.js";

type Callback = (...args: unknown[]) => unknown;

function isKwargs(val: unknown): val is Record<string, unknown> {
  if (typeof val !== "object" || val === null) return false;
  const proto: unknown = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function chompNewline(str: string, p: number, e: number): number {
  if (e > p && str[e - 1] === "\n") {
    e--;
    if (e > p && str[e - 1] === "\r") e--;
  }
  return e;
}

/**
 * `rb_str_enumerate_lines` (`vendor/ruby/v3.3.11/string.c:9037`): the lines of `str`
 * split after each `rs` (`$/`, `"\n"`, by default), in paragraph mode for an
 * empty `rs`, whole for a nil one; `chomp: true` drops each separator.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrEnumerateLines(str: string, argv: unknown[]): string[] {
  let args = argv;
  let chomp = false;
  if (isKwargs(args[args.length - 1])) {
    const opts = args[args.length - 1] as { chomp?: unknown };
    chomp = opts.chomp != null && opts.chomp !== false;
    args = args.slice(0, -1);
  }
  checkArity(args.length, 0, 1);
  const rs = args.length === 0 ? "\n" : args[0];
  if (rs == null) return [str];
  const lines: string[] = [];
  if (str.length === 0) return lines;
  const sep = stringValue(rs);
  const pend = str.length;
  if (sep.length === 0) {
    let subptr: number | null = 0;
    let subend = 0;
    let eol: number | null = null;
    while (subend < pend) {
      let chompRslen = 0;
      let rslen: number;
      do {
        const n = str[subend] === "\r" ? 1 : 0;
        const at = subend + n;
        rslen = n + (at < pend && str.codePointAt(at)! > 0xffff ? 2 : 1);
        if (str[at] === "\n") {
          if (eol === subend) break;
          subend += rslen;
          if (subptr !== null) {
            eol = subend;
            chompRslen = -rslen;
          }
        } else {
          if (subptr === null) subptr = subend;
          subend += rslen;
        }
        rslen = 0;
      } while (subend < pend);
      if (subptr === null) break;
      if (rslen === 0) chompRslen = 0;
      lines.push(str.slice(subptr, subend + (chomp ? chompRslen : rslen)));
      subptr = eol = null;
    }
    return lines;
  }
  const rsnewline = sep === "\n";
  let subptr = 0;
  while (subptr < pend) {
    const pos = str.indexOf(sep, subptr);
    if (pos < 0) break;
    const hit = pos + sep.length;
    let subend = hit;
    if (chomp) subend = rsnewline ? chompNewline(str, subptr, subend) : subend - sep.length;
    lines.push(str.slice(subptr, subend));
    subptr = hit;
  }
  if (subptr !== pend) {
    let end = pend;
    if (chomp) {
      if (rsnewline) end = chompNewline(str, subptr, end);
      else if (str.endsWith(sep) && end - subptr >= sep.length) end -= sep.length;
    }
    lines.push(str.slice(subptr, end));
  }
  return lines;
}

function* enumerate<T>(items: Iterable<T>): Generator<T> {
  yield* items;
}

/**
 * The `each_*` iteration shape (`vendor/ruby/v3.3.11/string.c:9186` `rb_str_each_line`):
 * each item yielded to the block and the receiver returned, or — with no
 * block — a generator standing for `RETURN_SIZED_ENUMERATOR`, JS's own
 * external iterator.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function eachOrEnumerator<T>(
  self: StringReceiver,
  block: Callback | null,
  items: Iterable<T>,
): string | Generator<T> {
  if (!block) return enumerate(items);
  for (const item of items) block(item);
  return self.string;
}

/**
 * `String#each_line` (`vendor/ruby/v3.3.11/string.c:9186` `rb_str_each_line`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrEachLine(self: StringReceiver, ...argv: unknown[]): unknown {
  const [args, block] = blockArg(argv);
  return eachOrEnumerator(self, block, rbStrEnumerateLines(self.string, args));
}

let regGraphemeCluster: RegExp | null = null;

/**
 * `get_reg_grapheme_cluster` (`vendor/ruby/v3.3.11/string.c:9389`): Onigmo's `\X`,
 * as `node_extended_grapheme_cluster` (`vendor/ruby/v3.3.11/regparse.c:5957`)
 * builds it over Unicode 15.0's `Grapheme_Cluster_Break` ranges:
 * `\r\n | [Control CR LF] | precore* core postcore* | (?m:.)`.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _getRegGraphemeCluster(): RegExp {
  const cc = (...tables: (readonly number[])[]): string => {
    let body = "";
    for (const data of tables) {
      for (let i = 0; i < data.length; i += 2) {
        body += `\\u{${data[i].toString(16)}}-\\u{${data[i + 1].toString(16)}}`;
      }
    }
    return body;
  };
  const control = cc(CR_GRAPHEME_CLUSTER_BREAK_CONTROL) + "\\n\\r";
  const xp = `[${cc(CR_EXTENDED_PICTOGRAPHIC)}]`;
  const extend = `[${cc(CR_GRAPHEME_CLUSTER_BREAK_EXTEND)}]`;
  const [l, v, t, lv, lvt, ri] = [
    CR_GRAPHEME_CLUSTER_BREAK_L,
    CR_GRAPHEME_CLUSTER_BREAK_V,
    CR_GRAPHEME_CLUSTER_BREAK_T,
    CR_GRAPHEME_CLUSTER_BREAK_LV,
    CR_GRAPHEME_CLUSTER_BREAK_LVT,
    CR_REGIONAL_INDICATOR,
  ].map((data) => `[${cc(data)}]`);
  const core = [
    `${l}*(?:${v}+|${lv}${v}*|${lvt})${t}*`,
    `${l}+`,
    `${t}+`,
    `${ri}${ri}`,
    `${xp}(?:${extend}*\\u{200d}${xp})*`,
    `[^${control}]`,
  ].join("|");
  const precore = `[${cc(CR_GRAPHEME_CLUSTER_BREAK_PREPEND)}]*`;
  const postcore = `[${cc(CR_GRAPHEME_CLUSTER_BREAK_EXTEND, CR_GRAPHEME_CLUSTER_BREAK_SPACINGMARK)}\\u{200d}]*`;
  return new RegExp(`\\r\\n|[${control}]|${precore}(?:${core})${postcore}|[\\s\\S]`, "gu");
}

/**
 * `String#grapheme_clusters` (`vendor/ruby/v3.3.11/string.c:9552`): each match
 * of `get_reg_grapheme_cluster`'s `\X`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function graphemeClusters(str: string): string[] {
  regGraphemeCluster ??= _getRegGraphemeCluster();
  return str.match(regGraphemeCluster) ?? [];
}

/**
 * `String#codepoints` (`vendor/ruby/v3.3.11/string.c:9382` `rb_str_codepoints`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function codepoints(str: string): number[] {
  return Array.from(str, (c) => c.codePointAt(0)!);
}

/**
 * `String#lines` (`vendor/ruby/v3.3.11/string.c:9202` `rb_str_lines`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrLines(self: StringReceiver, ...argv: unknown[]): unknown {
  const [args, block] = blockArg(argv);
  const lines = rbStrEnumerateLines(self.string, args);
  if (!block) return lines;
  lines.forEach((line) => block(line));
  return self.string;
}

/**
 * `String#chars` (`vendor/ruby/v3.3.11/string.c:9322` `rb_str_chars`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrChars(self: StringReceiver, ...argv: unknown[]): unknown {
  return listing(self, argv, [...self.string]);
}

/**
 * `String#each_char` (`vendor/ruby/v3.3.11/string.c:9307` `rb_str_each_char`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrEachChar(self: StringReceiver, ...argv: unknown[]): unknown {
  return each(self, argv, [...self.string]);
}

/**
 * `String#bytes` (`vendor/ruby/v3.3.11/string.c:9253` `rb_str_bytes`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrBytes(self: StringReceiver, ...argv: unknown[]): unknown {
  return listing(self, argv, bytes(self.string));
}

/**
 * `String#each_byte` (`vendor/ruby/v3.3.11/string.c:9238` `rb_str_each_byte`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrEachByte(self: StringReceiver, ...argv: unknown[]): unknown {
  return each(self, argv, bytes(self.string));
}

/**
 * `String#codepoints` (`vendor/ruby/v3.3.11/string.c:9382` `rb_str_codepoints`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrCodepoints(self: StringReceiver, ...argv: unknown[]): unknown {
  return listing(self, argv, codepoints(self.string));
}

/**
 * `String#each_codepoint` (`vendor/ruby/v3.3.11/string.c:9367` `rb_str_each_codepoint`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrEachCodepoint(self: StringReceiver, ...argv: unknown[]): unknown {
  return each(self, argv, codepoints(self.string));
}

/**
 * `String#grapheme_clusters` (`vendor/ruby/v3.3.11/string.c:9552` `rb_str_grapheme_clusters`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrGraphemeClusters(self: StringReceiver, ...argv: unknown[]): unknown {
  return listing(self, argv, graphemeClusters(self.string));
}

/**
 * `String#each_grapheme_cluster` (`vendor/ruby/v3.3.11/string.c:9537` `rb_str_each_grapheme_cluster`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrEachGraphemeCluster(self: StringReceiver, ...argv: unknown[]): unknown {
  return each(self, argv, graphemeClusters(self.string));
}

function listing<T>(self: StringReceiver, argv: unknown[], items: T[]): T[] | string {
  const [args, block] = blockArg(argv);
  checkArity(args.length, 0, 0);
  if (!block) return items;
  items.forEach((item) => block(item));
  return self.string;
}

function each<T>(self: StringReceiver, argv: unknown[], items: T[]): string | Generator<T> {
  const [args, block] = blockArg(argv);
  checkArity(args.length, 0, 0);
  return eachOrEnumerator(self, block, items);
}

/**
 * `rb_str_upto_each` (`vendor/ruby/v3.3.11/string.c:5042`): single ASCII characters
 * by code, all-digit edges numerically at the first edge's width, anything
 * else by `succ`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function* rbStrUptoEach(beg: string, endArg: unknown, excl: boolean): Generator<string> {
  const end = stringValue(endArg);
  // eslint-disable-next-line no-control-regex -- `is_ascii_string` (string.c:5053)
  const ascii = /^[\x00-\x7f]*$/.test(beg) && /^[\x00-\x7f]*$/.test(end);
  if (beg.length === 1 && end.length === 1 && ascii) {
    let c = beg.charCodeAt(0);
    const e = end.charCodeAt(0);
    if (c > e || (excl && c === e)) return;
    for (;;) {
      yield String.fromCharCode(c);
      if (!excl && c === e) break;
      c++;
      if (excl && c === e) break;
    }
    return;
  }
  if (ascii && /^\d+$/.test(beg) && /^\d+$/.test(end)) {
    const width = beg.length;
    let bi = BigInt(beg);
    const ei = BigInt(end);
    while (bi <= ei) {
      if (excl && bi === ei) break;
      yield bi.toString().padStart(width, "0");
      bi++;
    }
    return;
  }
  const n = rbStrCmp(beg, end);
  if (n > 0 || (excl && n === 0)) return;
  const afterEnd = succ(end);
  let current = beg;
  while (current !== afterEnd) {
    let next: string | null = null;
    if (excl || current !== end) next = succ(current);
    yield current;
    if (next === null) break;
    current = next;
    if (excl && current === end) break;
    if (current.length > end.length || current.length === 0) break;
  }
}

/**
 * `String#upto` (`vendor/ruby/v3.3.11/string.c:5032` `rb_str_upto`).
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbStrUpto(self: StringReceiver, ...argv: unknown[]): unknown {
  const [args, block] = blockArg(argv);
  checkArity(args.length, 1, 2);
  const excl = args[1] != null && args[1] !== false;
  return eachOrEnumerator(self, block, rbStrUptoEach(self.string, args[0], excl));
}
