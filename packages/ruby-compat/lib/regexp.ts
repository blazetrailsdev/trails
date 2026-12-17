import { rbRegSearch, stringValue, strlen } from "./string/support.js";
/**
 * Ruby's `Regexp.escape` (`re.c` `rb_reg_s_quote`,
 * `vendor/ruby/v3.3.11/re.c:4144`): the metacharacters of `string` escaped so it
 * matches itself literally when spliced into a pattern.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — `Regexp.escape` is Ruby CORE, implemented in
 * C, and JS has no `RegExp.escape`, so the ports that need it cannot call it.
 *
 * Answers MRI's text (`rb_reg_quote`, `vendor/ruby/v3.3.11/re.c:4029`), `-`,
 * `#` and space included. `\-`, `\#` and `\ ` are invalid identity escapes
 * under a `u`- or `v`-flagged JS pattern, so a caller that compiles the result
 * under one drops those three backslashes where it builds that pattern.
 */
export function regexpEscape(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\\-# \t\n\r\f\v]/g, (c) => `\\${CONTROL_ESCAPES[c] ?? c}`);
}

/**
 * @nativeForm none
 * @noRailsEquivalent PERMANENT — `rb_reg_quote` (`vendor/ruby/v3.3.11/re.c:4029`)
 * for a `u`- or `v`-flagged JS pattern.
 */
export function regexpEscapeUnicode(source: string): string {
  return source.replace(/\\([\s\S])/g, (m, c: string) => ("-# ".includes(c) ? c : m));
}

const CONTROL_ESCAPES: Record<string, string> = {
  "\t": "t",
  "\n": "n",
  "\r": "r",
  "\f": "f",
  "\v": "v",
};

