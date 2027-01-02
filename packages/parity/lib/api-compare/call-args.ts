// Call-argument comparison for parity:api (RFC 0095). `parity:api:calls` compares the
// SET OF CALL NAMES a body makes; a port can call `where` where Rails calls
// `where`, pass a completely different argument list, and every gate stays
// green. This module pairs one Ruby call site against the matched TS one and
// diffs the argument descriptors the two extractors emit
// (extract-ruby-api.rb#describe_args, extract-ts-api.ts#describeArgs).
//
// Advisory, like literals.ts: a verdict here never changes the parity %. The
// exclusions below are not tuning — they are the forms the two languages
// genuinely cannot agree on (RFC 0095 §2), and the spike measured what happens
// without them (the nested-opaque leak alone was 8 of 17 noise rows, and 94 of
// 604 activerecord rows).

import type { CallSite, LiteralValue, ParamInfo } from "@blazetrails/parity/types";
import {
  JS_RESERVED_WORDS,
  rubyMethodToTsIgnoringSkip,
  snakeToCamel,
  type Conventions,
  TRAILS_CONVENTIONS,
} from "@blazetrails/parity/conventions";
import { stripThis, isReceiverParam } from "./arity.js";
import {
  decodeRubyString,
  normalizeConstantSpelling,
  normalizeLiteral,
  normalizeNegatedConstantSpelling,
} from "./literals.js";
import { normalizeRubyKey } from "./options-keys.js";
import {
  JS_ENUMERABLE_ALIASES,
  NATIVE_FORM_ANALOGUES,
  NATIVE_FORM_PREFIX,
} from "./enumerable-idioms.js";
import { NO_JS_CALL_FORM } from "./compare.js";
import { KERNEL_CALLEES } from "./kernel-callees.js";
import { RECEIVER_AS_FIRST_ARG } from "./receiver-as-first-arg.js";
import {
  isEquivalentSpelling,
  NATIVE_RECEIVER_KINDS,
  NO_JS_EQUIVALENT,
} from "./naming-taxonomy.js";
import {
  ENUMERABLE_FREE_FUNCTIONS,
  RECEIVER_KEYED_RUBY_COMPAT_EXPORTS,
  rubyCallName,
  rubyCompatAliases,
} from "../ruby-compat.js";

/** An identifier-shaped string camelizes; anything else compares byte-for-byte.
 *  LOAD-BEARING: camelizing a SQL fragment (`" GROUP BY "`) would erase the
 *  dimension's sharpest finding, the arel visitor-helper argument order. */
// Leading underscore included: Rails spells plenty of private method names
// `_ensure_no_duplicate_errors`, and those are names the port renames by
// convention exactly as any other identifier-shaped value is.
export const IDENTIFIER_STRING = /^_?[a-z][A-Za-z0-9_]*$/;

/** Ruby conversions the extractor records as the CALL with the receiver
 *  dropped, leaving no rename signal on the Ruby side at all — see
 *  {@link refKeysEqual}. */
export const RECEIVER_DROPPING_CONVERSIONS = new Set(["toS", "toSym"]);

/** Descriptors that carry no comparable value (RFC 0095 §1). Their presence
 *  anywhere in an argument list — INCLUDING nested inside a `kwargs{}` — makes
 *  the whole site uncomparable. */
const OPAQUE_DESCRIPTORS = new Set(["?", "array", "hash", "str-interp", "ternary"]);

/** Per-site flags that make the argument list's arity unknowable on that side. */
const UNCOMPARABLE_FLAGS = new Set(["splat", "blockpass", "zsuper"]);

/** The leading receiver the `this`-typed-function mixin idiom adds
 *  (`deleteThroughRecords(this, records)` for `delete_through_records(records)`).
 *  That is the settled port shape for Ruby `include`, not a divergence. */
const MIXIN_RECEIVER = "id:this";

/** The `LiteralValue` kind each value-carrying descriptor prefix denotes, so the
 *  value goes through literals.ts#normalizeLiteral rather than a second
 *  implementation of it. `num:` maps to `int` because that arm already parses
 *  the token numerically, collapsing `1` and `1.0` onto one key the way TS's
 *  single `number` type does. */
const LITERAL_KINDS: Record<string, LiteralValue["kind"]> = {
  num: "int",
  str: "string",
  sym: "symbol",
  bool: "bool",
};

export type CallArgVerdict = "match" | "mismatch" | "skip";

/**
 * WHY a site was skipped (RFC 0095). The first two are deliberate exclusions
 * and should stay flat; the last three are population the dimension is LOSING,
 * and a spike in any of them is the signature of the bug PR #6316 fixed — a
 * grammar ambiguity that silently dropped whole call sites, invisible because
 * nothing counted skips by reason.
 */
export type CallArgSkipReason =
  "excludedCallName" | "uncomparableFlag" | "opaqueRubyArg" | "opaqueTsArg" | "unparseableLiteral";

export const CALL_ARG_SKIP_REASONS: readonly CallArgSkipReason[] = [
  "excludedCallName",
  "uncomparableFlag",
  "opaqueRubyArg",
  "opaqueTsArg",
  "unparseableLiteral",
];

/** `shape` — argument count, order, literal values or kwarg keys differ; the
 *  class RFC 0095 §4 gates. `naming` — the two lists differ only in how a
 *  `ref:` identifier is spelled (Rails' `o` ported as `node`); reported only,
 *  because it is the local-identifier dimension surfacing here. */
export type CallArgClass = "shape" | "naming";

/** A `class` rides on the `mismatch` arm only, so a consumer that has narrowed
 *  the verdict reads it without asserting it is there. */
export type CallArgResult =
  | {
      verdict: "skip";
      class?: undefined;
      /** Why the site is uncomparable — the tally's key (RFC 0095). */
      reason: CallArgSkipReason;
      /** The normalized lists the verdict was reached on — what a row reports. */
      rubyArgs: string[];
      tsArgs: string[];
    }
  | {
      verdict: "match";
      class?: undefined;
      reason?: undefined;
      rubyArgs: string[];
      tsArgs: string[];
    }
  | {
      verdict: "mismatch";
      class: CallArgClass;
      reason?: undefined;
      rubyArgs: string[];
      tsArgs: string[];
    };

/**
 * Kernel's conversion FUNCTIONS (`vendor/ruby/v3.3.11/object.c` `rb_f_integer`,
 * `vendor/ruby/v3.3.11/rational.c:2691` `nurat_s_convert`, ...). They are methods whose
 * names are capitalized, so `Rational(999999999, 1000)`
 * (`core_ext/date_time/calculations.rb:117`) ports as `rational(...)` by the
 * ordinary method rule, and the `id:`/`call:` collapse below means the const
 * `Rational` and the method `Rational()` reach here as the same `ref:` either
 * way. Folding the leading capital on BOTH sides is what makes the ported call
 * compare equal to Rails' — the set is named rather than "any capitalized
 * call", so an ordinary constant reference still keeps its spelling.
 */
const KERNEL_CONVERSION_METHODS = new Set([
  "Array",
  "BigDecimal",
  "Complex",
  "Float",
  "Hash",
  "Integer",
  "Rational",
  "String",
]);

/**
 * The comparison key for one identifier or nested call name.
 *
 * Ruby `new` is the port's `constructor`, exactly as `calls` / `callSeq`
 * already credit `new Foo()` (extract-ts-api.ts#callSiteName). Ruby `self` IS
 * TS `this`, and an ivar/cvar/gvar sigil is Ruby punctuation the port has no
 * spelling for (`@ast` is `this.ast`, which the TS extractor records as
 * `id:ast`). An instance variable keeps one leading `@` so {@link refKeysEqual}
 * can tell `@options` (ported as `this._options` or `this.options`) from a
 * method call `options`, whose `_options` spelling is debt (docs/porting/naming-shape.md, "A `?`
 * or `_` in a name" 2(e)).
 *
 * A name carrying a `?` / `!` / `=` keeps its RAW Ruby spelling, uncamelized:
 * those are the marks conventions.ts#rubyMethodToTsIgnoringSkip keys its rename
 * candidates off, and it must see the Ruby name it was written for — handed the
 * camelized `isNumber?` it reads the `is_` prefix as absent and offers the
 * doubled `isIsNumber` its `is_number?` arm exists to refuse
 * (conventions.ts:966). {@link refKeysEqual} does that lookup at comparison
 * time, where the Ruby side is known; a TS identifier can carry none of the
 * three marks, so only the Ruby side is ever spelled this way.
 */
