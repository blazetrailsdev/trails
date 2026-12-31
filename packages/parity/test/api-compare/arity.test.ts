import { describe, it, expect } from "vitest";
import {
  arityCandidates,
  positionalArity,
  arityMatches,
  matchArityAgainst,
  shouldSkipArity,
  arityParams,
  isForwardingRubyEntry,
  renderSig,
  threadsSuper,
} from "../../lib/api-compare/arity.js";
import type { MethodInfo, ParamInfo } from "@blazetrails/parity/types";

const req = (name: string, type?: string): ParamInfo => ({ name, kind: "required", type });
const opt = (name: string): ParamInfo => ({ name, kind: "optional", default: "…" });
const rest = (name: string): ParamInfo => ({ name, kind: "rest" });
const kw = (name: string): ParamInfo => ({ name, kind: "keyword" }); // required keyword (no default)
const kwopt = (name: string): ParamInfo => ({ name, kind: "keyword", default: "…" }); // optional keyword
const kwrest = (name: string): ParamInfo => ({ name, kind: "keyword_rest" });
const blk = (name: string): ParamInfo => ({ name, kind: "block" });

describe("positionalArity", () => {
  it("counts required as a fixed range", () => {
    expect(positionalArity([req("a"), req("b")], "ruby")).toMatchObject({ min: 2, max: 2 });
  });

  it("widens max for optionals", () => {
    expect(positionalArity([req("a"), opt("b")], "ruby")).toMatchObject({ min: 1, max: 2 });
  });

  it("treats a rest/splat param as unbounded max", () => {
    expect(positionalArity([rest("args")], "ruby")).toMatchObject({ min: 0, max: Infinity });
  });

  it("counts a required param after a splat — def m(*args, value)", () => {
    expect(positionalArity([rest("args"), req("value")], "ruby")).toMatchObject({
      min: 1,
      max: Infinity,
    });
  });

  it("counts a required keyword (`key:`) toward min", () => {
    // Ruby `def m(a, key:)` has arity 2; the TS port must supply an options object.
    expect(positionalArity([req("a"), kw("key")], "ruby")).toMatchObject({ min: 2, max: 2 });
  });

  it("treats optional kwargs and keyword_rest as slack only (hasKeywords)", () => {
    // def m(a, opt: default, **o)  → min: 1, max: 1, hasKeywords: true
    expect(positionalArity([req("a"), kwopt("b"), kwrest("o")], "ruby")).toMatchObject({
      min: 1,
      max: 1,
      hasKeywords: true,
    });
  });

  it("reports a block without counting it positionally", () => {
    expect(positionalArity([req("a"), blk("b")], "ruby")).toMatchObject({
      min: 1,
      max: 1,
      hasBlock: true,
    });
  });

  it("strips a leading `this` on the TS side but not the Ruby side", () => {
    expect(positionalArity([req("this"), req("a")], "ts").min).toBe(1);
    expect(positionalArity([req("this"), req("a")], "ruby").min).toBe(2);
  });
});

