// Arity comparison for parity:api (advisory — never changes the parity %).
//
// The matcher (compare.ts) pairs Ruby↔TS methods by *name* only, so a port can
// have the right name but the wrong signature. These helpers compare the
// *positional* arg ranges: a match means the ranges OVERLAP (not exact). Two
// conventions get one extra slot of Ruby-max tolerance since the port spells
// them out positionally — kwargs → options object, `&block` → callback.
//
// To absorb the port's mixin convention (docs/porting/modules.md), the TS side is also tried
// with a leading receiver and/or a trailing ported `&block` stripped:
//   - leading receiver: `this:`-typed, a host type (`record: Base`, any `*Host`),
//     a `*Class` receiver (`modelClass`), an `_`-prefixed placeholder, or a
//     conventional receiver name (see RECEIVER_PARAM_NAMES);
//   - trailing callback: a `&block` ported as an explicit `fn`/`callback` param
//     that the Ruby extractor didn't record (bare `yield`).
// On the Ruby side, a method with ≥2 *required* keywords is also tried with the
// whole kwarg group collapsed into one slot, since the port bundles them into a
// single options object.
// Every such strip is tried only as an *additional* candidate form alongside the
// as-declared signature, and a match needs only ONE form to overlap — so a strip
// can only ever gain a match, never manufacture a mismatch.
//
// Two classes of pair are dropped from the check entirely — and, so the summary
// stays honest, from the `compared` denominator too: both-sides-zero-arg pairs
// (shouldSkipArity) and Ruby entries whose recorded arity is a forwarding-macro
// placeholder (isForwardingRubyEntry).

import type { MethodInfo, ParamInfo } from "@blazetrails/parity/types";

/** TS host/receiver types — a leading param of one of these is the explicit host
 *  instance and is stripped. Leaf match also covers `Base<T>` / `ns.Relation`.
 *  Any leaf ending in `Host` is also treated as a mixin-host interface (the repo
 *  convention names them `AttributeMethodHost`, `QueryMethodsHost`, …). */
const HOST_PARAM_TYPES = new Set([
  "Base",
  "Model",
  "Relation",
  "CollectionProxy",
  "CollectionAssociation",
  "Association",
  "ThroughAssociation",
  "HasManyAssociation",
  "HasOneAssociation",
  "HasManyThroughAssociation",
  "HasOneThroughAssociation",
  "BelongsToAssociation",
  "SingularAssociation",
  "AbstractAdapter",
  "Reflection",
  "AbstractReflection",
  "MacroReflection",
  "ThroughReflection",
  "RuntimeReflection",
  "JoinDependency",
  "Batch",
  "Result",
  "ActiveRecordError",
  "Pool",
  "ConnectionPool",
  // Core-extension receivers — Ruby core_ext methods on these classes are ported
  // as free functions that take the receiver explicitly, e.g. Ruby
  // `Date#on_weekday?` → TS `onWeekday(date: Date)`. The leading param IS the
  // `self` the Ruby method runs against.
  "Date",
  "Time",
  "DateTime",
  "DateOrTime",
  // The alias `core_ext/time` ports declare for the date gem's `Time`
  // (`import { Time as RubyTime }`) — the same receiver under the spelling the
  // importing file gives it.
  "RubyTime",
  "Numeric",
  "Duration",
  "PlainDate",
  "PlainTime",
  "PlainDateTime",
  "ZonedDateTime",
  "Instant",
]);

/** Leading-param NAMES that conventionally denote the host receiver (often typed
 *  `any` or a host interface). In this port the `this`-mixin convention spells the
 *  receiver positionally (see CLAUDE.md), so a Ruby instance/class method becomes a
 *  free function whose first arg is the instance/class it was invoked on. Since
 *  stripping only ever *gains* a match (we accept the as-declared form too), an
 *  over-broad entry can at worst hide one off-by-one — never manufacture a mismatch.
 *  Kept off the list: genuine value first-args like `name`, `key`, `value`, `type`. */