function normalizeRef(rawName: string, conventions: Conventions): string {
  if (rawName === "new") return "constructor";
  if (rawName === "Module.constructor") return rawName;
  if (rawName === "$$") return "pid";
  const ivar = /^@\w/.test(rawName) ? "@" : "";
  const name = rawName.replace(/^[@$#]+/, "");
  if (name === "self") return "this";
  if (KERNEL_CONVERSION_METHODS.has(name)) return `${name[0].toLowerCase()}${name.slice(1)}`;
  return ivar + (/[?!=]$/.test(name) ? name : snakeToCamel(name, conventions));
}

/**
 * Whether a Ruby `ref:` key and a TS one name the same thing.
 *
 * Equal keys aside, a Ruby name carrying a `?` / `!` / `=` has more than one
 * faithful TS spelling, and the repo already has the table that enumerates them
 * (`empty?` → `isEmpty` or `empty`; `save!` → `saveBang`; `table_name=` →
 * `tableName` or `setTableName` — docs/ruby-ts-conventions.md). Asking it is
 * both narrower and more accurate than folding the `is` prefix away on both
 * sides, which would read a plain `is_valid` local as `valid` and hide a
 * genuine rename to it.
 *
 * Two further families are TOOLING residue rather than port debt (RFC 0096):
 *
 * - `to_s` and `to_sym`. The Ruby extractor describes `table_name.to_s`
 *   (postgresql/schema_statements.rb:436-437, :439) as the CALL, dropping the
 *   receiver, so the key is `ref:toS` and the receiver's name is not on the
 *   Ruby side at all. The faithful port is either `toString()` or — because a
 *   TS string is already a string — the bare local, and no rename is
 *   detectable either way — and `toString` is itself identifier-shaped, so the
 *   one test covers both spellings. `shard.to_sym`
 *   (connection_handling.rb:103, :254) records the same way as `ref:toSym`,
 *   and a Ruby Symbol IS a JS string (CLAUDE.md, "Symbols vs strings"), so the
 *   port is the bare local and the receiver is again unrecoverable. The list is
 *   named rather than "any `ref:` matches any `ref:`": a genuine rename between
 *   two ordinary identifiers still reports.
 * - A Ruby name that is a JS reserved word. `default` and `null`
 *   (postgresql/schema_statements.rb#extract_default_function,
 *   abstract/schema_statements.rb#change_column_null) cannot be TS
 *   identifiers, so the port spells them `default_` / `null_` and
 *   {@link snakeToCamel} does not fold the trailing underscore back. Only the
 *   reserved words qualify, so an unrelated `foo_` local still reports.
 *
 * A third is a nested call ported through a receiver-keyed ruby-compat export:
 * `public: options.delete(:public)` (metal/conditional_get.rb:294) records
 * `ref:delete` with its receiver dropped, and the port's
 * `hashDelete(options, "public")` records `ref:hashDelete`. The receiver is
 * unproven on the Ruby side, so every export {@link rubyCompatAliases} names
 * for an `expr` receiver is the same call. A ruby-compat Kernel callee
 * ({@link KERNEL_CALLEES}) is its Ruby call there too: `Set.new(@loader.call(h))`
 * (`vendor/ruby-jwt/v3.3.2/lib/jwt/jwk/key_finder.rb:62`) ports as `new Set(rbProcCall(loader, h))`.
 */
function refKeysEqual(rubyKey: string, tsKey: string, conventions: Conventions): boolean {
  const tilde = rubyKey.indexOf("~");
  const receiverKind = tilde === -1 ? undefined : rubyKey.slice(tilde + 1);
  if (tilde !== -1) rubyKey = rubyKey.slice(0, tilde);
  const tsTilde = tsKey.indexOf("~");
  const tsReceiverKind = tsTilde === -1 ? undefined : tsKey.slice(tsTilde + 1);
  if (tsTilde !== -1) tsKey = tsKey.slice(0, tsTilde);
  if (rubyKey === tsKey) return true;
  if (rubyKey.startsWith("ref:@")) {
    const bare = rubyKey.slice("ref:@".length);
    return tsKey === `ref:_${bare}` || refKeysEqual(`ref:${bare}`, tsKey, conventions);
  }
  const rubyName = rubyKey.slice("ref:".length);
  const tsName = tsKey.slice("ref:".length);
  if (rubyName === "Module.constructor") return tsName === "constructor";
  if (RECEIVER_DROPPING_CONVERSIONS.has(rubyName)) return IDENTIFIER_STRING.test(tsName);
  if (JS_RESERVED_WORDS.has(rubyName) && tsName === `${rubyName}_`) return true;
  if (rubyCompatAliases(rubyName, ["expr"]).includes(tsName)) return true;
  for (const [tsCallee, rubyCallee] of KERNEL_CALLEES) {
    if (rubyName === rubyCallee && tsName === normalizeRef(tsCallee, conventions)) return true;
  }
  if (isEquivalentSpelling(rubyName, tsName, conventions, receiverKind, tsReceiverKind)) {
    return true;
  }
  if (!/[?!=]$/.test(rubyName)) return false;
  return (rubyMethodToTsIgnoringSkip(rubyName, undefined, conventions) ?? []).includes(tsName);
}

/** A path argument names the port's file: `routes.rb` is `routes.ts` and
 *  `application.html.erb` is `application.html.tse` (docs/ruby-ts-conventions.md). */
const RUBY_FILE_EXTENSIONS: Record<string, string> = { ".rb": ".ts", ".erb": ".tse" };
const RUBY_FILE_EXTENSION = /\.e?rb(?![A-Za-z0-9_])/g;

/**
 * A literal's key, through literals.ts#normalizeLiteral so escapes, numeric
 * underscores and symbol-vs-string spellings are absorbed exactly once.
 *
 * On top of that key, a string that is identifier-shaped camelizes: it is a
 * name the port renames by convention, not a value. A Ruby Symbol is a JS
 * string, and CLAUDE.md ("Symbols vs strings") keeps the leading colon where a
 * body's control flow turns on Symbol-vs-String — so `":dump"` and `"dump"` are
 * the same value here and must compare equal.
 */
function normalizeLiteralArg(
  kind: LiteralValue["kind"],
  value: string,
  conventions: Conventions,
): string | ArgFailure {
  const key = normalizeLiteral({ kind, value }, conventions);
  // A token the numeric arm cannot parse is uncomparable, not the value NaN: the
  // TS extractor records a BigInt literal with its `n` suffix (`123n`), which no
  // Ruby token ever spells, so comparing it would manufacture a shape row.
  if (key === "num:NaN" || key === null) return UNPARSEABLE_LITERAL;
  if (!key.startsWith("str:")) return key;
  const text = key.slice("str:".length);
  const bare = text.startsWith(":") ? text.slice(1) : text;
  if (IDENTIFIER_STRING.test(bare)) return `str:${snakeToCamel(bare, conventions)}`;
  const path = text.replace(RUBY_FILE_EXTENSION, (ext) => RUBY_FILE_EXTENSIONS[ext]);
  return `str:${FILE_PATH.test(path) ? path.replaceAll("_", "-") : path}`;
}

/**
 * A kebab-case lookup key, the spelling of a snake_case Symbol a user sees
 * (CLAUDE.md, "Casing is translated, never mirrored"). Only a Ruby Symbol
 * argument, or a String segment of a path `join`, credits it
 * ({@link kebabSpellings}): any other Ruby String, such as an HTTP header name,
 * is a wire value and compares exactly.
 */
const KEBAB_IDENTIFIER = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;

/** A colon-separated task or generator name, which a `rails_command` or Thor `invoke`
 *  String names in the spelling a user types: `active_storage:update` is
 *  `active-storage:update`. */
const TASK_NAME = /^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)+$/;

/** The TS arguments, with each kebab-case string standing at a positional
 *  Ruby Symbol of the same name, or at a segment of a path `join` of two or more
 *  (`Rails.root.join('tmp', 'letter_opener')`), respelled as the Ruby name.
 *  `Array#join` takes one argument, so its separator still compares exactly. */
function kebabSpellings(callName: string, rubyRaw: string[], tsRaw: string[]): string[] {
  const namesTask = callName === "rails_command" || callName === "invoke";
  const readsString = namesTask || (callName === "join" && rubyRaw.length > 1);
  const spelling = namesTask ? TASK_NAME : KEBAB_IDENTIFIER;
  return tsRaw.map((tsArg, i) => {
    const rubyArg = rubyRaw[i];
    if (rubyArg === undefined || !tsArg.startsWith("str:")) return tsArg;
    const prefix = readsString && rubyArg.startsWith("str:") ? "str:" : "sym:";
    if (!rubyArg.startsWith(prefix)) return tsArg;
    const text = unescapeDescriptorText(tsArg.slice("str:".length));
    const name = unescapeDescriptorText(rubyArg.slice(prefix.length));
    return spelling.test(text) && text.replaceAll("-", "_") === name ? `str:${name}` : tsArg;
  });
}

/**
 * A file path, whose snake_case and kebab-case spellings compare equal
 * (CLAUDE.md, "Casing is translated, never mirrored").
 */
const FILE_PATH = /^[\w-]+(?:\/[\w-]+)*\/[\w-]+\.(?:ts|tt|js|json|yml|yaml|html|tse)$/;

/** Split a `kwargs{…}` body on its TOP-LEVEL commas — a value can itself be a
 *  `kwargs{…}`, whose commas are not separators. A `,` inside a `str:` payload
 *  is not one either, and never reaches here: both extractors percent-escape
 *  the four grammar delimiters (extract-ruby-api.rb#escape_descriptor_text,
 *  extract-ts-api.ts#escapeDescriptorText). */
function splitPairs(body: string): string[] {
  const pairs: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === "," && depth === 0) {
      pairs.push(body.slice(start, i));
      start = i + 1;
    }
  }
  pairs.push(body.slice(start));
  return pairs;
}

/**
 * Undo the extractors' delimiter escaping, once the descriptor has been split
 * down to a single payload.
 *
 * The descriptor grammar is a FLAT string split on `,` `=` `{` `}`, and a string
 * value can contain every one of them — `injectJoin(list, collector, ", ")`.
 * Unescaped, that comma splits a `kwargs{…}` into a fragment with no `=` and the
 * whole call site is silently dropped as uncomparable, losing exactly the
 * SQL-fragment arguments RFC 0095 §2 calls load-bearing.
 *
 * Percent- rather than backslash-escaped, because an `rstr:` payload's
 * backslash is NOT free: it is Ruby source that literals.ts#decodeRubyString
 * decodes, so a backslash escape here would be read as a Ruby one. `:` is
 * escaped only in an `rstr:` opener, whose end it marks.
 */