describe("arityMatches", () => {
  it("matches equal arity", () => {
    expect(arityMatches([req("a"), req("b")], [req("a"), req("b")]).ok).toBe(true);
  });

  it("matches when TS defaults widen the optional range", () => {
    // ruby foo(a, b) ; ts foo(a, b = …) → ranges [2,2] vs [1,2] overlap
    expect(arityMatches([req("a"), req("b")], [req("a"), opt("b")]).ok).toBe(true);
  });

  it("matches a rest param against a fixed count", () => {
    expect(arityMatches([rest("args")], [req("a")]).ok).toBe(true);
  });

  it("treats ruby kwargs as satisfied by a trailing TS options object", () => {
    // def foo(a, **o)  ≈  foo(a, o = {})  → ruby [1,1]+slack=[1,2] vs ts [1,2]
    expect(arityMatches([req("a"), kwrest("o")], [req("a"), opt("o")]).ok).toBe(true);
  });

  it("flags a required keyword against a TS zero-arg port — regression", () => {
    // def m(key:)  — Ruby arity 1; a TS zero-arg port is NOT a match.
    // Previously collapsed into hasKeywords and added max-slack only, letting
    // ruby [0,0+1]=[0,1] overlap with ts [0,0]. Now ruby min is 1 so [1,1]
    // does not overlap with [0,0].
    const m = arityMatches([kw("key")], []);
    expect(m.ok).toBe(false);
    expect(m.rubyRange).toEqual({ min: 1, max: 1 });
    expect(m.tsRange).toEqual({ min: 0, max: 0 });
  });

  it("matches a required keyword against a TS options-object port", () => {
    // def m(key:)  ≈  m(options: { key: string })  → ruby [1,1] vs ts [1,1]
    expect(arityMatches([kw("key")], [req("opts")]).ok).toBe(true);
    // mixed: def m(a, req_key:, opt_key: default)  → ruby min:2 max:2+slack=3
    // TS: m(a, opts)  → [2,2] — overlaps
    expect(arityMatches([req("a"), kw("rk"), kwopt("ok")], [req("a"), req("opts")]).ok).toBe(true);
  });

  it("collapses multiple required kwargs into one TS options object", () => {
    // ruby perform_query(raw_connection, sql, binds, type_casted_binds, prepare:,
    //   notification_payload:, batch:) → [7,7]; collapsed → [5,5]
    // ts performQuery(rawConnection, sql, binds, typeCastedBinds, options = …) → [4,5]
    const rubyPerformQuery = [
      req("raw_connection"),
      req("sql"),
      req("binds"),
      req("type_casted_binds"),
      kw("prepare"),
      kw("notification_payload"),
      kw("batch"),
    ];
    const tsPerformQuery = [
      req("rawConnection"),
      req("sql"),
      req("binds"),
      req("typeCastedBinds"),
      opt("options"),
    ];
    expect(arityMatches(rubyPerformQuery, tsPerformQuery).ok).toBe(true);
    // all-kwargs signature (batch_on_unloaded_relation) vs a single `opts`
    expect(arityMatches([kw("a"), kw("b"), kw("c"), kw("d")], [req("opts")]).ok).toBe(true);
  });

  it("counts the collapsed kwarg group as ONE slot, not one plus max-slack", () => {
    // def m(k1:, k2:, k3:, opt: default) — the optional kwarg rides in the SAME
    // options object, so the collapsed form is [1,1] with no extra slack: a
    // two-positional TS port is still a mismatch.
    const ruby = [kw("k1"), kw("k2"), kw("k3"), kwopt("opt")];
    expect(arityMatches(ruby, [req("opts")]).ok).toBe(true);
    expect(arityMatches(ruby, [req("a"), req("b")]).ok).toBe(false);
  });

  it("matches one required kwarg plus **opts without collapsing", () => {
    // def m(a, k:, **o) — below the ≥2 collapse threshold, but the required
    // kwarg already maps 1:1 onto the options slot and `**o` rides along via
    // the existing hasKeywords slack: ruby [2,2+1] vs ts [2,2] overlaps.
    expect(arityMatches([req("a"), kw("k"), kwrest("o")], [req("a"), req("opts")]).ok).toBe(true);
    expect(arityMatches([kw("k"), kwrest("o")], [req("opts")]).ok).toBe(true);
  });

  it("still flags a positional-count mismatch alongside collapsible kwargs", () => {
    // ruby m(a, b, k1:, k2:) collapses to [3,3] — a 1-arg TS port stays flagged.
    const m = arityMatches([req("a"), req("b"), kw("k1"), kw("k2")], [req("a")]);
    expect(m.ok).toBe(false);
    expect(m.rubyRange).toEqual({ min: 4, max: 4 });
    expect(m.tsRange).toEqual({ min: 1, max: 1 });
  });

  it("flags a genuinely missing positional arg", () => {
    // def foo(a, b)  vs  foo(a)  → ranges [2,2] vs [1,1] do not overlap
    const m = arityMatches([req("a"), req("b")], [req("a")]);
    expect(m.ok).toBe(false);
    expect(m.rubyRange).toEqual({ min: 2, max: 2 });
    expect(m.tsRange).toEqual({ min: 1, max: 1 });
  });

  it("flags an extra required arg on the TS side", () => {
    expect(arityMatches([req("a")], [req("a"), req("b")]).ok).toBe(false);
  });

  it("ignores the TS `this` receiver when comparing", () => {
    expect(arityMatches([req("a")], [req("this"), req("a")]).ok).toBe(true);
  });

  it("strips a leading host-typed receiver param (incl. generics) to gain a match", () => {
    // ruby clear_aggregation_cache()  vs  clearAggregationCache(record: Base)
    expect(arityMatches([], [req("record", "Base")]).ok).toBe(true);
    expect(arityMatches([], [req("x", "ns.Relation<T>")]).ok).toBe(true);
  });

  it("does NOT strip when the leading param is a real shared arg", () => {
    // ruby set_owner_attributes(record)  vs  setOwnerAttributes(record: Base):
    // as-declared already overlaps, so stripping must not break it.
    expect(arityMatches([req("record")], [req("record", "Base")]).ok).toBe(true);
  });

  it("does not strip a leading non-host param", () => {
    expect(arityMatches([], [req("name", "string")]).ok).toBe(false);
    // genuine value first-args stay flagged against a ruby zero-arg method
    expect(arityMatches([], [req("value", "string")]).ok).toBe(false);
  });

  it("strips a leading `*Host` mixin-interface receiver", () => {
    // ruby aliases_by_attribute_name()  vs  (host: AttributeMethodHost)
    expect(arityMatches([], [req("host", "AttributeMethodHost")]).ok).toBe(true);
  });

  it("strips a leading `*Class` receiver (modelClass)", () => {
    // ruby sti_name()  vs  stiName(modelClass: typeof Base)
    expect(arityMatches([], [req("modelClass", "typeof Base")]).ok).toBe(true);
  });

  it("strips a leading core-extension receiver by type (date: Date)", () => {
    // ruby Date#on_weekday?  vs  onWeekday(date: Date)
    expect(arityMatches([], [req("date", "Date")]).ok).toBe(true);
  });

  it("strips a leading core-extension receiver under its import alias (time: RubyTime)", () => {
    // ruby Time#system_local_time?  vs  isSystemLocalTime(time: RubyTime)
    expect(arityMatches([], [req("time", "RubyTime")]).ok).toBe(true);
  });

  it("strips a leading core-extension receiver by type (dateOrTime: DateOrTime)", () => {
    // ruby DateAndTime::Calculations#next_weekday  vs  nextWeekday(dateOrTime: DateOrTime)
    expect(arityMatches([], [req("dateOrTime", "DateOrTime")]).ok).toBe(true);
  });

  it("strips a leading `validator` receiver", () => {
    // ruby UniquenessValidator#covered_by_unique_index?(klass, record, attribute, scope)
    // vs isCoveredByUniqueIndex(validator, klass, record, attribute, scope)
    expect(
      arityMatches(
        [req("klass"), req("record"), req("attribute"), req("scope")],
        [req("validator"), req("klass"), req("record"), req("attribute"), req("scope")],
      ).ok,
    ).toBe(true);
  });

  it("strips a leading `_`-prefixed placeholder receiver", () => {
    // ruby present?()  vs  present(_value)
    expect(arityMatches([], [req("_value")]).ok).toBe(true);
  });

  it("treats a ruby block as satisfied by an explicit TS callback param", () => {
    // def each(&block)  ≈  each(fn)
    expect(arityMatches([blk("block")], [req("fn")]).ok).toBe(true);
  });

  it("strips a trailing ported `&block` the ruby extractor missed (bare yield)", () => {
    // ruby `def no_touching?; yield; end` records zero block params; the port
    // spells the block as a trailing `fn` → strip it to gain the match.
    expect(arityMatches([], [req("fn")]).ok).toBe(true);
    // with a real leading arg: ruby say_with_time(message) vs (message, fn)
    expect(arityMatches([req("message")], [req("message"), req("fn")]).ok).toBe(true);
  });

  it("strips BOTH a leading receiver and a trailing callback together", () => {
    // ruby enable_query_cache()  vs  (pool, fn)
    expect(arityMatches([], [req("pool", "ConnectionPool"), req("fn")]).ok).toBe(true);
  });

  it("does not strip a trailing non-callback param", () => {
    expect(arityMatches([], [req("value")]).ok).toBe(false);
  });
});

