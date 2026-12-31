import { classpaths, TopLevel } from "./classpath.js";
import { StandardError } from "./standard-error.js";
import { rbRegSearch, stringValue, strlen } from "./string/support.js";

/**
 * Ruby's core `RegexpError` (`vendor/ruby/v3.3.11/re.c:4732` `rb_eRegexpError`).
 *
 * @noRailsEquivalent PERMANENT
 */
export class RegexpError extends StandardError {}

classpaths.set(RegexpError, { path: "RegexpError", permanent: true });
TopLevel.RegexpError = RegexpError;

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
    string | RegExp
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
    const options = [re.dotAll ? "m" : "", re.ignoreCase ? "i" : ""].join("");
    const src = rregexpSrcStr.get(re);
    const [source, opts] =
      src === undefined
        ? _regStrWithTerm(re.source, options, JS_OPTIONS)
        : _regStrWithTerm(src, "", ONIG_OPTIONS);
    for (const opt of "mix") {
      if (opts.includes(opt)) on += opt;
      else off += opt;
    }
    return `(?${on}${off ? `-${off}` : ""}:${_regExprStr(source)})`;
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
  for (let i = 0; i < source.length;) {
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

/** `char_to_option` (`vendor/ruby/v3.3.11/re.c:298`), by the letter a pattern of each syntax writes. */
const ONIG_OPTIONS: Record<string, string> = { i: "i", x: "x", m: "m" };
const JS_OPTIONS: Record<string, string> = { i: "i", s: "m" };

/**
 * The option groups `rb_reg_str_with_term` (`vendor/ruby/v3.3.11/re.c:582-660`)
 * reads off the front of a pattern: the source that is left, and MRI's letters
 * for the options in force over it. A group that does not span the pattern
 * leaves both as they were.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _regStrWithTerm(
  source: string,
  options: string,
  charToOption: Record<string, string>,
): [string, string] {
  let ptr = 0;
  let opts = new Set(options);
  while (source.length - ptr >= 4 && source.startsWith("(?", ptr)) {
    ptr += 2;
    for (; source[ptr] in charToOption; ptr++) opts.add(charToOption[source[ptr]]);
    if (source[ptr] === "-") {
      ptr++;
      for (; source[ptr] in charToOption; ptr++) opts.delete(charToOption[source[ptr]]);
    }
    if (source[ptr] === ")") {
      ptr++;
      continue;
    }
    if (source[ptr] === ":" && source.endsWith(")")) {
      const body = source.slice(ptr + 1, -1);
      try {
        new RegExp(charToOption === ONIG_OPTIONS ? _jsOptionGroups(body) : body);
        return [body, [...opts].join("")];
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    ptr = 0;
    opts = new Set(options);
    break;
  }
  return [source.slice(ptr), [...opts].join("")];
}

/**
 * `rb_reg_expr_str` (`vendor/ruby/v3.3.11/re.c:367`) with the `/` that ends a
 * literal: it is escaped, and a control character that is not a space is `\xHH`.
 * Given `resenc`, a source that needs any of that has its other non-ASCII
 * characters written as `\u` escapes too.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _regExprStr(source: string, resenc: boolean = false): string {
  // eslint-disable-next-line no-control-regex
  if (!/[\0-\x1f\x7f/]/.test(source)) return source;
  return source.replace(
    // eslint-disable-next-line no-control-regex
    /\\[^]|[\0-\x08\x0e-\x1f\x7f/]|[^\0-\x7f]/gu,
    (c) => {
      if (c.startsWith("\\")) return c;
      if (c === "/") return "\\/";
      const code = c.codePointAt(0)!;
      if (code < 0x80) return _hex(code);
      if (!resenc) return c;
      const hex = code.toString(16).toUpperCase();
      return code > 0xffff ? `\\u{${hex}}` : `\\u${hex.padStart(4, "0")}`;
    },
  );
}

function _hex(c: number): string {
  return `\\x${c.toString(16).toUpperCase().padStart(2, "0")}`;
}

const OPTION_GROUP = /\\[^]|\[(?:\\[^]|[^\]\\])*\]|\(\?([mix-]*)([^]?)/g;

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _jsOptionGroups(source: string): string {
  return source.replace(OPTION_GROUP, (group: string, letters?: string, end?: string) => {
    if (!letters || end !== ":") return group;
    const opts = new Map<string, boolean>();
    let neg = false;
    for (const letter of letters) {
      if (letter === "-") neg = true;
      else opts.set(letter, !neg);
    }
    if (opts.get("x")) return group;
    opts.delete("x");
    const spelled = (on: boolean): string =>
      [...opts].map(([opt, set]) => (set === on ? (opt === "m" ? "s" : opt) : "")).join("");
    const off = spelled(false);
    return `(?${spelled(true)}${off && `-${off}`}:`;
  });
}

const rregexpSrcStr = new WeakMap<RegExp, string>();

const ONIG_ERRORS: [RegExp, string][] = [
  [/Unterminated group/, "end pattern with unmatched parenthesis"],
  [/Unmatched '\)'/, "unmatched close parenthesis"],
  [/Unterminated character class/, "premature end of char-class"],
  [/Range out of order in character class/, "empty range in char class"],
  [/Nothing to repeat/, "target of repeat operator is not specified"],
  [/numbers out of order in \{\} quantifier/, "upper is smaller than lower in repeat range"],
  [/\\ at end of pattern/, "too short escape sequence"],
];

/**
 * `fetch_name` (`vendor/ruby/v3.3.11/regparse.c:2773`) for a group's name: the
 * text the error quotes, `""` for an empty name, or null where `src` opens no
 * name or a valid one.
 *
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _invalidGroupName(src: string): string | null {
  if (src === "" || src[0] === "=" || src[0] === "!") return null;
  if (src[0] === ">") return "";
  const nameEnd = src.slice(1).search(/[>)]/) + 1;
  if (/[\d-]/.test(src[0])) {
    return nameEnd === 0 || nameEnd === src.length - 1 ? src : src.slice(0, nameEnd);
  }
  return src[nameEnd] === ">" ? null : src;
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
function _onigErrorCodeToStr(source: string, error: SyntaxError): string {
  for (const { 0: group, 1: letters, 2: end, index } of source.matchAll(OPTION_GROUP)) {
    if (letters === "" && end === "<") {
      const name = _invalidGroupName(source.slice(index + 3));
      if (name === "") return "group name is empty";
      if (name !== null) return `invalid group name <${name}>`;
    }
    if (letters === undefined || (letters === "" && /[:=!>#~<('&@RP]/.test(end))) continue;
    if (end === "") return "end pattern in group";
    if (!/[:)]/.test(end) && group !== "") return "undefined group option";
  }
  let { message } = error;
  try {
    new RegExp(
      source
        .replace(OPTION_GROUP, (g, _on, end) => (end === ":" ? "(?:" : g))
        .replace(/\(\?<(?![=!])[^>]*>?/g, "("),
    );
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
    ({ message } = e);
  }
  const known = ONIG_ERRORS.find(([reason]) => reason.test(message));
  return known ? known[1] : message.slice(message.lastIndexOf(": ") + 2).toLowerCase();
}

/**
 * `Regexp.new(string)` (`rb_reg_init_str`, `vendor/ruby/v3.3.11/re.c:3360`) for
 * a pattern in MRI's syntax. MRI keeps a `(?on-off:…)` wrapper in the source
 * and folds it into the options again in `rb_reg_str_with_term`
 * (`vendor/ruby/v3.3.11/re.c:582-640`); a JS pattern cannot hold MRI's option
 * letters, so that fold is made here ({@link _regStrWithTerm}): a pattern that
 * is wholly one such group becomes the group's body under the JS flags its
 * options name, and a group inside it is respelled with JS's modifiers. The
 * source MRI kept is what {@link rbRegToS} writes back under `"onig"`. Onigmo's
 * grammar is not JS's, so an MRI-only construct (`(?x:…)`, `(?>…)`, `[a[b]]`)
 * is a `RegexpError`, as a pattern MRI refuses is.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbRegInitStr(s: string | Uint8Array): RegExp {
  const str = s;
  s = stringValue(s);
  let [source, options] = _regStrWithTerm(s, "", ONIG_OPTIONS);
  if (options.includes("x")) [source, options] = [s, ""];
  try {
    const re = new RegExp(
      _jsOptionGroups(source),
      (options.includes("i") ? "i" : "") + (options.includes("m") ? "s" : ""),
    );
    if (re.source !== s) rregexpSrcStr.set(re, s);
    return re;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    const desc =
      str instanceof Uint8Array
        ? Array.from(str, (c) => (c < 0x80 ? String.fromCharCode(c) : _hex(c))).join("")
        : str;
    throw new RegexpError(`${_onigErrorCodeToStr(s, error)}: /${_regExprStr(desc, true)}/`);
  }
}

/**
 * `Regexp#source` (`rb_reg_source`, `vendor/ruby/v3.3.11/re.c:506`): the source MRI
 * kept for a pattern {@link rbRegInitStr} built, else the JS source with the `\/`
 * that `RegExp#source` writes for a bare `/` read back.
 *
 * @nativeForm none
 * @noRailsEquivalent PERMANENT
 */
export function rbRegSource(re: RegExp): string {
  const src = rregexpSrcStr.get(re);
  if (src !== undefined) return src;
  if (re.source === "(?:)") return "";
  return re.source.replace(/\\([^])/g, (escape, c: string) => (c === "/" ? c : escape));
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