function unescapeDescriptorText(text: string): string {
  return text.replace(/%(25|2C|3A|3D|7B|7D)/g, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

/** Keys go through options-keys.ts#normalizeRubyKey — the same pipeline the
 *  option-key diff uses, which is camelization. Values recurse, so an opaque nested value
 *  makes the whole descriptor uncomparable. Order is not
 *  significant — a Ruby hash literal and a TS object literal carry the same
 *  kwargs whatever order they are written in — so the pairs are sorted. A pair
 *  with no `=` is the `**splat` marker, which has no comparable arity. */
function normalizeKwargs(descriptor: string, conventions: Conventions): string | ArgFailure {
  const body = descriptor.slice("kwargs{".length, -1);
  const pairs: string[] = [];
  for (const pair of splitPairs(body)) {
    const eq = pair.indexOf("=");
    if (eq === -1) return OPAQUE;
    const value = normalizeArgOrFailure(pair.slice(eq + 1), conventions);
    if (typeof value !== "string") return value;
    pairs.push(`${normalizeRubyKey(pair.slice(0, eq))}=${value}`);
  }
  return `kwargs{${pairs.sort().join(",")}}`;
}

/** Why a descriptor has no comparison key. `opaque` is the deliberate
 *  exclusion of a form the two languages cannot agree on;
 *  `unparseableLiteral` is a token {@link normalizeLiteralArg} could not read,
 *  and the two are tallied apart so a normalization regression in the second is
 *  visible rather than absorbed into the first (RFC 0095). */
interface ArgFailure {
  failure: "opaque" | "unparseableLiteral";
}

const OPAQUE: ArgFailure = { failure: "opaque" };
const UNPARSEABLE_LITERAL: ArgFailure = { failure: "unparseableLiteral" };

function negatedConstant(descriptor: string): string | null {
  const constant = /^unary:-const:(.*)$/.exec(descriptor)?.[1];
  return constant === undefined ? null : normalizeNegatedConstantSpelling(constant);
}

/**
 * The canonical comparison key for one argument descriptor, or null when the
 * descriptor is opaque and the site therefore uncomparable.
 *
 * `id:` and `call:` collapse into one `ref:` bucket on both sides: Ripper cannot
 * tell a local read from a zero-arg self-send, the same information loss the
 * weak-call set already works around (extract-ruby-api.rb#inert_receiver?).
 */
function normalizeArgOrFailure(descriptor: string, conventions: Conventions): string | ArgFailure {
  if (OPAQUE_DESCRIPTORS.has(descriptor)) return OPAQUE;
  if (descriptor === "nil") return "nil";
  if (descriptor.startsWith("kwargs{")) return normalizeKwargs(descriptor, conventions);
  if (descriptor.startsWith("unary:")) return negatedConstant(descriptor) ?? OPAQUE;
  if (descriptor.startsWith("binop:")) return OPAQUE;

  const sep = descriptor.indexOf(":");
  if (sep === -1) return OPAQUE;
  const kind = descriptor.slice(0, sep);
  const value = descriptor.slice(sep + 1);
  if (kind === "call" && value.includes("~")) {
    const tilde = value.lastIndexOf("~");
    return `ref:${normalizeRef(value.slice(0, tilde), conventions)}~${value.slice(tilde + 1)}`;
  }
  if (kind === "id" || kind === "call") return `ref:${normalizeRef(value, conventions)}`;
  if (kind === "const") return normalizeConstantSpelling(value) ?? `const:${value}`;
  if (kind === "rstr" || kind === "rsym") {
    const openerEnd = value.indexOf(":");
    const opener = unescapeDescriptorText(value.slice(0, openerEnd));
    const text = decodeRubyString(
      unescapeDescriptorText(value.slice(openerEnd + 1)),
      opener || undefined,
    );
    return normalizeLiteralArg(kind === "rstr" ? "string" : "symbol", text, conventions);
  }
  const literalKind = LITERAL_KINDS[kind];
  return literalKind === undefined
    ? OPAQUE
    : normalizeLiteralArg(literalKind, unescapeDescriptorText(value), conventions);
}

export function normalizeArg(
  descriptor: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
): string | null {
  const key = normalizeArgOrFailure(descriptor, conventions);
  return typeof key === "string" ? key : null;
}

/** Normalize a whole argument list, or the failure of its first uncomparable
 *  member — which reason it was is the tally's key (RFC 0095). */
function normalizeArgsOrFailure(args: string[], conventions: Conventions): string[] | ArgFailure {
  const out: string[] = [];
  for (const arg of args) {
    const key = normalizeArgOrFailure(arg, conventions);
    if (typeof key !== "string") return key;
    out.push(key);
  }
  return out;
}

/** Normalize a whole argument list, or null when any member is opaque. */
export function normalizeArgs(
  args: string[],
  conventions: Conventions = TRAILS_CONVENTIONS,
): string[] | null {
  const keys = normalizeArgsOrFailure(args, conventions);
  return Array.isArray(keys) ? keys : null;
}

/** Names excluded exactly as the call-set gate excludes them (compare.ts):
 *  `super`, which the module-mixin port structurally drops, the NO_JS_CALL_FORM
 *  names whose faithful port emits no call at all, and the Enumerable/Object
 *  idioms whose JS analogue is a different call with different arguments.
 *
 *  Both tables are read at CALL time, not module-evaluation time: compare.ts is
 *  the consumer of this module, so a top-level read of its exports would be an
 *  import-cycle TDZ hazard. */
function isSkippedCallName(name: string): boolean {
  return name === "super" || NO_JS_CALL_FORM.has(name) || JS_ENUMERABLE_ALIASES.has(name);
}

function hasUncomparableFlag(site: CallSite): boolean {
  return site.flags.some((flag) => UNCOMPARABLE_FLAGS.has(flag));
}

/** A mismatch differing only in `ref:` spellings is `naming`; everything else —
 *  a different count, a reordering, a changed literal, a changed kwarg key — is
 *  `shape`. */
function classify(rubyArgs: string[], tsArgs: string[], conventions: Conventions): CallArgClass {
  if (rubyArgs.length !== tsArgs.length) return "shape";
  for (let i = 0; i < rubyArgs.length; i++) {
    if (argKeysEqual(rubyArgs[i], tsArgs[i], conventions)) continue;
    if (kwargsDifferByRefOnly(rubyArgs[i], tsArgs[i], conventions)) continue;
    if (!rubyArgs[i].startsWith("ref:") || !tsArgs[i].startsWith("ref:")) return "shape";
  }
  // A list carrying the SAME refs in a different order is the reordering this
  // comment promises, not a rename: `inject_join(list, collector, join_str)`
  // ported as `injectJoin(nodes, connector, collector)` (to_sql.rb:897) reads
  // ref-for-ref as two renames and is the argument-ORDER defect RFC 0095 exists
  // to catch. Only the gated class sees it, so it must not fall through to
  // `naming`.
  return isPermutation(rubyArgs, tsArgs, conventions) ? "shape" : "naming";
}

/** Two `kwargs{…}` descriptors with the same keys whose every differing value
 *  is a `ref:` on both sides: `owner: owner.class` ported as
 *  `owner: this.owner.constructor` (association.rb:250) is the rename its
 *  positional twin would be, not a changed kwarg. */
function kwargsDifferByRefOnly(rubyKey: string, tsKey: string, conventions: Conventions): boolean {
  if (!rubyKey.startsWith("kwargs{") || !tsKey.startsWith("kwargs{")) return false;
  const ruby = kwargPairs(rubyKey);
  const ts = kwargPairs(tsKey);
  if (ruby.size !== ts.size) return false;
  const rubyRefs: string[] = [];
  const tsRefs: string[] = [];
  for (const [key, rubyValue] of ruby) {
    const tsValue = ts.get(key);
    if (tsValue === undefined) return false;
    if (argKeysEqual(rubyValue, tsValue, conventions)) continue;
    if (!rubyValue.startsWith("ref:") || !tsValue.startsWith("ref:")) return false;
    rubyRefs.push(rubyValue);
    tsRefs.push(tsValue);
  }
  return !isPermutation(rubyRefs, tsRefs, conventions);
}

/** Whether the two lists hold the same argument keys in a different order.
 *  Greedy, not a set difference: {@link argKeysEqual} is not transitive (a Ruby
 *  `empty?` matches both `isEmpty` and `empty`), so a key must be consumed by
 *  the partner it matched. */
function isPermutation(rubyArgs: string[], tsArgs: string[], conventions: Conventions): boolean {
  const remaining = [...tsArgs];
  for (const rubyArg of rubyArgs) {
    const i = remaining.findIndex((tsArg) => argKeysEqual(rubyArg, tsArg, conventions));
    if (i === -1) return false;
    remaining.splice(i, 1);
  }
  return true;
}

/** Drop the leading `this` the mixin idiom adds — only when doing so is what
 *  makes the two lists the same length, so a genuine extra argument still
 *  reads as one. */
function stripMixinReceiver(rubyArgs: string[], tsArgs: string[]): string[] {
  if (tsArgs.length === rubyArgs.length + 1 && tsArgs[0] === MIXIN_RECEIVER) {
    return tsArgs.slice(1);
  }
  return tsArgs;
}

/** Ruby's reflective self-name pseudo-variables, which Ripper hands the
 *  extractor as a plain identifier read. Both denote the name of the enclosing
 *  method — `__callee__` the name it was CALLED through (so an alias reports the
 *  alias), `__method__` the name it was defined as — and neither has a TS
 *  spelling, so the port passes the name as a literal. */
const CALLEE_REFS = new Set(["ref:__callee__", "ref:__method__"]);

/** The resolved-`__callee__` key: the enclosing Ruby method's own name, which
 *  the extractor already knows because it keys every row by it. */
const CALLEE_PREFIX = "callee:";

/** Rewrite a normalized Ruby argument list's `__callee__` / `__method__` reads
 *  to the enclosing method's name (RFC 0099).
 *
 * `check_if_method_has_arguments!(__callee__, args)` is the single largest
 * same-shape block in the argument dimension: the value is statically knowable
 * and the port passes it as `checkIfMethodHasArgumentsBang("eager_load", …)`,
 * which is the faithful port and not a shape divergence.
 *
 * Applied to the VERDICT's lists only — a row still REPORTS the raw
 * `ref:__callee__` it always did, so resolving the value does not re-key the
 * baseline rows of the sites that still diverge for an unrelated reason and make
 * them read as new ones.
 */
function resolveCalleeRefs(args: string[], enclosingRubyName: string | undefined): string[] {
  if (enclosingRubyName === undefined) return args;
  return args.map((arg) => (CALLEE_REFS.has(arg) ? CALLEE_PREFIX + enclosingRubyName : arg));
}

/** Every key a faithful port of `__callee__` can spell: the enclosing method's
 *  name as an identifier read, or — the shape the port actually uses, since TS
 *  has no `__callee__` — as a string/symbol literal of the same name. Both go
 *  through the Ruby→TS name conventions, so `eager_load` also matches
 *  `"eagerLoad"`, and a `?`/`!`/`=` name matches each spelling the table
 *  sanctions. */
function calleeKeys(enclosingRubyName: string, conventions: Conventions): string[] {
  const names = [enclosingRubyName, ...tsCallNameKeys(enclosingRubyName, conventions)];
  const keys = names.map((name) => `ref:${name}`);
  for (const name of names) {
    const literal = normalizeLiteralArg("string", name, conventions);
    if (typeof literal === "string") keys.push(literal);
  }
  return keys;
}

/** A receiver descriptor with an agreeable cross-language spelling: a bare
 *  local/ivar (`id:`) or constant (`const:`) ref, which the port passes through
 *  under the same identifier. Anything else — a chain (`call:`), a literal, an
 *  opaque `?` — falls back to {@link alignBuiltinReceiver}'s strip. */
const SIMPLE_RECEIVER = /^(?:id|const):/;

/** Bare Ruby call name → the ruby-compat exports that port it with the receiver
 *  as argument 1, from {@link RECEIVER_KEYED_RUBY_COMPAT_EXPORTS}. */
const RECEIVER_KEYED_EXPORTS_BY_NAME = new Map<string, Set<string>>();
for (const [mri, { tsExport }] of RECEIVER_KEYED_RUBY_COMPAT_EXPORTS) {
  const name = rubyCallName(mri);
  let exports = RECEIVER_KEYED_EXPORTS_BY_NAME.get(name);
  if (!exports) RECEIVER_KEYED_EXPORTS_BY_NAME.set(name, (exports = new Set()));
  exports.add(tsExport);
}

/**
 * The reflection calls whose trailing argument only asks for private methods
 * too: `respond_to?(name, true)` (`vendor/ruby/v3.3.11/vm_method.c:2864`),
 * `methods(true)`, `method_defined?(name, true)`. trails has no runtime
 * visibility, so the port takes no such argument (docs/porting/visibility.md § "Method
 * visibility is compile-time only") and the Ruby list is compared without it.
 */
const VISIBILITY_FLAG_CALLS = new Set([
  "respond_to?",
  "respond_to_missing?",
  "methods",
  "public_methods",
  "method_defined?",
]);

/** `methods(false)` asks for singleton methods only (`rb_obj_methods`,
 *  `vendor/ruby/v3.3.11/class.c:1960`), so only `true` is a visibility flag. */
const METHODS_LISTS = new Set(["methods", "public_methods"]);

/** The parameters a Rails body forwards as that visibility flag; kept equal to
 *  extract-ruby-api.rb's `VISIBILITY_PARAM_NAMES` by call-args.test.ts. */
export const VISIBILITY_PARAMS = new Set([
  "id:include_private",
  "id:include_private_methods",
  "id:include_all",
  "id:include_priv",
  "id:priv",
]);

/** The Ruby site with a trailing visibility boolean dropped, unless the TS site
 *  still passes it: a `true` / `false` literal, or a forwarded visibility
 *  parameter. Any other trailing argument still compares. */
function withoutVisibilityFlag(ruby: CallSite, ts: CallSite): CallSite {
  if (!VISIBILITY_FLAG_CALLS.has(ruby.name)) return ruby;
  const last = ruby.args[ruby.args.length - 1];
  if (last === undefined || ts.args[ts.args.length - 1] === last) return ruby;
  const flag = METHODS_LISTS.has(ruby.name) ? last === "bool:true" : last.startsWith("bool:");
  if (!flag && !VISIBILITY_PARAMS.has(last)) return ruby;
  return { ...ruby, args: ruby.args.slice(0, -1) };
}

/** Bare Ruby call name → its {@link ENUMERABLE_FREE_FUNCTIONS} export. */
const ENUMERABLE_EXPORTS_BY_NAME = new Map<string, string>(
  [...ENUMERABLE_FREE_FUNCTIONS].map(([mri, tsExport]) => [rubyCallName(mri), tsExport]),
);

/** Whether the TS site is the ruby-compat Enumerable free function for the Ruby
 *  call (`partition(xs, fn)` for `xs.partition { }`). */
function isEnumerableFreeFunction(ruby: CallSite, ts: CallSite): boolean {
  return ts.rubyCompat !== undefined && ENUMERABLE_EXPORTS_BY_NAME.get(ruby.name) === ts.rubyCompat;
}

/** An Enumerable free function's trailing callback, passed by name rather than
 *  as a literal (which the extractor already drops as `block`), is the Ruby
 *  block: dropped when the Ruby site carries one and it alone explains the
 *  extra length beyond the receiver. */
function stripEnumerableBlockArg(ruby: CallSite, ts: CallSite, tsArgs: string[]): string[] {
  if (!isEnumerableFreeFunction(ruby, ts)) return tsArgs;
  if (!ruby.flags.includes("block") && rubyBlockArg(ruby) === undefined) return tsArgs;
  return tsArgs.length === ruby.args.length + 2 ? tsArgs.slice(0, -1) : tsArgs;
}

/** Ruby core `Module#prepend` / `Module#include` / `Object#extend`
 *  (`vendor/ruby/v3.3.11/eval.c:1196,1139,1778`), ported by ruby-compat's
 *  `prepend(klass, mod)` / `include(klass, mod)` / `extend(obj, mod)` with the
 *  Ruby receiver as argument 1. docs/porting/modules.md § "Module mixins" names them as the
 *  ports; aligned by callee only, since `self.include(UrlFor)` on a live
 *  `Module` is the method form and compares as written. A site importing the
 *  `@blazetrails/activesupport` re-export records no `rubyCompat`, so it is
 *  not aligned. */
const MODULE_MIXIN_EXPORTS = new Set(["prepend", "include", "extend"]);

const ACTIVESUPPORT_RECEIVER_EXPORTS = new Map([
  ["compact", "compact"],
  ["stringify_keys", "stringifyKeys"],
]);

/**
 * Whether the TS site carries the Ruby receiver as argument 1: by name, for a
 * {@link RECEIVER_AS_FIRST_ARG} built-in; or by callee, where the name is one
 * Rails also defines (`Relation#merge`) and so never qualifies by name — the TS
 * site then has to be a bare call of the ruby-compat export
 * {@link RECEIVER_KEYED_RUBY_COMPAT_EXPORTS} names for it (`merge(a, b)` for
 * `Hash#merge`). A method call on a receiver (`relation.merge(other)`) records
 * no `rubyCompat`, so it compares as written.
 */
function receiverIsFirstArg(ruby: CallSite, ts: CallSite): boolean {
  if (RECEIVER_AS_FIRST_ARG.has(ruby.name)) return true;
  if (MODULE_MIXIN_EXPORTS.has(ruby.name)) return ts.rubyCompat === ruby.name;
  if (isEnumerableFreeFunction(ruby, ts)) return true;
  const activeSupport = ACTIVESUPPORT_RECEIVER_EXPORTS.get(ruby.name);
  if (activeSupport !== undefined && ts.activeSupport === activeSupport) return true;
  return (
    ts.rubyCompat !== undefined &&
    RECEIVER_KEYED_EXPORTS_BY_NAME.get(ruby.name)?.has(ts.rubyCompat) === true
  );
}

/**
 * Drop the leading argument that IS the Ruby receiver, for the built-ins TS
 * cannot define on a receiver at all (RFC 0099 — see
 * receiver-as-first-arg.ts for what qualifies and, more importantly, what
 * does not). `name.to_s.camelize` is `camelize(name)`; the remaining arguments
 * then compare pairwise, so `truncate(text, 10)` against `text.truncate(20)`
 * still reads as the divergence it is.
 *
 * A SIMPLE receiver — a plain `id:`/`const:` ref the extractor records as
 * `CallSite.recv` — is COMPARED rather than dropped: it is PREPENDED to the
 * Ruby list so `camelize(a)` where Rails wrote `b.camelize` reads as the
 * divergence it is, instead of matching on the call name alone.
 *
 * A CHAINED receiver keeps the strip, and the sites this exists for are why:
 * the Ruby extractor describes `name.to_s.camelize`'s receiver as the inner
 * CALL (`call:to_s`), never as `name`, while the port — correctly, since a TS
 * string is already a string — writes `camelize(name)`. There is no spelling of
 * that receiver the two sides could agree on, so comparing it would re-flag
 * every row this table exists to retire.
 *
 * Same only-when-it-explains-the-length guard as {@link stripMixinReceiver}:
 * a port that also passes a genuine extra argument still reads as one.
 */
function alignBuiltinReceiver(
  ruby: CallSite,
  ts: CallSite,
  rubyArgs: string[],
  tsArgs: string[],
): { rubyArgs: string[]; tsArgs: string[] } {
  if (tsArgs.length !== rubyArgs.length + 1 || !receiverIsFirstArg(ruby, ts)) {
    return { rubyArgs, tsArgs };
  }
  if (ruby.recv !== undefined && SIMPLE_RECEIVER.test(ruby.recv)) {
    return { rubyArgs: [ruby.recv, ...rubyArgs], tsArgs };
  }
  return { rubyArgs, tsArgs: tsArgs.slice(1) };
}

/** The two leading-receiver forms, in the one place the comparator handles them:
 *  the mixin `this` the port adds to a ported module function, and the Ruby
 *  receiver of a built-in TS cannot define on a receiver. Neither can apply to
 *  the same site — a name on the built-in table is never a ported mixin — so
 *  the order is immaterial. */
function alignReceiverArgs(
  ruby: CallSite,
  ts: CallSite,
  tsArgs: string[],
  calleeSigs: ParamInfo[][] | undefined,
  conventions: Conventions,
): { rubyArgs: string[]; tsArgs: string[] } {
  const stripped = stripCalleeReceiverArg(
    ruby,
    ruby.args,
    stripMixinReceiver(ruby.args, stripEnumerableBlockArg(ruby, ts, tsArgs)),
    calleeSigs,
  );
  const aligned = alignPortedReceiver(ruby, alignBuiltinReceiver(ruby, ts, ruby.args, stripped));
  if (ts.recv === undefined || aligned.rubyArgs.length === ruby.args.length) return aligned;
  const [rubyRecv] = normalizeArgs(aligned.rubyArgs.slice(0, 1), conventions) ?? [];
  const [tsFirst] = normalizeArgs(aligned.tsArgs.slice(0, 1), conventions) ?? [];
  return rubyRecv !== undefined &&
    tsFirst !== undefined &&
    argKeysEqual(rubyRecv, tsFirst, conventions)
    ? aligned
    : { rubyArgs: ruby.args, tsArgs: stripped };
}

/** A bare local/ivar argument, whose identifier is what decides whether it is
 *  the receiver the callee declares (`id:this`, `id:rel`). */
const BARE_REF_ARG = /^id:(.+)$/;

/**
 * Drop the explicit receiver argument a call to a ported PRIVATE takes, when the
 * Ruby call has no receiver at all (RFC 0106).
 *
 * `perform_calculation` calls its private siblings on implicit self
 * (calculations.rb:434-458); their trails ports are module functions in the same
 * file whose receiver is a declared parameter — `selectForCount(rel)`,
 * `typeCastPluckValues(result, columns, this)` — so the site carries one
 * argument the Ruby call has no slot for. That is the settled port shape for a
 * Ruby private with no class member to hang on ({@link stripMixinReceiver} is
 * the same alignment for the sites that spell the parameter `this`), not a
 * divergence, and the remaining arguments still compare pairwise.
 *
 * Narrow on purpose. The Ruby call must be receiverless — a call with a receiver
 * is {@link alignPortedReceiver}'s job, which COMPARES it rather than dropping
 * it. The extra argument must be exactly one, some callee signature must have
 * the same length as the TS list, and the parameter in the dropped position must
 * be an explicit receiver by `arity.ts`' own {@link isReceiverParam} — read
 * against an argument that names it (modulo the leading `_` a parameter the
 * body ignores carries), or names `this`. A `this` argument wins the
 * position, since a callee whose leading VALUE parameter happens to be
 * receiver-typed (`typeCastPluckValues`' `result: Result`) would otherwise take
 * the strip away from the receiver the site actually passes.
 *
 * A signature LONGER than the site is still a candidate as long as every
 * parameter past the last argument is optional: Rails'
 * `compare_with_real_token(token, session = nil)` is called with the token
 * alone (request_forgery_protection.rb:519), and the port keeps that defaulted
 * `session`, so only the parameters the site actually fills can be lined up.
 */
function stripCalleeReceiverArg(
  ruby: CallSite,
  rubyArgs: string[],
  tsArgs: string[],
  calleeSigs: ParamInfo[][] | undefined,
): string[] {
  if (ruby.recv !== undefined) return tsArgs;
  if (tsArgs.length !== rubyArgs.length + 1) return tsArgs;
  const sigs = (calleeSigs ?? [])
    .map(stripThis)
    .filter(
      (sig) =>
        sig.length >= tsArgs.length &&
        sig.slice(tsArgs.length).every((param) => param.kind !== "required"),
    );
  const receiverAt = (index: number): boolean =>
    sigs.some((sig) => {
      const ref = BARE_REF_ARG.exec(tsArgs[index]);
      return (
        ref !== null &&
        isReceiverParam(sig[index]) &&
        (ref[1] === MIXIN_RECEIVER.slice("id:".length) ||
          ref[1] === sig[index].name.replace(/^_+/, ""))
      );
    });
  const last = tsArgs.length - 1;
  if (tsArgs[last] === MIXIN_RECEIVER && receiverAt(last)) return tsArgs.slice(0, last);
  if (receiverAt(0)) return tsArgs.slice(1);
  if (receiverAt(last)) return tsArgs.slice(0, last);
  return tsArgs;
}

/**
 * The explicit receiver argument the ported free-function idiom adds
 * (RFC 0099). Ruby `klass.sti_name` is `stiName(klass)` in
 * `inheritance.ts:844` — a Ruby module/class method ported as a top-level
 * function whose FIRST parameter is the receiver, the same shape
 * {@link stripMixinReceiver} handles when the port spells that parameter
 * `this`.
 *
 * Only an `id:` receiver qualifies — a `const:` receiver is the CLASS a
 * `Foo.new(x)` construction names, which the TS side already spells as the
 * `new Foo(x)` callee rather than an argument.
 *
 * The receiver is COMPARED, not stripped: it is prepended to the Ruby list, so
 * `stiName(other)` where Rails wrote `klass.sti_name` still reads as the
 * divergence it is, and only when the extra argument is exactly one — a port
 * that also passes a genuine extra argument keeps reporting.
 */
function alignPortedReceiver(
  ruby: CallSite,
  aligned: { rubyArgs: string[]; tsArgs: string[] },
): { rubyArgs: string[]; tsArgs: string[] } {
  if (aligned.rubyArgs !== ruby.args) return aligned;
  if (ruby.recv === undefined || !/^id:/.test(ruby.recv)) return aligned;
  if (aligned.tsArgs.length !== aligned.rubyArgs.length + 1) return aligned;
  return { rubyArgs: [ruby.recv, ...aligned.rubyArgs], tsArgs: aligned.tsArgs };
}

/**
 * Drop the `nil`s TS must write to reach a block that Ruby wrote as a trailing
 * block (RFC 0099).
 *
 * `sqlite3_adapter.rb:561` declares
 * `alter_table(table_name, foreign_keys = …, check_constraints = …, **options)`
 * and every caller writes `alter_table(table_name) do |definition|`. TS has no
 * block syntax, so the callback is a trailing PARAMETER and the port has to pad
 * every defaulted parameter it skips over — `alterTable(tableName, null, null,
 * null, (definition) => …)`. That padding is forced by the language and carries
 * no information: the callee applies exactly the default expressions Ruby would.
 *
 * Narrow on purpose. Both sides must actually carry a block, the padding must be
 * a pure `nil` TAIL past the arguments Rails passes, and — {@link
 * padsDefaultedParams} — the TS callee must genuinely default those parameters.
 * A `nil` the callee reads as a value is a real divergence and still reads as
 * one.
 */
function stripBlockTailPadding(
  ruby: CallSite,
  ts: CallSite,
  rubyArgs: string[],
  tsArgs: string[],
  calleeSigs: ParamInfo[][] | undefined,
): string[] {
  if (!ruby.flags.includes("block") || !ts.flags.includes("block")) return tsArgs;
  if (tsArgs.length <= rubyArgs.length) return tsArgs;
  if (!tsArgs.slice(rubyArgs.length).every((arg) => arg === "nil")) return tsArgs;
  if (!padsDefaultedParams(calleeSigs, rubyArgs.length, tsArgs.length)) return tsArgs;
  return tsArgs.slice(0, rubyArgs.length);
}

function stripKwargsLeadPadding(
  rubyArgs: string[],
  tsArgs: string[],
  calleeSigs: ParamInfo[][] | undefined,
): string[] {
  if (tsArgs.length <= rubyArgs.length) return tsArgs;
  if (!rubyArgs.at(-1)?.startsWith("kwargs{") || !tsArgs.at(-1)?.startsWith("kwargs{")) {
    return tsArgs;
  }
  const from = rubyArgs.length - 1;
  const to = tsArgs.length - 1;
  if (!tsArgs.slice(from, to).every((arg) => arg === "nil")) return tsArgs;
  if (!padsDefaultedParams(calleeSigs, from, to)) return tsArgs;
  return [...tsArgs.slice(0, from), tsArgs[to]];
}

function stripForwardedLiteralBlock(
  ruby: CallSite,
  ts: CallSite,
  rubyArgs: string[],
  tsArgs: string[],
  calleeSigs: ParamInfo[][] | undefined,
): string[] {
  if (!ruby.flags.includes("block") || rubyBlockArg(ruby) !== undefined) return tsArgs;
  if (ts.flags.includes("block") || tsArgs.length !== rubyArgs.length + 1) return tsArgs;
  const at = rubyArgs.length;
  const callable = (calleeSigs ?? []).some((raw) => {
    const param = stripThis(raw)[at];
    return param !== undefined && (param.kind === "block" || param.admitsFunction === true);
  });
  return callable ? tsArgs.slice(0, at) : tsArgs;
}

/** Whether some TS signature of the callee declares every parameter in
 *  `[from, to)` with a default or a `?` — the check that keeps
 *  {@link stripBlockTailPadding} from swallowing a `nil` the callee treats as a
 *  value. An unresolved callee (no signature in the package) answers no: the
 *  padding is only provably inert when the declaration says so. */
function padsDefaultedParams(
  calleeSigs: ParamInfo[][] | undefined,
  from: number,
  to: number,
): boolean {
  return (calleeSigs ?? []).some((raw) => {
    const sig = stripThis(raw);
    for (let i = from; i < to; i++) {
      if (sig[i]?.kind !== "optional") return false;
    }
    return true;
  });
}

/** A gem manifest Rails names, against the npm manifests the port writes in its
 *  place: an app's or plugin's `Gemfile` is its `package.json` or
 *  `pnpm-workspace.yaml`, and a gemspec is its `package.json`. Ruled by the
 *  operator on 2026-11-18. */
const RUBY_MANIFEST_FILES: Record<string, readonly string[]> = {
  "str:Gemfile": ["str:package.json", "str:pnpm-workspace.yaml"],
  "str:%name%.gemspec": ["str:package.json"],
};

const CONSTANT_SHAPED_SEND = /^ref:[A-Z][A-Z0-9_]*$/;

/** Two argument keys naming the same value. Only `ref:` keys and a Ruby gem
 *  manifest ({@link RUBY_MANIFEST_FILES}) have more than one spelling; any other
 *  literal key is already canonical. */
function argKeysEqual(rubyKey: string, tsKey: string, conventions: Conventions): boolean {
  if (Object.hasOwn(RUBY_MANIFEST_FILES, rubyKey) && RUBY_MANIFEST_FILES[rubyKey].includes(tsKey)) {
    return true;
  }
  if (rubyKey.startsWith(CALLEE_PREFIX)) {
    return calleeKeys(rubyKey.slice(CALLEE_PREFIX.length), conventions).includes(tsKey);
  }
  if (rubyKey.startsWith("ref:") && tsKey.startsWith("ref:"))
    return refKeysEqual(rubyKey, tsKey, conventions);
  if (CONSTANT_SHAPED_SEND.test(rubyKey) && tsKey === `const:${rubyKey.slice("ref:".length)}`) {
    return true;
  }
  if (rubyKey.startsWith("kwargs{") && tsKey.startsWith("kwargs{")) {
    return kwargsKeysEqual(rubyKey, tsKey, conventions);
  }
  return (
    rubyKey === tsKey ||
    keptSymbolColon(rubyKey, tsKey) ||
    markedMethodName(rubyKey, tsKey, conventions)
  );
}

/**
 * A Symbol naming a `?` / `!` / `=` method against the TS spelling of that
 * method: `to_enum(:transform_keys!)` (strong_parameters.rb:911) is
 * `toEnum(this, "transformKeysBang")`, by the table {@link refKeysEqual} asks.
 */
function markedMethodName(rubyKey: string, tsKey: string, conventions: Conventions): boolean {
  if (!rubyKey.startsWith("str:") || !tsKey.startsWith("str:")) return false;
  const rubyName = rubyKey.slice("str:".length);
  if (!/^[a-z_][a-z0-9_]*[?!=]$/.test(rubyName)) return false;
  return (rubyMethodToTsIgnoringSkip(rubyName, undefined, conventions) ?? []).includes(
    tsKey.slice("str:".length),
  );
}

/**
 * Two `kwargs{…}` descriptors carrying the same keys with equal values.
 *
 * A kwargs value is an argument key like any other — `shard: shard.to_sym`
 * (connection_handling.rb:103) is the same `ref:toSym` residue whether it sits
 * at a positional slot or inside the hash — so the values compare through
 * {@link argKeysEqual} rather than by the raw string equality that would class
 * a nested-only difference as a `shape` row.
 */
function kwargsKeysEqual(rubyKey: string, tsKey: string, conventions: Conventions): boolean {
  const ruby = kwargPairs(rubyKey);
  const ts = kwargPairs(tsKey);
  if (ruby.size !== ts.size) return false;
  for (const [key, rubyValue] of ruby) {
    const tsValue = ts.get(key);
    if (tsValue === undefined || !argKeysEqual(rubyValue, tsValue, conventions)) return false;
  }
  return true;
}

/** The key→value pairs of an already-normalized `kwargs{…}` descriptor. A
 *  fragment carrying no `=` keys itself, so it can only ever match the
 *  identical fragment. */
function kwargPairs(descriptor: string): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const pair of splitPairs(descriptor.slice("kwargs{".length, -1))) {
    const eq = pair.indexOf("=");
    if (eq === -1) pairs.set(pair, pair);
    else pairs.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  return pairs;
}

/**
 * Whether the TS key is the Ruby one written in the colon-kept Symbol spelling
 * (RFC 0099). A Ruby Symbol is a JS string and CLAUDE.md ("Symbols vs strings")
 * keeps the leading colon, so `:"restrict_dependent_destroy.has_many"`
 * (has_many_association.rb#handle_dependency) is the port's
 * `":restrict_dependent_destroy.has_many"`.
 *
 * {@link normalizeLiteralArg} already absorbs the colon for an
 * IDENTIFIER-shaped value, on its way through the camelization every such name
 * takes; a value that camelization does not apply to — a dotted i18n key —
 * reached comparison with the colon still on it. Reconciled here rather than in
 * the key so the strip is only ever the one direction the convention runs:
 * `":x"` is `:x`, and a Ruby `":x"` STRING is not silently the same value as
 * the Ruby string `"x"`.
 */
function keptSymbolColon(rubyKey: string, tsKey: string): boolean {
  return rubyKey.startsWith("str:") && tsKey === `str::${rubyKey.slice("str:".length)}`;
}

/** The Ruby `Regexp.new` receiver, in `CallSite.recv` spelling. `Regexp.new`
 *  is the ONLY call whose flag argument the two languages spell differently,
 *  so the equivalence below is scoped to it. */
const REGEXP_RECEIVER = "const:Regexp";

/** Ruby's Regexp option constants, and the JS flag letter each one means.
 *  Ruby `MULTILINE` is dot-matches-newline, which JS spells `s` — JS `m` is
 *  Ruby's default anchor behaviour and has no Ruby constant. `EXTENDED` has no
 *  JS equivalent at all and is deliberately absent, so a site passing it keeps
 *  reporting rather than comparing equal to some other flag string. */
const RUBY_REGEXP_OPTIONS: Record<string, string> = {
  "Regexp::IGNORECASE": "i",
  "Regexp::MULTILINE": "s",
};

/**
 * The canonical flag descriptor for one `Regexp.new` / `new RegExp` flag
 * argument, or undefined when the argument is not a flag spelling either
 * language sanctions.
 *
 * Ruby's second `Regexp.new` argument is the option argument, and any truthy
 * value means IGNORECASE — `Regexp.new(strings.join("|"), true)`
 * (activesupport/lib/active_support/parameter_filter.rb:121-122) is exactly
 * `Regexp::IGNORECASE`. JS spells the same argument as a flag string, so the
 * faithful port passes `"i"`. Same argument, same meaning, one letter of
 * language punctuation between them.
 *
 * An OR of two option constants is out of reach here, and structurally rather
 * than by omission: extract-ruby-api.rb:2580 describes any `|` expression as
 * the bare operator (`binop:|`) with its operands discarded, and `binop:` is an
 * OPAQUE descriptor, so such a site is SKIPPED as uncomparable long before this
 * function sees it. Recovering it would mean widening the extractor's
 * descriptor grammar for every consumer; no vendored Rails call site spells the
 * flag that way.
 */
function regexpFlagKey(key: string): string | undefined {
  if (key === "bool:true") return "reflags:i";
  if (key === "bool:false" || key === "nil") return "reflags:";
  if (key.startsWith("const:")) {
    const flag = RUBY_REGEXP_OPTIONS[key.slice("const:".length)];
    return flag === undefined ? undefined : `reflags:${flag}`;
  }
  if (key.startsWith("str:")) {
    const flags = key.slice("str:".length);
    return /^[dgimsuvy]*$/.test(flags) ? `reflags:${[...flags].sort().join("")}` : undefined;
  }
  return undefined;
}

/**
 * An argument list with a Regexp construction's flag argument rewritten to its
 * canonical descriptor, so Ruby's flag boolean and JS's flag string compare
 * equal (RFC 0106).
 *
 * Scoped to `Regexp.new` — the equivalence is a property of that constructor's
 * second argument, not of `true` and `"i"`, and a global one would mask a
 * genuine changed-literal defect anywhere else. A flag spelling neither side
 * sanctions is left alone and still reports.
 */
function withRegexpFlagKeys(ruby: CallSite, args: string[]): string[] {
  if (ruby.name !== "new" || ruby.recv !== REGEXP_RECEIVER || args.length < 2) return args;
  const flag = regexpFlagKey(args[1]);
  return flag === undefined ? args : [args[0], flag, ...args.slice(2)];
}

function argsEqual(rubyArgs: string[], tsArgs: string[], conventions: Conventions): boolean {
  return (
    rubyArgs.length === tsArgs.length &&
    rubyArgs.every((arg, i) => argKeysEqual(arg, tsArgs[i], conventions))
  );
}

/** Every TS spelling a Ruby call name can faithfully take, through the same
 *  table {@link refKeysEqual} asks — so a `?` / `!` / `=` name pairs against the
 *  spelling the port actually chose. `new` is `constructor`, exactly as the
 *  call-set gate credits `new Foo()` (extract-ts-api.ts#callSiteName). */
function tsCallNameKeys(rubyName: string, conventions: Conventions): string[] {
  const quantity = NATIVE_FORM_ANALOGUES.get(rubyName)?.argument;
  if (quantity !== undefined) return [quantity.tsCall];
  if (rubyName === "new") return ["constructor"];
  const keyed = keyedFormName(rubyName);
  const forms = keyed === undefined ? [] : [keyed];
  if (/[?!=]$/.test(rubyName))
    return [...(rubyMethodToTsIgnoringSkip(rubyName, undefined, conventions) ?? []), ...forms];
  return [snakeToCamel(rubyName, conventions), ...forms];
}

function keyedFormName(rubyName: string): string | undefined {
  const analogue = NATIVE_FORM_ANALOGUES.get(rubyName);
  return analogue?.key === true ? `${NATIVE_FORM_PREFIX}${analogue.form}` : undefined;
}

function onSameHash(ruby: CallSite, ts: CallSite, conventions: Conventions): boolean {
  const [, ivar, tail] = ruby.recv?.match(/^(?:id|call):(@*)(\w+)$/) ?? [];
  if (tail === undefined) return false;
  const name = snakeToCamel(tail, conventions);
  return ts.recv === `id:${name}` || (ivar !== "" && ts.recv === `id:_${name}`);
}

function hashFormKeys(ruby: CallSite, ts: CallSite): [string, string] | CallArgSkipReason {
  const [, kind, rubyKey] = ruby.args[0]?.match(/^(sym|str):(.*)$/s) ?? [];
  if (rubyKey === undefined) return "opaqueRubyArg";
  const tsKey = ts.args[0]?.match(/^(?:str|sym):(.*)$/s)?.[1];
  if (tsKey === undefined) return "opaqueTsArg";
  if (kind === "str") return [`str:${rubyKey}`, `str:${tsKey}`];
  return [`str:${normalizeRubyKey(rubyKey)}`, `str:${normalizeRubyKey(tsKey.replace(/^:/, ""))}`];
}

/** The descriptor of a `&blk` block-pass the Ruby site's argument list dropped
 *  — `&block` is `blockarg=ref:block` (extract-ruby-api.rb#describe_args) —
 *  or undefined at a site that passes no block. */
function rubyBlockArg(ruby: CallSite): string | undefined {
  return ruby.flags.find((flag) => flag.startsWith("blockarg="))?.slice("blockarg=".length);
}

/** Where the TS site passes the block the Ruby site block-passed, or -1 when it
 *  passes no such argument.
 *
 *  TS has no `&`, so the port forwards the block as an ordinary argument —
 *  `associatedTable(key, block)` (predicate-builder.ts:79) for
 *  `predicate_builder.rb:100`'s `associated_table(key, &block)` — which the TS
 *  extractor cannot tell from a value argument. The Ruby-side descriptor is
 *  what names it. */
function tsBlockArgIndex(ruby: CallSite, ts: CallSite): number {
  const blockArg = rubyBlockArg(ruby);
  return blockArg === undefined ? -1 : ts.args.lastIndexOf(blockArg);
}

/** The TS argument list with the forwarded block dropped, so that a
 *  block-passing Ruby site scores against its block-carrying TS counterpart on
 *  the arguments the two actually share ({@link tsBlockArgIndex}). */
function stripForwardedBlockArg(ruby: CallSite, ts: CallSite): string[] {
  const index = tsBlockArgIndex(ruby, ts);
  return index === -1 ? ts.args : ts.args.filter((_, i) => i !== index);
}

/**
 * Whether a candidate pairs a block-passing Ruby site with the TS site that
 * carries the block, and a block-less Ruby site with one that does not — the
 * {@link pairCallSites} tie-break that keeps two occurrences of a name
 * differing only in a block from being interchangeable.
 *
 * `predicate_builder.rb:100` calls `associated_table(key, &block)` and `:108`
 * calls `associated_table(key)`; both describe as `(key)`, because the
 * block-pass is a flag rather than an argument, so both agree exactly with both
 * of the port's two sites and source order strands the block-less Ruby site
 * against the block-carrying TS one. The block is the only thing that
 * distinguishes them, so it is what the tie is broken on.
 */
function blockAffinity(ruby: CallSite, ts: CallSite): number {
  const rubyCarries = rubyBlockArg(ruby) !== undefined || ruby.flags.includes("block");
  const tsCarries = tsBlockArgIndex(ruby, ts) !== -1 || ts.flags.includes("block");
  return rubyCarries === tsCarries ? 1 : 0;
}

/**
 * How well two same-named call sites' argument lists agree, for
 * {@link pairCallSites}. Higher is a better pairing. Ordered so that an exact
 * argument-list agreement always outranks a mere arity agreement, which in turn
 * outranks any number of positional key matches — a 3-argument list agreeing on
 * all 3 must never outrank the 4-argument list that agrees on all 4.
 *
 * An opaque list has no keys to score, so it scores as if every position agreed
 * — below an exact agreement, above any PARTIAL one of the same arity. That is
 * the honest reading (the site is uncomparable, not divergent) and it is
 * load-bearing: `attributes.rb:245`'s single `Attribute.from_database` against
 * the port's three, one of which passes an uncomparable `?? null`, would
 * otherwise abandon the uncomparable-but-plausible site for the one that scores
 * a single positional hit — turning a skip into a manufactured shape row.
 *
 * Arity is read off the STRIPPED lists, the ones the verdict is reached on.
 * On the raw lists it is backwards for every {@link RECEIVER_AS_FIRST_ARG}
 * name: the port's correct site there always carries one argument MORE than
 * Rails' (the receiver), so a raw comparison hands the arity bonus to the site
 * that happens to have the same raw count — the wrong one — and the greedy
 * assignment takes it whenever the key matches tie.
 */
function argSimilarity(ruby: CallSite, ts: CallSite, conventions: Conventions): number {
  const forwarded = stripForwardedBlockArg(ruby, ts);
  const aligned = alignReceiverArgs(ruby, ts, forwarded, undefined, conventions);
  const sameArity =
    aligned.rubyArgs.length === aligned.tsArgs.length &&
    (!receiverIsFirstArg(ruby, ts) ||
      ruby.recv === undefined ||
      ts.recv !== undefined ||
      forwarded.length === ruby.args.length + 1)
      ? 1
      : 0;
  const rubyArgs = normalizeArgs(aligned.rubyArgs, conventions);
  const tsArgs = normalizeArgs(aligned.tsArgs, conventions);
  if (rubyArgs === null || tsArgs === null) {
    return sameArity * 1_000 + Math.min(aligned.rubyArgs.length, aligned.tsArgs.length);
  }
  if (argsEqual(rubyArgs, tsArgs, conventions)) return 1_000_000;
  let matches = 0;
  for (let i = 0; i < Math.min(rubyArgs.length, tsArgs.length); i++) {
    if (argKeysEqual(rubyArgs[i], tsArgs[i], conventions)) matches++;
  }
  return sameArity * 1_000 + matches;
}

/**
 * How closely the TS site's receiver names the Ruby receiver, modulo `@` / `_` /
 * camelCase: 2 where the TS site keeps it as its receiver, 1 where it moved it
 * into argument 1, 0 otherwise. The {@link pairCallSites} tie-break after
 * {@link blockAffinity}.
 *
 * `attribute_set/builder.rb:36-39`'s `values.keys | types.keys | @attributes.keys`
 * against a port whose `values` arm reads a Hash or an `IndexedRow` carries
 * one more `keys` site than Rails; `@attributes` ties between `keys(values)`
 * and `keys(_attributes)`, and source order took the wrong one. The kept
 * receiver outranks the moved one so that `values` takes `values.keys()`,
 * whose empty argument list would otherwise agree exactly with `@attributes`.
 * Only a real Ruby `recv` counts: Ruby's argument 1 is never its receiver.
 */
function receiverAffinity(ruby: CallSite, ts: CallSite, conventions: Conventions): number {
  const rubyRef = ruby.recv?.match(/^id:@?(\w+)$/)?.[1];
  if (rubyRef === undefined) return 0;
  const tsRef = (ts.recv ?? ts.args[0])?.match(/^id:_?(\w+)$/)?.[1];
  if (tsRef !== snakeToCamel(rubyRef, conventions)) return 0;
  return ts.recv !== undefined ? 2 : 1;
}

/** TS names that are language punctuation rather than a ported call, so pairing
 *  a same-named Ruby site against one compares a real argument list against a
 *  binding slot. Ruby's `strategy.call(raw_post)` (parameters.rb:95) invokes a
 *  proc; TS invokes a callable value as `strategy(rawPost)` — every TS
 *  `fn.call(host, …)` is `Function.prototype.call`, whose first argument is a
 *  this-binding and never the proc's own first argument.
 *
 *  Both shapes it produces are punctuation: the settled Ruby-`include` mixin
 *  idiom (`request.ts:1008`'s
 *  `_parseFormattedParameters.call(this._paramsHost, …)`, whose ported site
 *  really does pass `this.rawPost`, at `parameters.ts:192`), and a builtin
 *  bound off a prototype (`deflater.ts:81`'s
 *  `Object.prototype.hasOwnProperty.call(headers, CONTENT_TYPE)`). Neither is
 *  the port OF a Ruby `.call`: `deflater.rb:149`'s
 *  `@condition.call(env, status, headers, body)` is ported at `deflater.ts:85`
 *  as the plain invocation `this.condition(env, status, headers, body)`, which
 *  is the only spelling TS has for invoking a callable value. So a Ruby proc
 *  call pairs against a TS `call` site only by accident, and the pairing it
 *  produced is the one baseline row this constant retires. */
const TS_CALL_HOMONYMS = new Set(["call"]);

/** A receiverless zero-argument Ruby site is a self-reader, and a TS site that
 *  passes arguments to a plain local is a send to a collaborator, so the two
 *  are different calls that merely share a name. `crud.rb:25`'s
 *  `um.offset(offset)` holds both on the Ruby side: the outer `um.offset` is
 *  `weak` and dropped by {@link comparableRubySites}, and the inner `offset`
 *  reader has no TS site, because `this.offset` is a getter. Without this
 *  check the reader pairs against `um.offset(this.offset)` (`crud.ts`) and
 *  reports a shape row for a body that is line-for-line. */
function isSelfReaderAgainstLocalSend(ruby: CallSite, ts: CallSite): boolean {
  return (
    ruby.recv === undefined &&
    ruby.args.length === 0 &&
    ruby.flags.every((flag) => flag === "guarded") &&
    ts.args.length > 0 &&
    ts.recv?.startsWith("id:") === true
  );
}

/** The port writes `x?.()` / `x?.m()` for a call Ruby makes unconditionally.
 *  The Ruby extractor flags `guarded` a site written `&.`, one whose body asks
 *  `respond_to?` / `defined?`, and one whose receiver the body tests. */
export function callsOptionally(ruby: CallSite, ts: CallSite): boolean {
  return ts.flags.includes("optional") && !ruby.flags.includes("guarded");
}

/** The Ruby call of each pair {@link callsOptionally} reports. A `weak` or
 *  `underscored` site, which the argument gate leaves out, counts here. */
export function optionalCallsOf(
  rubySites: readonly CallSite[],
  tsSites: readonly CallSite[],
  conventions: Conventions = TRAILS_CONVENTIONS,
): CallSite[] {
  if (!tsSites.some((ts) => ts.flags.includes("optional"))) return [];
  return pairCallSites(rubySites, tsSites, conventions)
    .filter(({ ruby, ts }) => callsOptionally(ruby, ts))
    .map(({ ruby }) => ruby);
}

/**
 * Pair the call sites of one already name-matched (Ruby, TS) method pair: each
 * Ruby site named `x` against the TS site whose name is a faithful spelling of
 * `x` and whose ARGUMENT LIST agrees with it best (RFC 0099). No new METHOD
 * matching is introduced — the method pair is the one checkCalls already
 * received; this is only which site within the two bodies compares against
 * which.
 *
 * Source order is the wrong pairing as soon as a body calls one name twice.
 * `sqlite3_adapter.rb:477` constructs `SQLite3Adapter::Version` once and the
 * port constructs `Version` three times (a `"0.0.0"` guard arm among them);
 * zipping by index compares Rails' single construction against whichever
 * occurrence happens to come first and manufactures a shape row for a body that
 * is correct. Both streams stay in source order for TIE-BREAKING only, so a
 * body whose occurrences are indistinguishable pairs exactly as before.
 *
 * A Ruby site with no unconsumed TS counterpart is dropped rather than
 * reported: "the port makes no such call" is the call-set gate's finding
 * (call-mismatches.json), and re-reporting it here as an argument mismatch
 * would double-count one divergence in two artifacts. The assignment is still
 * maximal — a candidate whose two endpoints are both free is always taken — so
 * within one name it consumes exactly the min(Ruby, TS) sites the source-order
 * zip did, and nothing that used to be compared silently stops being compared.
 *
 * Greedy over the globally best-scoring candidate, ties broken by
 * {@link blockAffinity}, then {@link receiverAffinity}, and then by source
 * order on the Ruby then the TS side,
 * so the verdict never depends on the order the candidates were enumerated in.
 */
export function pairCallSites(
  rubySites: readonly CallSite[],
  tsSites: readonly CallSite[],
  conventions: Conventions = TRAILS_CONVENTIONS,
): { ruby: CallSite; ts: CallSite }[] {
  const candidates: {
    rubyIdx: number;
    tsIdx: number;
    score: number;
    block: number;
    receiver: number;
  }[] = [];
  rubySites.forEach((ruby, rubyIdx) => {
    const keys = new Set(tsCallNameKeys(ruby.name, conventions));
    tsSites.forEach((ts, tsIdx) => {
      if (!keys.has(ts.name)) return;
      if (TS_CALL_HOMONYMS.has(ts.name)) return;
      if (ts.name.startsWith(NATIVE_FORM_PREFIX) && !onSameHash(ruby, ts, conventions)) return;
      if (isSelfReaderAgainstLocalSend(ruby, ts)) return;
      candidates.push({
        rubyIdx,
        tsIdx,
        score: argSimilarity(ruby, ts, conventions),
        block: blockAffinity(ruby, ts),
        receiver: receiverAffinity(ruby, ts, conventions),
      });
    });
  });
  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      b.block - a.block ||
      b.receiver - a.receiver ||
      a.rubyIdx - b.rubyIdx ||
      a.tsIdx - b.tsIdx,
  );
  const takenRuby = new Set<number>();
  const takenTs = new Set<number>();
  const matched = new Map<number, number>();
  for (const { rubyIdx, tsIdx } of candidates) {
    if (takenRuby.has(rubyIdx) || takenTs.has(tsIdx)) continue;
    takenRuby.add(rubyIdx);
    takenTs.add(tsIdx);
    matched.set(rubyIdx, tsIdx);
  }
  return rubySites.flatMap((ruby, rubyIdx) => {
    const tsIdx = matched.get(rubyIdx);
    return tsIdx === undefined ? [] : [{ ruby, ts: tsSites[tsIdx] }];
  });
}