describe("threadsSuper", () => {
  const superThis: ParamInfo = req("this");

  it("is true for a leading `super_`, with or without a `this:` receiver", () => {
    expect(threadsSuper([req("super_"), req("other")])).toBe(true);
    expect(threadsSuper([superThis, req("super_")])).toBe(true);
  });

  it("is false for any other leading parameter", () => {
    expect(threadsSuper([])).toBe(false);
    expect(threadsSuper([superThis, req("other")])).toBe(false);
    expect(threadsSuper([req("other"), req("super_")])).toBe(false);
  });

  it("never matches, even where Ruby's optionals would absorb the extra slot", () => {
    expect(arityMatches([opt("options")], [superThis, req("super_"), opt("options")]).ok).toBe(
      false,
    );
    expect(arityMatches([rest("args")], [superThis, req("super_")]).ok).toBe(false);
    expect(arityMatches([req("other")], [req("super_"), req("other")]).ok).toBe(false);
  });
});

describe("matchArityAgainst", () => {
  it("matches when ANY candidate overlaps — real impl wins over a 0-arg binding", () => {
    // base.ts exposes `_writeAttribute: ReadonlyAttributes._writeAttribute` as a
    // 0-arg property; the real 2-arg signature lives in the mixin source.
    const real: ParamInfo[] = [req("name"), req("value")];
    expect(matchArityAgainst(real, [[], real])).toEqual({ matched: true });
    expect(matchArityAgainst([req("a")], [])).toEqual({ matched: true });
  });

  it("reports a mismatch (closest candidate's ranges) when none overlap", () => {
    const v = matchArityAgainst([req("a"), req("b")], [[req("a")]]);
    expect(v).toMatchObject({ matched: false, rubyRange: { min: 2 }, tsRange: { min: 1 } });
  });

  it("reports the closest candidate, not a 0-arg alias binding recorded first", () => {
    // `readonlyAttribute: isReadonlyAttribute` style alias: the empty record
    // comes first, but the 3-arg real signature is what the report must show.
    const real: ParamInfo[] = [req("a"), req("b"), req("c")];
    const v = matchArityAgainst([req("a"), req("b"), req("c"), req("d"), req("e")], [[], real]);
    expect(v).toMatchObject({ matched: false, tsParams: real, tsRange: { min: 3, max: 3 } });
  });

  it("breaks a distance tie on positional length, ignoring a `this:` receiver", () => {
    // Equidistant candidates: the 3-positional one must beat the 2-positional
    // one even though the latter is 3 params long counting `this`.
    const withThis: ParamInfo[] = [req("this"), req("a"), req("b")];
    const positional: ParamInfo[] = [req("a"), req("b"), req("c")];
    const v = matchArityAgainst(
      [req("a"), req("b"), req("c"), req("d"), req("e")],
      [withThis, positional],
    );
    expect(v).toMatchObject({ matched: false, tsParams: positional });
  });

  it("breaks a distance tie toward the longer parameter list", () => {
    // Ruby takes 2; both candidates sit 2 slots away, so length decides.
    const long: ParamInfo[] = [req("a"), req("b"), req("c"), req("d")];
    const v = matchArityAgainst([req("a"), req("b")], [[], long]);
    expect(v).toMatchObject({ matched: false, tsParams: long });
  });
});