const RECEIVER_PARAM_NAMES = new Set([
  "record",
  "klass",
  "rel",
  "relation",
  "assoc",
  "_assoc",
  "owner",
  "proxy",
  "builder",
  "scope",
  "conn",
  "connection",
  "pool",
  "batch",
  "reflection",
  // Explicit-receiver spellings observed across the port (each backed by ≥1
  // real mismatch the strip resolves), plus `self` (the definitional receiver).
  "self",
  "host",
  "model",
  "modelClass",
  "recordOrClass",
  "target",
  "adapter",
  "node",
  "entry",
  "branch",
  "association",
  "date",
  "input",
  "connections",
  "targets",
  "tags",
  "controller",
  "collection",
  // `core_ext/string/*.rb` methods are String instance methods, so the port's
  // leading argument is the receiving string (`Inflector.humanize`'s
  // `lower_case_and_underscored_word`, `Inflector.pluralize`'s `word`).
  "word",
  "lowerCaseAndUnderscoredWord",
  // A `*Validator` instance passed positionally: in Rails these methods are
  // instance methods ON the validator, so the leading param IS the receiver.
  "validator",
]);

/** Trailing-param NAMES that conventionally denote a ported Ruby block (`&block`).
 *  The Ruby extractor only records a block param when it's declared in the
 *  signature — methods that bare-`yield` show zero block params, so the TS port's
 *  explicit trailing callback has nothing to match against. Dropping it only ever
 *  *gains* a match (same guarantee as receiver stripping). Genuine trailing value
 *  args (`options`, `value`) are intentionally absent. */
const TRAILING_CALLBACK_NAMES = new Set(["fn", "cb", "callback", "block", "blk", "compute"]);

function leafTypeName(type: string | undefined): string | null {
  if (!type) return null;
  // Strip generics/arrays, take the leaf of any qualifier: `ns.Base<T>[]` → `Base`.
  const base = type.replace(/<[^>]*>/g, "").replace(/\[\]/g, "");
  return base.split(/::|\./).pop()?.trim() || null;
}

/** Drop a leading `this:`-typed mixin receiver param (literally named `this`). */
export function stripThis(params: ParamInfo[]): ParamInfo[] {
  return params.length > 0 && params[0].name === "this" ? params.slice(1) : params;
}

/** Does this signature thread Ruby's `super` as a leading `super_` parameter —
 *  the object-literal `prepend()` shape? Ruby's `super` is a keyword, so the
 *  parameter is one Rails never declares and no candidate form may strip it. */
export function threadsSuper(params: ParamInfo[]): boolean {
  return stripThis(params)[0]?.name === "super_";
}

/**
 * The signatures the arity check compares a pair against: the matched file's
 * own, whenever one of them declares a positional parameter. The package-wide
 * `pool` is the fallback only where the file holds nothing but a 0-argument
 * re-export binding (`_writeAttribute: ReadonlyAttributes._write…`) or no
 * declaration, so an unrelated same-named method elsewhere cannot credit a
 * wrong port (`Errors#initializeDup(other)` crediting
 * `Dirty#initializeDup(super_, other)`, trails#8408). It holds no dependency's
 * signature but those the file inherits: a reader ported as a property
 * (`ConnectionPool#size`) is not compared through ruby-compat's `size(value)`.
 */
export function arityCandidates(
  fileSigs: readonly ParamInfo[][],
  pool: readonly ParamInfo[][],
  receiverFirst = false,
): ParamInfo[][] {
  const threaded = fileSigs.filter(threadsSuper);
  if (threaded.length > 0) return threaded;
  const positional = fileSigs.some((sig) => stripThis(sig).some(isPositional));
  const chosen = positional ? fileSigs : pool;
  return receiverFirst ? chosen.flatMap((sig) => [sig, withoutReceiver(sig)]) : [...chosen];
}

function isPositional(p: ParamInfo): boolean {
  return p.kind === "required" || p.kind === "optional" || p.kind === "rest";
}