/**
 * The Ruby sites the argument gate compares, given the TS body they will pair
 * against.
 *
 * A `weak` site — one whose receiver `extract-ruby-api.rb#inert_receiver?` read
 * as a literal or a plain local (`xs.map`, `opts.fetch`) — is dropped, because a
 * name that collides with an unrelated ported method says nothing about the
 * port. But that is a receiver heuristic, not a verdict: a local can hold a
 * ported object, and `table.foreign_key(...)` (schema_definitions.rb:242) is
 * weak even though `table` is a `TableDefinition` — so `add_to` → `foreign_key`
 * compared nothing while `schema-definitions.ts:842` made exactly that call.
 *
 * So a weak site is RESTORED when both hold (RFC 0099):
 *
 * - `declaredInComparedFile(name)` — the Ruby file being compared (with its
 *   included modules flattened in) declares a method of that name, so the
 *   receiver is a ported collaborator sitting right there
 *   (`foreign_key`, `grouped_records`, `transform_value`, `selected_shard`)
 *   rather than an Enumerable/String builtin, which no ported file declares.
 * - the TS body still has an unconsumed same-named site once every non-weak
 *   Ruby site has claimed one — the port makes that call, so there is a real
 *   pair to compare.
 *
 * Sites are consumed in source order and the surviving list stays in source
 * order, so the pairing {@link pairCallSites} then performs is unchanged for any
 * body that had no spare TS site.
 */