describe("shouldSkipArity", () => {
  it("skips when both sides take zero positional args", () => {
    expect(shouldSkipArity([], [])).toBe(true);
    expect(shouldSkipArity([blk("b")], [req("this")])).toBe(true);
  });

  it("does not skip when either side takes args", () => {
    expect(shouldSkipArity([req("a")], [])).toBe(false);
    expect(shouldSkipArity([], [req("a")])).toBe(false);
  });
});

describe("isForwardingRubyEntry", () => {
  it("skips a delegate entry (arity is the unseen target's)", () => {
    expect(isForwardingRubyEntry({ notes: "delegate" })).toBe(true);
  });

  it("skips an alias whose target could not be resolved", () => {
    expect(isForwardingRubyEntry({ notes: "alias" })).toBe(true);
  });

  it("checks an alias whose target params were resolved", () => {
    expect(isForwardingRubyEntry({ notes: "alias", aliasResolved: true })).toBe(false);
  });

  it("checks an alias resolved to a target that takes no arguments", () => {
    // Resolution is read from the flag, not from a non-empty param list: this
    // entry is shape-identical to the unresolved case above, but its arity IS
    // known, so a TS side that grew a spurious param must still be flagged.
    const entry: Pick<MethodInfo, "params" | "notes" | "aliasResolved"> = {
      params: [],
      notes: "alias",
      aliasResolved: true,
    };
    expect(isForwardingRubyEntry(entry)).toBe(false);
  });

  it("skips a define_method whose signature belongs to a method object", () => {
    expect(isForwardingRubyEntry({ notes: "define_method", signatureUnknown: true })).toBe(true);
    expect(isForwardingRubyEntry({ notes: "define_method" })).toBe(false);
  });

  it("checks a plain method and other extractor notes", () => {
    expect(isForwardingRubyEntry({})).toBe(false);
    expect(isForwardingRubyEntry({ notes: "scope" })).toBe(false);
    expect(isForwardingRubyEntry({ notes: "class_attribute" })).toBe(false);
  });
});