/**
 * A `core_ext/` method (`Hash#stringify_keys`, `Integer#months`) is a free
 * function taking its receiver first (CLAUDE.md, "Array, String and Enumerable
 * calls on a native value"): `stringifyKeys(hash)`, `months(n)`. Its first
 * positional is Ruby's `self`, not an argument.
 */
function withoutReceiver(sig: ParamInfo[]): ParamInfo[] {
  const params = stripThis(sig);
  return params[0] !== undefined && isPositional(params[0]) ? params.slice(1) : params;
}

/** Is this leading param an explicit receiver — a known/`*Host` type, a `*Class`
 *  receiver, or a conventional receiver name? */
export function isReceiverParam(first: ParamInfo): boolean {
  const leaf = leafTypeName(first.type);
  if (leaf && (HOST_PARAM_TYPES.has(leaf) || leaf.endsWith("Host"))) return true;
  if (RECEIVER_PARAM_NAMES.has(first.name)) return true;
  // `*Class` receivers (`modelClass`, `recordClass`) — the explicit `typeof Base`.
  if (/Class$/.test(first.name)) return true;
  // `_`-prefixed placeholder — the TS "intentionally unused" convention, used for
  // a receiver/state the body ignores (e.g. `present?(_value)`, `(_l, _t)`).
  if (first.name.startsWith("_")) return true;
  return false;
}

/** Drop a leading explicit-receiver param — known host type or conventional name. */
function stripHostParam(params: ParamInfo[]): ParamInfo[] {
  if (params.length === 0) return params;
  const isReceiver = isReceiverParam(params[0]);
  return isReceiver ? params.slice(1) : params;
}

/** Drop a trailing callback param — a ported Ruby `&block` the Ruby extractor
 *  didn't record (bare `yield`). Only ever invoked as an extra candidate form. */
function stripTrailingCallback(params: ParamInfo[]): ParamInfo[] {
  if (params.length === 0) return params;
  const last = params[params.length - 1];
  return TRAILING_CALLBACK_NAMES.has(last.name) ? params.slice(0, -1) : params;
}

export interface Arity {
  min: number;
  max: number; // Infinity when a rest/splat param is present
  /** True when optional kwargs (`key: default`) or `**opts` are present — adds 1 max-slot slack. */
  hasKeywords: boolean;
  hasBlock: boolean;
}

export interface ArityRange {
  min: number;
  max: number;
}

export interface ArityMatch {
  ok: boolean;
  rubyRange: ArityRange;
  tsRange: ArityRange;
}

/** Accepted positional-arg range (TS side drops a leading `this:`).
 *
 * Required keywords (`key:`) count toward min — Ruby arity treats them as
 * required arguments and the TS port supplies them via a required options
 * object. Optional keywords (`key: default`) and `**opts` only set
 * `hasKeywords`, which adds one max-slot of slack so a trailing TS options
 * object counts. Block params are excluded from the count but set `hasBlock`
 * for the same slack treatment. */
export function positionalArity(params: ParamInfo[], side: "ruby" | "ts"): Arity {
  const list = side === "ts" ? stripThis(params) : params;

  let required = 0;
  let optional = 0;
  let hasRest = false;
  let hasKeywords = false;
  let hasBlock = false;
  for (const p of list) {
    switch (p.kind) {
      case "required":
        required++;
        break;
      case "optional":
        optional++;
        break;
      case "rest":
        hasRest = true;
        break;
      case "keyword":
        // Required keyword (`key:`, no default) counts as a real required arg.
        // Optional keyword (`key: default`) only adds slack via hasKeywords.
        if (p.default === undefined) {
          required++;
        } else {
          hasKeywords = true;
        }
        break;
      case "keyword_rest":
        hasKeywords = true;
        break;
      case "block":
        hasBlock = true;
        break;
    }
  }

  return {
    min: required,
    max: hasRest ? Infinity : required + optional,
    hasKeywords,
    hasBlock,
  };
}

function isRequiredKeyword(p: ParamInfo): boolean {
  return p.kind === "keyword" && p.default === undefined;
}