export function comparableRubySites(
  rubySites: readonly CallSite[],
  tsSites: readonly CallSite[],
  declaredInComparedFile: (rubyName: string) => boolean,
  conventions: Conventions = TRAILS_CONVENTIONS,
): CallSite[] {
  const budget = new Map<string, number>();
  for (const ts of tsSites) budget.set(ts.name, (budget.get(ts.name) ?? 0) + 1);
  const consume = (name: string): boolean => {
    for (const key of tsCallNameKeys(name, conventions)) {
      const left = budget.get(key) ?? 0;
      if (left > 0) {
        budget.set(key, left - 1);
        return true;
      }
    }
    return false;
  };
  for (const ruby of rubySites) {
    if (!ruby.flags.includes("weak") && !isStringNew(ruby)) consume(ruby.name);
  }
  return rubySites.filter(
    (ruby) =>
      (!isStringNew(ruby) && !ruby.flags.includes("weak")) ||
      (!TS_CALL_HOMONYMS.has(ruby.name) &&
        declaredInComparedFile(ruby.name) &&
        consume(ruby.name)) ||
      hasNativeFormSite(ruby, tsSites, conventions),
  );
}

/**
 * Ruby's `x.reader.call(a, b)` reads a Proc and invokes it, two call nodes
 * (`i18n/interpolate/ruby.rb:43`'s
 * `config.missing_interpolation_argument_handler.call(key, values, string)`).
 * JS has no `Proc#call`, so the port invokes the read's result and the two
 * collapse into one `reader(a, b)` site. Where the TS body holds that collapsed
 * site, the zero-argument reader takes the `call`'s arguments and the `call`
 * site is dropped, so the pair compares what the invocation passes.
 */