describe("renderSig", () => {
  it("renders kinds readably and drops TS `this`", () => {
    expect(renderSig([req("a"), opt("b"), rest("c"), kwrest("o"), blk("blk")], "ruby")).toBe(
      "(a, b = …, *c, **o, &blk)",
    );
    expect(renderSig([req("this"), req("a")], "ts")).toBe("(a)");
  });
});

describe("arityParams", () => {
  const rubyAlias = { notes: "alias", aliasResolved: true, params: [req("name"), opt("options")] };
  const staticDeclare = {
    params: [],
    aliasParams: [req("this", "ThorClass"), req("name"), opt("options")],
  };

  it("reads the target's signature for a static declare alias against a resolved Ruby alias", () => {
    expect(isForwardingRubyEntry(rubyAlias)).toBe(false);
    expect(matchArityAgainst(rubyAlias.params, [staticDeclare.params]).matched).toBe(false);
    expect(matchArityAgainst(rubyAlias.params, [arityParams(staticDeclare)]).matched).toBe(true);
  });

  it("keeps a member's own signature when it has one, or no alias target", () => {
    expect(arityParams({ params: [req("a")], aliasParams: [req("b"), req("c")] })).toEqual([
      req("a"),
    ]);
    expect(arityParams({ params: [] })).toEqual([]);
  });
});

describe("arityCandidates", () => {
  const req = (name: string): ParamInfo => ({ name, kind: "required" });
  const pooled = [[req("super_"), req("other")]];

  it("prefers the matched file's own signature over an unrelated pooled homonym", () => {
    expect(arityCandidates([[req("other")]], pooled)).toEqual([[req("other")]]);
  });

  it("falls back to the pool behind a 0-argument binding or no declaration", () => {
    expect(arityCandidates([[]], pooled)).toEqual(pooled);
    expect(arityCandidates([], pooled)).toEqual(pooled);
  });

  it("tries a core_ext port without its leading receiver", () => {
    expect(arityCandidates([[req("hash")]], [], true)).toEqual([[req("hash")], []]);
  });
});