function isKeywordParam(p: ParamInfo): boolean {
  return p.kind === "keyword" || p.kind === "keyword_rest";
}

/** Collapse a Ruby method's whole keyword group into ONE required slot — the
 *  port's convention bundles every kwarg into a single trailing options object,
 *  so `(sql, prepare:, notification_payload:, batch:)` ports as
 *  `(sql, options)`. Optional kwargs / `**opts` ride in that same object, so
 *  they collapse into the slot too rather than also claiming the `hasKeywords`
 *  max-slack (which would over-count the options object as two slots).
 *
 *  Only applied with ≥2 required kwargs: with 0 the existing `hasKeywords`
 *  slack already covers the convention, and with 1 the kwarg already maps 1:1
 *  onto the options slot — so the list is returned unchanged. Used solely as an
 *  extra Ruby-side candidate form, so it can only ever *gain* a match. */
function collapseKeywordsIntoOptionsObject(params: ParamInfo[]): ParamInfo[] | null {
  if (params.filter(isRequiredKeyword).length < 2) return null;
  const positional = params.filter((p) => !isKeywordParam(p));
  return [...positional, { name: "options", kind: "required" }];
}

/** Do the ranges overlap, granting Ruby one extra max slot per optional-kwargs/block convention? */
function rangesOverlap(r: Arity, t: Arity): boolean {
  const slack = (r.hasKeywords ? 1 : 0) + (r.hasBlock ? 1 : 0);
  const rubyMax = r.max === Infinity ? Infinity : r.max + slack;
  return t.min <= rubyMax && r.min <= t.max;
}

/** Ruby entries the extractor synthesized from a forwarding macro, whose recorded
 *  arity is a placeholder rather than a real signature.
 *
 *  `delegate :a, to: :b` generates `def a(...) = b.a(...)`: the true arity is the
 *  TARGET's, which the static walker can't see, so `process_delegate` records
 *  `params: []`. An `alias`/`alias_method` is the same shape until
 *  `resolve_aliases!` copies the target's params — which it can only do for a
 *  target inside the package. Comparing that placeholder `[0-0]` against a
 *  faithfully-spelled TS signature is pure noise, so these pairs are dropped from
 *  the check AND from the `compared` denominator (see compare.ts `checkArity`).
 *
 *  `define_method(:x, Kernel.instance_method(:y))` has no block to read a
 *  signature off, so it is the same placeholder (`signatureUnknown`).
 *
 *  A RESOLVED alias is checked normally, and resolution is read from the
 *  `aliasResolved` flag rather than from a non-empty param list: an alias to a
 *  genuinely zero-arg method resolves to `params: []`, which is shape-identical
 *  to a target that was never found. Keying on emptiness would drop that real,
 *  checkable pair and mask a TS side that later grew a spurious extra parameter. */
export function isForwardingRubyEntry(
  ruby: Pick<MethodInfo, "notes" | "aliasResolved" | "signatureUnknown">,
): boolean {
  if (ruby.notes === "delegate" || ruby.signatureUnknown === true) return true;
  return ruby.notes === "alias" && !ruby.aliasResolved;
}

/** The signature a TS member contributes to the arity pool. A class-level
 *  `alias_method` is ported as `static declare x: typeof Klass.y`, a property
 *  the extractor records with `params: []` and the target's signature under
 *  `aliasParams`. Once the Ruby side resolves the alias, that placeholder `[]`
 *  reads as a real zero-arg signature, so the target's is compared instead. */
export function arityParams(ts: Pick<MethodInfo, "params" | "aliasParams">): ParamInfo[] {
  return ts.params.length === 0 && ts.aliasParams ? ts.aliasParams : ts.params;
}

/** Nothing to compare: both sides take zero positional args (reader/predicate ↔ getter). */
export function shouldSkipArity(ruby: ParamInfo[], ts: ParamInfo[]): boolean {
  const r = positionalArity(ruby, "ruby");
  const t = positionalArity(ts, "ts");
  return r.min === 0 && r.max === 0 && t.min === 0 && t.max === 0;
}