export function foldReaderProcCalls(
  rubySites: readonly CallSite[],
  tsSites: readonly CallSite[],
  conventions: Conventions = TRAILS_CONVENTIONS,
): CallSite[] {
  const folded: CallSite[] = [];
  for (const site of rubySites) {
    const reader = folded.at(-1);
    if (
      site.name === "call" &&
      site.args.length > 0 &&
      reader !== undefined &&
      reader.args.length === 0 &&
      site.recv === `call:${reader.name}` &&
      tsSites.some(
        (ts) =>
          ts.args.length === site.args.length &&
          tsCallNameKeys(reader.name, conventions).includes(ts.name),
      )
    ) {
      folded[folded.length - 1] = { ...reader, args: site.args, flags: site.flags };
      continue;
    }
    folded.push(site);
  }
  return folded;
}

/** A Ruby `String.new` (`parser.rb:161`, `type/string.rb:35`), which ports as
 *  the JS string itself, `""` or the value: no TS call answers it, so it takes
 *  no `new` from the body. */
function isStringNew(ruby: CallSite): boolean {
  return ruby.name === "new" && ruby.recv === STRING_RECEIVER;
}

const STRING_RECEIVER = "const:String";

function hasNativeFormSite(
  ruby: CallSite,
  tsSites: readonly CallSite[],
  conventions: Conventions,
): boolean {
  const keyed = keyedFormName(ruby.name);
  return (
    keyed !== undefined &&
    tsSites.some((ts) => ts.name === keyed && onSameHash(ruby, ts, conventions))
  );
}