/**
 * `Regexp.union` (`rb_reg_s_union_m` / `rb_reg_s_union`,
 * `vendor/ruby/v3.3.11/re.c:4192`): the alternation of `args0`, or of the one
 * array passed alone. A String is escaped ({@link regexpEscape}) and a Regexp
 * is embedded as its `to_s` ({@link rbRegToS}), which carries its own options
 * with it. No pattern is `/(?!)/`, and a lone Regexp is returned itself. MRI's
 * encoding compatibility checks have nothing to read (docs/porting/strings.md, "A String has
 * no encoding tag either").
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbRegSUnion(
  ...args0: (string | RegExp)[] | [readonly (string | RegExp)[]]
): RegExp {
  const args = (args0.length === 1 && Array.isArray(args0[0]) ? args0[0] : args0) as readonly (
    | string
    | RegExp
  )[];
  const argc = args.length;

  if (argc === 0) {
    return new RegExp("(?!)");
  } else if (argc === 1) {
    const arg = args[0];
    if (arg instanceof RegExp) return arg;
    else {
      const quoted = regexpEscape(arg);
      return new RegExp(quoted);
    }
  } else {
    let source = "";
    for (let i = 0; i < argc; i++) {
      const e = args[i];

      if (0 < i) source += "|";

      let v: string;
      if (e instanceof RegExp) {
        v = rbRegToS(e);
      } else {
        v = regexpEscape(e);
      }
      source += v;
    }
    return new RegExp(source);
  }
}

/**
 * `rb_reg_to_s` (`vendor/ruby/v3.3.11/re.c:565`): the source in a non-capturing
 * group carrying the pattern's own options, so it means the same spliced into
 * another pattern. Ruby's `m` is JS's `s`, and JS's `m` (Ruby's always-on line
 * anchors) is carried too, so a `^` ported from `\A` stays `\A`. The group is
 * spelled with JS's modifiers (`(?i-ms:a)` for MRI's `(?i-mx:a)`) where the
 * engine has them, and elsewhere (Hermes) with the options written into the
 * source by {@link _lowerOptions}. Three parts of `i` have no spelling without
 * modifiers: there, a case-sensitive `re` spliced into an `i` pattern ignores
 * case, and a backreference or `\p{…}` under `i` stays case-sensitive.
 *
 * `syntax: "onig"` spells the group with MRI's own option letters instead
 * (`option_to_str`, `vendor/ruby/v3.3.11/re.c:322`), the bytes MRI's `to_s`
 * writes: JS's `s` is MRI's `m`, and JS has no `x`. That string is a pattern
 * for MRI, not for JS, and {@link rbRegInitStr} reads it back. MRI has three
 * options, so a JS flag that is none of them is not written: `m`, since an MRI
 * `^` / `$` is a line anchor under every option, and `g`, `y`, `d`, `u` and
 * `v`, which {@link rbRegEqual} does not compare either.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbRegToS(re: RegExp, syntax: "js" | "onig" = "js"): string {
  let on = "";
  let off = "";
  if (syntax === "onig") {
    for (const [opt, flag] of [
      ["m", "s"],
      ["i", "i"],
      ["x", ""],
    ]) {
      if (flag !== "" && re.flags.includes(flag)) on += opt;
      else off += opt;
    }
    return `(?${on}${off ? `-${off}` : ""}:${re.source})`;
  }
  if (!_isModifierSyntax()) return `(?:${_lowerOptions(re)})`;
  for (const opt of "ims") {
    if (re.flags.includes(opt)) on += opt;
    else off += opt;
  }
  return `(?${on}${off ? `-${off}` : ""}:${re.source})`;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _isModifierSyntax(): boolean {
  try {
    new RegExp("(?i-ms:a)");
    return true;
  } catch {
    return false;
  }
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _lowerOptions(re: RegExp): string {
  const { source, ignoreCase, multiline, dotAll } = re;
  const cases = (c: string): string[] =>
    [...new Set([c, c.toLowerCase(), c.toUpperCase()])].filter(
      (o) => o === c || (ignoreCase && o.length === c.length && o > "\x7f" === c > "\x7f"),
    );
  const decode = (atom: string): string => {
    const hex = /^\\[ux]\{?([\da-fA-F]+)\}?$/.exec(atom);
    return hex ? String.fromCodePoint(parseInt(hex[1], 16)) : atom;
  };
  const atom = (text: string, inClass: boolean): string => {
    const others = cases(decode(text)).slice(1).join("");
    if (others === "") return text;
    return inClass ? text + others : `[${text}${others}]`;
  };
  const range = (lo: string, hi: string): string => {
    const [from, to] = [lo, hi].map((c) => decode(c).codePointAt(0)!);
    const others: number[] = [];
    for (let c = from; ignoreCase && c <= to; c++) {
      for (const other of cases(String.fromCodePoint(c)).slice(1))
        others.push(other.codePointAt(0)!);
    }
    others.sort((a, b) => a - b);
    return others.reduce((out, c, i) => {
      if (others[i - 1] !== c - 1) return out + String.fromCodePoint(c);
      return others[i + 1] === c + 1 ? out : `${out}-${String.fromCodePoint(c)}`;
    }, `${lo}-${hi}`);
  };
  const hex = String.raw`\\u\{[\da-fA-F]+\}|\\u[\da-fA-F]{4}|\\x[\da-fA-F]{2}`;
  const escape = String.raw`\\c[A-Za-z]|\\k<[^>]*>|\\\d+|\\[^]`;
  const inside = new RegExp(`(${hex}|[^\\\\\\]])-(${hex}|[^\\\\\\]])|(${hex})|${escape}|[^]`, "y");
  const outside = new RegExp(`(${hex})|${escape}|\\(\\?<(?![=!])[^>]*>|[^]`, "y");
  let out = "";
  let inClass = false;
  for (let i = 0; i < source.length; ) {
    const pattern = inClass ? inside : outside;
    pattern.lastIndex = i;
    const m = pattern.exec(source)!;
    const token = m[0];
    i += token.length;
    if (inClass && m[1] !== undefined) out += range(m[1], m[2]);
    else if (token.length > 1) out += decode(token) === token ? token : atom(token, inClass);
    else if (inClass) {
      if (token === "]") inClass = false;
      out += atom(token, true);
    } else if (token === "[") {
      inClass = true;
      out += token;
    } else if (token === ".") out += dotAll ? "[\\s\\S]" : "[^\\n\\r\\u2028\\u2029]";
    else if (token === "^") out += multiline ? "(?<![^\\n\\r\\u2028\\u2029])" : "(?<![^])";
    else if (token === "$") out += multiline ? "(?![^\\n\\r\\u2028\\u2029])" : "(?![^])";
    else out += atom(token, false);
  }
  return out;
}

/**
 * `Regexp.new(string)` (`rb_reg_init_str`, `vendor/ruby/v3.3.11/re.c:3360`) for
 * a pattern in MRI's syntax. MRI keeps a `(?on-off:…)` wrapper in the source
 * and folds it into the options again in `rb_reg_str_with_term`
 * (`vendor/ruby/v3.3.11/re.c:582-640`); a JS pattern cannot hold MRI's option
 * letters, so that fold is made here: a pattern that is wholly one such group
 * becomes the group's body under the JS flags its options name. Anything else
 * is compiled as it stands, so an MRI-only construct (`(?x:…)`) is a
 * `SyntaxError`.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbRegInitStr(s: string | Uint8Array): RegExp {
  s = stringValue(s);
  const m = /^\(\?([mi]*)(?:-[mix]*)?:/.exec(s);
  if (m && s.endsWith(")")) {
    let depth = 1;
    let inClass = false;
    let i = m[0].length;
    for (; i < s.length && depth > 0; i++) {
      const c = s[i];
      if (c === "\\") i++;
      else if (inClass) inClass = c !== "]";
      else if (c === "[") inClass = true;
      else if (c === "(") depth++;
      else if (c === ")") depth--;
    }
    if (depth === 0 && i === s.length) {
      const flags = (m[1].includes("i") ? "i" : "") + (m[1].includes("m") ? "s" : "");
      return new RegExp(s.slice(m[0].length, -1), flags);
    }
  }
  return new RegExp(s);
}

/**
 * `rb_reg_equal` (`vendor/ruby/v3.3.11/re.c:3486`): the same source under the
 * same options. `g`, `y`, `d`, `u` and `v` are how a JS pattern is run, not
 * options Ruby has, and are not compared.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbRegEqual(re1: RegExp, re2: unknown): boolean {
  if (re1 === re2) return true;
  if (!(re2 instanceof RegExp)) return false;
  for (const opt of "ims") {
    if (re1.flags.includes(opt) !== re2.flags.includes(opt)) return false;
  }
  return re1.source === re2.source;
}

/**
 * `Regexp#match?` (`rb_reg_match_p`, `vendor/ruby/v3.3.11/re.c:3811`): whether
 * `re` matches `str`, keeping no state. A JS pattern carrying `g` or `y`
 * searches from its `lastIndex` and advances it on a match, which MRI has no
 * counterpart for, so the search starts at 0 and `lastIndex` is put back.
 * An ASCII-8BIT String, a `Uint8Array`, is searched a byte per character, as
 * `rb_reg_prepare_enc` (`re.c:1548`) searches a binary String.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbRegMatchP(
  re: RegExp,
  str: string | Uint8Array | null | undefined,
  pos: number = 0,
): boolean {
  if (str == null) return false;
  let chars = "";
  if (str instanceof Uint8Array) for (const byte of str) chars += String.fromCharCode(byte);
  const s = typeof str === "string" ? str : chars;
  if (pos) {
    if (pos < 0) {
      pos += strlen(s);
      if (pos < 0) return false;
    }
    if (pos > 0 && pos > strlen(s)) return false;
  }
  return rbRegSearch(re, s, pos, false) !== null;
}