/** Matches when the ranges overlap under ANY combination of TS-side strips: a
 *  leading receiver (`this:`/host/`*Class`) and/or a trailing ported `&block`
 *  callback. Each strip only ever *gains* a match, so trying every combination
 *  never manufactures a mismatch. `tsRange` is reported as-declared (minus
 *  `this:`) so a flagged mismatch still shows the real TS signature. */
export function arityMatches(ruby: ParamInfo[], ts: ParamInfo[]): ArityMatch {
  const r = positionalArity(ruby, "ruby");
  const tAsDeclared = positionalArity(ts, "ts");

  const collapsed = collapseKeywordsIntoOptionsObject(ruby);
  const rubyForms = collapsed ? [r, positionalArity(collapsed, "ruby")] : [r];
  const base = stripThis(ts);
  const forms = [
    base,
    stripHostParam(base),
    stripTrailingCallback(base),
    stripTrailingCallback(stripHostParam(base)),
  ];
  const ok =
    !threadsSuper(ts) &&
    forms.some((f) => {
      const t = positionalArity(f, "ts");
      return rubyForms.some((rf) => rangesOverlap(rf, t));
    });

  return {
    ok,
    rubyRange: { min: r.min, max: r.max },
    tsRange: { min: tAsDeclared.min, max: tAsDeclared.max },
  };
}

export type ArityVerdict =
  | { matched: true }
  | { matched: false; tsParams: ParamInfo[]; rubyRange: ArityRange; tsRange: ArityRange };

/**
 * Verdict for a Ruby method against EVERY TS signature recorded for its name
 * (see compare.ts `tsParamsByName`). Matches if ANY candidate overlaps — that's
 * what lets the real implementation win over a 0-arg re-export binding exposed
 * under the same name; otherwise reports the CLOSEST candidate — the one whose
 * range sits nearest Ruby's, tie-broken by the longest parameter list — so a
 * flagged mismatch shows the real signature rather than a 0-arg alias binding
 * that happened to be recorded first.
 */
export function matchArityAgainst(ruby: ParamInfo[], candidates: ParamInfo[][]): ArityVerdict {
  let best: { m: ArityMatch; params: ParamInfo[]; distance: number } | null = null;
  for (const c of candidates) {
    const m = arityMatches(ruby, c);
    if (m.ok) return { matched: true };
    const distance = rangeDistance(m.rubyRange, m.tsRange);
    if (
      best === null ||
      distance < best.distance ||
      // Tie-break on POSITIONAL length: `distance` already comes from a
      // `this`-stripped range, so comparing raw lengths would let a candidate
      // win a tie on the strength of a receiver param nobody counts.
      (distance === best.distance && stripThis(c).length > stripThis(best.params).length)
    ) {
      best = { m, params: c, distance };
    }
  }
  if (!best) return { matched: true }; // no candidates — nothing to flag
  return {
    matched: false,
    tsParams: best.params,
    rubyRange: best.m.rubyRange,
    tsRange: best.m.tsRange,
  };
}

/** Gap between two non-overlapping arity ranges (0 when they touch/overlap). */
function rangeDistance(r: ArityRange, t: ArityRange): number {
  if (t.min > r.max) return t.min - r.max;
  if (r.min > t.max) return r.min - t.max;
  return 0;
}

/** Render a parameter list as a readable signature, e.g. `(a, b = …, *rest, **opts)`. */
export function renderSig(params: ParamInfo[], side: "ruby" | "ts"): string {
  const list = side === "ts" ? stripThis(params) : params;
  const parts = list.map((p) => {
    switch (p.kind) {
      case "optional":
        return `${p.name} = …`;
      case "rest":
        return `*${p.name}`;
      case "keyword":
        return p.default !== undefined ? `${p.name}: …` : `${p.name}:`;
      case "keyword_rest":
        return `**${p.name}`;
      case "block":
        return `&${p.name}`;
      default:
        return p.name;
    }
  });
  return `(${parts.join(", ")})`;
}