interface Quantity {
  coefficient: number;
  refs: string[];
}

function quantityOf(site: CallSite, index: number, conventions: Conventions): Quantity | undefined {
  const arg = site.args[index];
  if (arg === undefined) return undefined;
  let factors = [arg];
  if (arg === "binop:*") {
    const products = site.flags.filter((flag) => flag.startsWith("product="));
    if (products.length !== 1) return undefined;
    factors = products[0].slice("product=".length).split("*");
  }
  const quantity: Quantity = { coefficient: 1, refs: [] };
  for (const factor of factors) {
    if (factor.startsWith("num:"))
      quantity.coefficient *= Number(factor.slice(4).replace(/_/g, ""));
    else if (factor.startsWith("id:"))
      quantity.refs.push(normalizeRef(factor.slice(3), conventions));
    else return undefined;
  }
  if (!Number.isFinite(quantity.coefficient)) return undefined;
  quantity.refs.sort();
  return quantity;
}

/** Two quantities are equal when their coefficients agree and each Ruby ref
 *  pairs with one TS ref by {@link refKeysEqual}, so `@interval` pairs with
 *  `_interval` and a bare `interval` does not. */
function quantitiesEqual(
  ruby: Quantity,
  factor: number,
  ts: Quantity,
  conventions: Conventions,
): boolean {
  if (
    quantityKey({ coefficient: ruby.coefficient, refs: [] }, factor) !==
    quantityKey({ coefficient: ts.coefficient, refs: [] }, 1)
  ) {
    return false;
  }
  if (ruby.refs.length !== ts.refs.length) return false;
  const unused = [...ts.refs];
  return ruby.refs.every((ref) => {
    const at = unused.findIndex((t) => refKeysEqual(`ref:${ref}`, `ref:${t}`, conventions));
    if (at === -1) return false;
    unused.splice(at, 1);
    return true;
  });
}

function quantityKey(quantity: Quantity, factor: number): string {
  const coefficient = Number((quantity.coefficient * factor).toPrecision(12));
  return ["qty:" + coefficient, ...quantity.refs].join("*");
}

/** Compare one name-matched pair of call sites, mirroring
 *  literals.ts#compareLiteral's verdict shape. "skip" whenever the two
 *  languages cannot agree on the site at all — a splat / double-splat /
 *  block-pass on either side, an opaque descriptor anywhere in either list, or
 *  a call name the call-set gate already excludes. A `block` flag is NOT a
 *  skip: both extractors drop the block from the argument list and flag the
 *  site, so the remaining arguments still compare.
 *
 *  `enclosingRubyName` is the Ruby method whose body both sites are in — the
 *  value of `__callee__` / `__method__` there ({@link resolveCalleeRefs}).
 *  `calleeSigs` are the TS signatures of the method being CALLED, which
 *  {@link stripBlockTailPadding} reads to tell inert padding from a value. */
/**
 * The Symbol-vs-String discriminator, on call ARGUMENTS (RFC 0099).
 *
 * `compareLiteral` already enforces it on PARAMETER DEFAULTS, off
 * `ParamInfo.symbolDiscriminated` — which extract-ruby-api.rb:201 sets on a
 * parameter whose method body branches on `Symbol === x`. Arguments had no
 * equivalent, so a colon-less TS string silently matched a Ruby Symbol
 * everywhere: `normalizeLiteralArg` folds `":short"` and `"short"` onto the
 * same key, by design, because at a NON-discriminated position they are the
 * same value.
 *
 * At a discriminated position they are not. CLAUDE.md ("Symbols vs strings")
 * requires the port to keep the leading colon there — it is the discriminator
 * Ruby gets from the type — so a bare string is a body that bypassed the
 * branch. This runs on the RAW descriptors, after the normalized lists have
 * already matched: the normalized keys cannot express the difference.
 *
 * Deliberately narrow. The callee's params are the ones the enclosing Ruby FILE
 * defines, so only a same-file callee arms the strict arm, and a site whose
 * argument lists {@link alignReceiverArgs} had to re-align is skipped because
 * the Ruby positions no longer index the callee's params. Making every Ruby
 * Symbol argument strict was measured at +191 rows over 1047, overwhelmingly
 * ports of names that are not discriminated at all — the "wave of false rows"
 * RFC 0099 rules out.
 */
function symbolDiscriminatedAt(params: ParamInfo[] | undefined, index: number): boolean {
  const positional = (params ?? []).filter((p) => p.kind === "required" || p.kind === "optional");
  return positional[index]?.symbolDiscriminated === true;
}

function symbolDiscriminatedKwarg(params: ParamInfo[] | undefined, key: string): boolean {
  return (params ?? []).some(
    (p) => p.kind === "keyword" && p.name === key && p.symbolDiscriminated,
  );
}

/** A Ruby Symbol descriptor is `sym:<name>`; the port keeps the colon, so the
 *  faithful TS spelling is the string `":<name>"` — `str::<name>` raw — or, in
 *  a data position, `Symbol.for("<name>")`, which is `sym:<name>` raw. The
 *  names have already compared equal. */
function colonKeptSymbolMatches(rubyRaw: string, tsRaw: string, conventions: Conventions): boolean {
  if (tsRaw.startsWith("sym:")) return true;
  const name = unescapeDescriptorText(rubyRaw.slice("sym:".length));
  if (!tsRaw.startsWith("str:")) return false;
  const text = unescapeDescriptorText(tsRaw.slice("str:".length));
  if (!text.startsWith(":")) return false;
  const bare = text.slice(1);
  return bare === name || bare === snakeToCamel(name, conventions);
}

/** Whether no JS symbol of the port stands where Ruby passes a String. */
function jsSymbolsAreSymbols(rubyRaw: string[], tsRaw: string[]): boolean {
  return tsRaw.every((tsArg, i) => {
    const rubyArg = rubyRaw[i] ?? "";
    if (tsArg.startsWith("sym:")) return !/^r?str:/.test(rubyArg);
    if (!tsArg.startsWith("kwargs{") || !rubyArg.startsWith("kwargs{")) return true;
    return splitPairs(rubyArg.slice("kwargs{".length, -1)).every((pair) => {
      const eq = pair.indexOf("=");
      return (
        eq === -1 ||
        !/^r?str:/.test(pair.slice(eq + 1)) ||
        !kwargValue(tsArg, pair.slice(0, eq))?.startsWith("sym:")
      );
    });
  });
}

/**
 * Whether every Symbol argument at a Symbol-discriminated position of the
 * callee kept its leading colon. Returns true when nothing is discriminated,
 * which is the overwhelming majority of sites.
 */
function symbolSpellingsHold(
  rubyRaw: string[],
  tsRaw: string[],
  calleeRubyParams: ParamInfo[] | undefined,
  conventions: Conventions,
): boolean {
  if (calleeRubyParams === undefined) return true;
  let positional = 0;
  for (let i = 0; i < rubyRaw.length; i++) {
    const rubyArg = rubyRaw[i];
    const tsArg = tsRaw[i];
    if (tsArg === undefined) continue;
    if (rubyArg.startsWith("kwargs{")) {
      for (const pair of splitPairs(rubyArg.slice("kwargs{".length, -1))) {
        const eq = pair.indexOf("=");
        if (eq === -1) continue;
        const key = pair.slice(0, eq);
        const value = pair.slice(eq + 1);
        if (!value.startsWith("sym:")) continue;
        if (!symbolDiscriminatedKwarg(calleeRubyParams, key)) continue;
        const tsValue = kwargValue(tsArg, key);
        if (tsValue === undefined || !colonKeptSymbolMatches(value, tsValue, conventions))
          return false;
      }
      continue;
    }
    const index = positional++;
    if (!rubyArg.startsWith("sym:")) continue;
    if (!symbolDiscriminatedAt(calleeRubyParams, index)) continue;
    if (!colonKeptSymbolMatches(rubyArg, tsArg, conventions)) return false;
  }
  return true;
}

/** The raw value the TS `kwargs{…}` descriptor carries for `key`, camelized the
 *  same way {@link normalizeKwargs} camelizes the Ruby side. */
function kwargValue(tsArg: string, rubyKey: string): string | undefined {
  if (!tsArg.startsWith("kwargs{")) return undefined;
  const want = normalizeRubyKey(rubyKey);
  for (const pair of splitPairs(tsArg.slice("kwargs{".length, -1))) {
    const eq = pair.indexOf("=");
    if (eq === -1) continue;
    if (normalizeRubyKey(pair.slice(0, eq)) === want) return pair.slice(eq + 1);
  }
  return undefined;
}

/** The TS signatures of a called method: the calling package's own
 *  declarations, else the ones a dependency package declares under that name.
 *  `ActiveSupport::Notifications.instrument` is declared in activesupport and
 *  called from actiondispatch, and without the fallback its skipped `payload`
 *  positional reads as a value (redirection.rb:22).
 *
 *  `ownerSigs` is what the call site says about the receiver's class. For a
 *  receiver-less (`this`) call it is the enclosing class's own declarations
 *  of the name, which win when present. Empty means the callee is not proven
 *  to be in this package: an ancestor's method on a self-call, or any method
 *  on a receiver of unknown class (`this.logger()!.debug`). Then the
 *  dependency signatures are considered beside the same-package ones, so a
 *  homonym on an unrelated class does not stand in for the callee alone.
 *  Omitted, the old in-package-first rule applies. `LogSubscriber#renderPartial`'s `debug do … end`
 *  (`actionview/lib/action_view/log_subscriber.rb`) reaches
 *  `ActiveSupport::LogSubscriber#debug(progname = nil, &block)`, not
 *  actionview's `DebugHelper#debug(object)`. */
export function resolveCalleeSigs(
  inPkg: ParamInfo[][],
  inDeps: ParamInfo[][] | undefined,
  ownerSigs?: ParamInfo[][],
): ParamInfo[][] {
  if (ownerSigs !== undefined && ownerSigs.length > 0) return ownerSigs;
  if (inPkg.length === 0) return inDeps ?? [];
  return ownerSigs === undefined ? inPkg : [...inPkg, ...(inDeps ?? [])];
}

export function compareCallArgs(
  ruby: CallSite,
  ts: CallSite,
  enclosingRubyName?: string,
  calleeSigs?: ParamInfo[][],
  calleeRubyParams?: ParamInfo[],
  conventions: Conventions = TRAILS_CONVENTIONS,
): CallArgResult {
  const result = compareKindedCallArgs(
    ruby,
    ts,
    enclosingRubyName,
    calleeSigs,
    calleeRubyParams,
    conventions,
  );
  const rubyArgs = result.rubyArgs.map((arg, i) =>
    withoutReceiverKind(arg, result.tsArgs[i], conventions),
  );
  return {
    ...result,
    rubyArgs,
    tsArgs: result.tsArgs.map((arg, i) =>
      rubyArgs[i]?.includes("~") ? arg : arg.replace(/~other(?=[,}]|$)/g, ""),
    ),
  };
}

/** A Ruby argument without its `~kind` (extract-ruby-api.rb#describe_arg),
 *  positionally and per `kwargs{…}` value, except on a native spelling the kind
 *  refuses: that pair keeps it, so naming-taxonomy.ts#classifyPair reads it as
 *  convergeable and no `@missingRailsName` receipt credits it. */
function withoutReceiverKind(
  rubyArg: string,
  tsArg: string | undefined,
  conventions: Conventions,
): string {
  if (!rubyArg.startsWith("kwargs{")) return withoutRefKind(rubyArg, tsArg, conventions);
  const ts = tsArg?.startsWith("kwargs{") ? kwargPairs(tsArg) : new Map<string, string>();
  const pairs = splitPairs(rubyArg.slice("kwargs{".length, -1)).map((pair) => {
    const eq = pair.indexOf("=");
    if (eq === -1) return pair;
    const key = pair.slice(0, eq);
    return `${key}=${withoutReceiverKind(pair.slice(eq + 1), ts.get(key), conventions)}`;
  });
  return `kwargs{${pairs.join(",")}}`;
}

function withoutRefKind(
  rubyArg: string,
  tsArg: string | undefined,
  conventions: Conventions,
): string {
  const tilde = rubyArg.indexOf("~");
  if (!rubyArg.startsWith("ref:") || tilde === -1) return rubyArg;
  const name = rubyArg.slice("ref:".length, tilde);
  const kind = rubyArg.slice(tilde + 1);
  const restricted = Object.entries(NATIVE_RECEIVER_KINDS).find(
    ([rubyName]) => rubyName === name || snakeToCamel(rubyName, conventions) === name,
  );
  const tsRef = tsArg?.startsWith("ref:") ? tsArg.slice("ref:".length) : undefined;
  const tsName = tsRef?.split("~")[0];
  const refused =
    restricted !== undefined &&
    tsName !== undefined &&
    NO_JS_EQUIVALENT[restricted[0]].includes(tsName) &&
    (restricted[1].has(kind) || tsRef !== tsName);
  return refused ? rubyArg : rubyArg.slice(0, tilde);
}

function compareKindedCallArgs(
  ruby: CallSite,
  ts: CallSite,
  enclosingRubyName: string | undefined,
  calleeSigs: ParamInfo[][] | undefined,
  calleeRubyParams: ParamInfo[] | undefined,
  conventions: Conventions,
): CallArgResult {
  const skipped = (reason: CallArgSkipReason): CallArgResult => ({
    verdict: "skip",
    reason,
    rubyArgs: [],
    tsArgs: [],
  });
  if (ts.name.startsWith(NATIVE_FORM_PREFIX)) {
    if (hasUncomparableFlag(ruby)) return skipped("uncomparableFlag");
    const keys = hashFormKeys(ruby, ts);
    if (!Array.isArray(keys)) return skipped(keys);
    const [rubyKey, tsKey] = keys;
    return rubyKey === tsKey
      ? { verdict: "match", rubyArgs: [rubyKey], tsArgs: [tsKey] }
      : { verdict: "mismatch", class: "shape", rubyArgs: [rubyKey], tsArgs: [tsKey] };
  }
  ruby = withoutVisibilityFlag(ruby, ts);
  if (isSkippedCallName(ruby.name)) return skipped("excludedCallName");
  if (hasUncomparableFlag(ruby) || hasUncomparableFlag(ts)) return skipped("uncomparableFlag");

  const quantity = NATIVE_FORM_ANALOGUES.get(ruby.name)?.argument;
  if (quantity !== undefined) {
    const rubyQuantity = quantityOf(ruby, quantity.rubyIndex, conventions);
    if (rubyQuantity === undefined) return skipped("opaqueRubyArg");
    const tsQuantity = quantityOf(ts, quantity.tsIndex, conventions);
    if (tsQuantity === undefined) return skipped("opaqueTsArg");
    const rubyArgs = [
      quantityKey(rubyQuantity, quantity.factor),
      ...ruby.args.slice(quantity.rubyIndex + 1),
    ];
    const tsArgs = [quantityKey(tsQuantity, 1), ...ts.args.slice(quantity.tsIndex + 1)];
    return quantitiesEqual(rubyQuantity, quantity.factor, tsQuantity, conventions) &&
      rubyArgs.slice(1).join() === tsArgs.slice(1).join()
      ? { verdict: "match", rubyArgs, tsArgs }
      : { verdict: "mismatch", class: "shape", rubyArgs, tsArgs };
  }

  const aligned = alignReceiverArgs(ruby, ts, ts.args, calleeSigs, conventions);
  const rubyArgs = normalizeArgsOrFailure(aligned.rubyArgs, conventions);
  if (!Array.isArray(rubyArgs)) {
    return skipped(rubyArgs.failure === "opaque" ? "opaqueRubyArg" : "unparseableLiteral");
  }
  const normalizedTs = normalizeArgsOrFailure(
    kebabSpellings(ruby.name, aligned.rubyArgs, aligned.tsArgs),
    conventions,
  );
  if (!Array.isArray(normalizedTs)) {
    return skipped(normalizedTs.failure === "opaque" ? "opaqueTsArg" : "unparseableLiteral");
  }
  const tsArgs = stripForwardedLiteralBlock(
    ruby,
    ts,
    rubyArgs,
    stripBlockTailPadding(
      ruby,
      ts,
      rubyArgs,
      stripKwargsLeadPadding(rubyArgs, normalizedTs, calleeSigs),
      calleeSigs,
    ),
    calleeSigs,
  );

  const compared = withRegexpFlagKeys(ruby, resolveCalleeRefs(rubyArgs, enclosingRubyName));
  const comparedTs = withRegexpFlagKeys(ruby, tsArgs);
  if (argsEqual(compared, comparedTs, conventions)) {
    const alignedRuby = aligned.rubyArgs === ruby.args ? aligned.rubyArgs : undefined;
    if (
      alignedRuby === undefined ||
      (jsSymbolsAreSymbols(alignedRuby, aligned.tsArgs) &&
        symbolSpellingsHold(alignedRuby, aligned.tsArgs, calleeRubyParams, conventions))
    ) {
      return { verdict: "match", rubyArgs, tsArgs };
    }
    return { verdict: "mismatch", class: "shape", rubyArgs, tsArgs };
  }
  return {
    verdict: "mismatch",
    class: classify(compared, comparedTs, conventions),
    rubyArgs,
    tsArgs,
  };
}
