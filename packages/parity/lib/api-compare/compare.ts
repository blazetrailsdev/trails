#!/usr/bin/env -S pnpm exec tsx
/**
 * Method-centric API comparison.
 *
 * Compares Ruby Rails API surface with our TypeScript API by matching
 * individual methods, not class/module wrappers. The file IS the module —
 * if Ruby's `Sanitization` module defines `sanitize_sql`, we look for
 * `sanitizeSql` anywhere in the expected TS file, regardless of whether
 * there's a `Sanitization` class/interface wrapping it.
 *
 * This prevents agents from gaming the metric with empty interfaces.
 *
 * Usage:
 *   pnpm exec tsx packages/parity/lib/api-compare/compare.ts \
 *     [--package activerecord] [--missing] [--files] [--incomplete] [--closure] \
 *     [--inheritance] [--arity] [--params] [--public-only | --privates-only] [--calls]
 *
 * `--closure` scopes the per-file detail table to the AR/AM require closure
 * (ar-closure.ts, RFC 0092) and prints its own totals line under the table, so
 * a support-gem burndown sees only the files ActiveRecord/ActiveModel require.
 * Whole-package and Data-layer/AR-closure summaries are unchanged either way.
 *
 * The default reports the full surface (public + private). `--public-only`
 * drops Rails-private/internal methods on both sides for a contract-only
 * view; `--privates-only` is the inverse. The JSON artifact is always
 * written to output/api-comparison*.json regardless of flags.
 *
 * The advisory arity check compares the positional-arg ranges of name-matched
 * methods (it never affects the parity %). A one-line summary always prints and
 * output/arity-mismatches.json is always written; `--arity` adds the
 * per-method breakdown. lint-arity.ts gates it against an only-shrink
 * per-package/per-file mark (arity-mark.json).
 *
 * The advisory parameter-NAME check (RFC 0126, param-names.ts) runs beside it on
 * the same pairs: where arity asks how many args a method takes, this asks what
 * they are CALLED, since CLAUDE.md makes the camelCased Rails identifier the
 * required spelling. A `params N/M` figure prints next to `arity` and
 * output/ambiguous-parents.json carries the inheritance edges the walk followed
 * to NOTHING, per package and omitting packages at zero, so the file IS the
 * remainder lint-ambiguous-parents.ts gates only-shrink (RFC 0126).
 *
 * output/param-name-mismatches.json is always written; `--params` adds the
 * per-position breakdown. lint-param-names.ts gates it against an only-shrink
 * per-package/per-file mark (param-name-mark.json).
 *
 * Three further advisory checks run on the same name-matched pairs, each
 * one-line-summarized and always written to its own artifact, none affecting
 * the parity %: option-keys (output/options-key-mismatches.json), literal
 * defaults/constants (output/literal-mismatches.json), and — under
 * `--calls` (or `API_COMPARE_CALLS=1`) — call-set parity
 * (output/call-mismatches.json). The last is a coarse body-fidelity
 * signal: Ruby body calls absent from the matched TS body's call-set, admitting
 * every ported call name except `super` and the NO_JS_CALL_FORM names
 * (SIGNIFICANT_CALLS). It is ratcheted by lint-call-mismatches.ts
 * against the split call-mismatches-exclude/ baseline directory (one file
 * per source) — see RFC 0047. RFC 0084 folded the narrow RFC 0044 gate (a
 * curated significant-call allowlist over a second artifact) into this one,
 * whose population strictly subsumed it.
 *
 * Source-hash pinning (RFC 0025): every name-matched pair's normalized Rails
 * body digest is written to output/body-hashes.json, and the summary reports
 * pinned/unpinned counts per package (advisory; parity % unchanged). The pin
 * lifecycle is: port → verify → pin → (Rails bump) → drift report → re-verify
 * → re-pin. A committed manifest (packages/<pkg>/parity/body-pins.json) opts specific pairs in;
 * `tsx body-pins.ts --pin <ruby-file>` (or `--pin-all` for the bulk floor)
 * pins/re-pins them at the current digest, and lint-body-pins.ts (CI gate)
 * fails on DRIFT (pinned digest ≠ current vendored digest — upstream Rails
 * changed) and STALE pins (the method was removed/renamed). The digest is
 * body-only and whitespace/comment-insensitive (extract-ruby-api.rb#body_digest),
 * so pure formatting churn doesn't fire. See body-pins.ts for the full flow.
 *
 * Each host class's expected method set is expanded with the instance
 * methods of every module it `include`s (and class methods of modules it
 * `extend`s), recursively. This catches mixin wiring gaps where the
 * mixin's methods live in a sibling TS file but aren't actually reachable
 * on the host — e.g. arel #814: `Predications` methods existed in
 * `predications.ts` but `NodeExpression` didn't mix them in, so
 * `(node).eq(...)` failed at runtime despite a "100%" compare result.
 */

import { packageDir, type ParityPackage } from "../config.js";
import { receiptCounts } from "./invented-arm-tags.js";
import * as fs from "fs";
import * as path from "path";
import { EXTERNAL_DECL_FILE, PKG_DECL_PREFIX } from "@blazetrails/parity/types";
import type {
  ApiManifest,
  CallSite,
  ClassInfo,
  InlinedFrom,
  MethodInfo,
  PackageInfo,
  ParamInfo,
} from "@blazetrails/parity/types";
import {
  DIR_TO_PACKAGES,
  TEST_SUPPORT_PACKAGES,
  OUTPUT_DIR,
  PACKAGE_DIR_OVERRIDES,
  PACKAGES,
  isTestHelperFile,
  packageRootDir,
  packageSrcDir,
} from "./config.js";
import { SpellChecker } from "../sibling.js";
import { operatorSpelling } from "./operator-order-spelling.js";
import { DATA_LAYER_PACKAGES, filterFilesToClosure, writeArClosure } from "./ar-closure.js";
import {
  COPY_HOOKS,
  OPERATORS,
  TRAILS_CONVENTIONS,
  type Conventions,
  applyTokenRenames,
  isArityOverridden,
  isRubyOnlyClass,
  isInheritanceSkipClass,
  isScopedSkip,
  scopedSkipMirrorCandidates,
  scopedSkipMirrorName,
  rubyFileToTs,
  rubyCallToTs,
  rubyMethodToTs,
  snakeToCamel,
  OWN_NEW_TS_CANDIDATES,
} from "@blazetrails/parity/conventions";
import {
  arityParams,
  isForwardingRubyEntry,
  matchArityAgainst,
  renderSig,
  shouldSkipArity,
  stripThis,
  arityCandidates,
  type ArityRange,
} from "./arity.js";
import {
  isNestedConstructorHomonym,
  matchParamNamesAgainst,
  ownNewParamLists,
} from "./param-names.js";
import { GENERATOR_BLOCK, dropsBlock, isInternalGenerator } from "./block-params.js";
import { matchOptionKeysAgainst } from "./options-keys.js";
// call-args.ts imports NO_JS_CALL_FORM back from this module and reads it at
// CALL time for exactly that reason (see its isSkippedCallName): the pair is a
// cycle, and only a module-evaluation-time read of either side would break.
import {
  CALL_ARG_SKIP_REASONS,
  compareCallArgs,
  comparableRubySites,
  foldReaderProcCalls,
  optionalCallsOf,
  pairCallSites,
  resolveCalleeSigs,
  type CallArgClass,
  type CallArgSkipReason,
} from "./call-args.js";
import { callOf } from "./call-mismatch-baseline.js";
import { differingRefPairs } from "./naming-taxonomy.js";
import { loadManifestSync } from "./body-pins.js";
import {
  compareDefaults,
  compareLiteral,
  constantNameMatches,
  displayLiteral,
} from "./literals.js";
import { isSourceUnported } from "@blazetrails/parity/unported-files";
import {
  buildIncludeGraph,
  includeGraphCallSets,
  bodyNameOf,
  tsBodyName,
  tsMemberOf,
  includeGraphEntities,
  includeGraphHosts,
  type GraphEntity,
} from "./include-graph.js";
import {
  JS_ENUMERABLE_ALIASES,
  jsEnumerableAliases,
  EVAL_CALLBACK_PREFIX,
  LENGTH_READ_UNCREDITED_RECEIVER_KINDS,
  NATIVE_FORM_PREFIX,
  NATIVE_FORM_ANALOGUES,
  TYPED_STRING_FORM,
  TYPED_NATIVE_FORM,
  NEGATED_ALIASES,
  partitionNegatedCalls,
  requiresNegatedAlias,
  SKELETON_IDIOM_LOWERINGS,
  skeletonIdiomLowering,
} from "./enumerable-idioms.js";
import { isSetterDispatchPortedAsDirectWrite } from "./setter-dispatch.js";
import {
  blockRidesZsuper,
  inlinedHookCreditedBy,
  inlinedHookTags,
  inlinedRubyBody,
  inlinedRubyCallArgs,
  inlinedRubySkeleton,
  inlinedSegments,
  inlinedMethodSegments,
  portsSiblingClass,
  isInitializeLessTaggedClass,
  inheritedModules,
  moduleAncestors,
  sameFileInitializeModules,
  includerOf,
  claimsTaggedConstructor,
  moduleOfTaggedConstructor,
  unassignedIvars,
  inlinedHookBody,
  taggedBodies,
  uncomparedInlinedFinding,
  uncomparedInlinedTags,
  INLINED_FROM_PAIRS_FILE,
  type InlinedFromPair,
  type ModuleAncestors,
} from "./inlined-bodies.js";
import { isStdlibMixinGap, stdlibMixinRows } from "./stdlib-mixin-surface.js";

// `super` is captured by both extractors (extract-ruby-api.rb records
// super/zsuper; extract-ts-api.ts records a bare super(...) callee) and
// significantMissingCalls() has a dedicated, asymmetry-aware branch for it, but
// it is deliberately NOT significant. Rails mixes modules with `include` (Ruby's
// super walks the ancestor chain into the included module), but trails ports
// modules as `this`-typed functions assigned to the class (see docs/porting/modules.md
// "Module mixins") — there is no class-inheritance `super` to chain to, so the
// omission is structural, not a fidelity gap. The capability is retained for an
// opt-in, curated caller via the `significant` parameter.
//
// Only names the Ruby extractor actually records are useful: its walk_for_calls
// (extract-ruby-api.rb) drops callees starting with `_` or not matching
// /\A[a-z]/, so e.g. `_run_save_callbacks` can never match — the
// non-underscore `run_callbacks` path covers callback dispatch instead.

/**
 * A blockless `each`-family call chained straight into another lowered iterator
 * (`route.parts.reverse_each.drop_while { … }`, journey/formatter.rb:122) returns
 * an Enumerator and iterates nothing itself; the chained iterator carries the loop.
 */
function isEnumeratorReceiver(name: string, next: string | undefined): boolean {
  if (!isPlainLoop(name) || next?.startsWith("ref:") !== true) return false;
  const chained = next.slice("ref:".length);
  if (name === "each_with_index" && INDEXED_ENUMERATOR_CONSUMERS.has(chained)) return true;
  if (name === "reverse_each" && REVERSED_ENUMERATOR_CONSUMERS.has(chained)) return true;
  return SKELETON_IDIOM_LOWERINGS.has(chained) && !isPlainLoop(chained);
}

function isPlainLoop(name: string): boolean {
  return (
    SKELETON_IDIOM_LOWERINGS.get(name)
      ?.map((l) => l.join(" "))
      .join() === "loop"
  );
}

/**
 * The call-keeping iterators a blockless `each_with_index` is chained into:
 * `join_root.each_with_index.map { |join_part, i| … }`
 * (activerecord/lib/active_record/associations/join_dependency.rb:169) is
 * `[...joinRoot].map((joinPart, i) => …)`, whose callback already receives the
 * index, so the Enumerator stands for no loop of its own.
 */
const INDEXED_ENUMERATOR_CONSUMERS = new Set(["map", "flat_map", "select", "reject", "to_a"]);

/**
 * The call-keeping iterators a blockless `reverse_each` is chained into:
 * `@mapping.reverse_each.detect { |key, _| key === lookup_key }`
 * (activerecord/lib/active_record/type/type_map.rb:44-46) is
 * `[...this._mapping].reverse().find(([key]) => …)`, whose `find` carries the
 * iteration, so the Enumerator stands for no loop of its own.
 */
const REVERSED_ENUMERATOR_CONSUMERS = new Set(["detect", "find", "map", "select", "reject"]);

/**
 * The control tokens `counterpart` shows BEYOND the ones the Ruby stream
 * already accounts for by itself: its literal arms and the reaches with a
 * single lowering. Only this surplus can be the port's spelling of an idiom
 * with alternative lowerings, so `ids.compact.uniq` beside two Ruby `if`s
 * (activerecord/lib/active_record/associations/collection_association.rb:521-531)
 * is credited nothing against a port showing exactly those two `if`s.
 */
function idiomSurplus(skeleton: readonly string[], counterpart: readonly string[]): string[] {
  const surplus = [...counterpart];
  const spend = (token: string) => {
    const at = surplus.indexOf(token);
    if (at !== -1) surplus.splice(at, 1);
  };
  for (const [index, token] of skeleton.entries()) {
    if (!token.startsWith("ref:")) {
      spend(token);
      continue;
    }
    const name = token.slice("ref:".length);
    if (isEnumeratorReceiver(name, skeleton[index + 1])) continue;
    if (name === JS_ITERATION_CALLEE) spend("loop");
    const alternatives = SKELETON_IDIOM_LOWERINGS.get(name);
    if (alternatives?.length === 1) alternatives[0].forEach(spend);
  }
  return surplus;
}

// The significant set (RFC 0047): admits EVERY ported Ruby call name as
// significant, except `super` (which the module-mixin port structurally drops —
// see the comment above). Computed under `--calls` /
// `API_COMPARE_CALLS=1`, this is a membership predicate rather than an
// allowlist, so `checkCalls` flags every name-matched omission, writing
// call-mismatches.json — gated by its own ratcheting baseline (the split
// call-mismatches-exclude/ dir + lint-call-mismatches.ts). The population
// is ~72% Enumerable/Object/accessor noise (bucket c) plus confirmed equivalents
// (bucket b); the baseline seeds large and shrinks as the per-cluster convergence
// stories land. The existing noise-suppression gates inside significantMissingCalls
// (isPortedWithArgs, mapCall, "TS makes NONE of the mapped candidates") still
// apply, so this is not the raw missing-call diff.
//
// Ruby calls whose FAITHFUL JS port emits no call at all — the receiver is
// consumed by a native language construct (a template literal, a for-of loop, a
// truthiness test, the `in` operator). No entry in JS_ENUMERABLE_ALIASES can match
// one of these in a faithful port, because there is no callee to record: the
// gate would baseline every occurrence forever, diluting its signal exactly the way
// `super` is excluded for (see SIGNIFICANT_CALLS below). These are
// therefore suppressed from the significant set (RFC 0025). Each name is
// justified by the non-call construct it becomes.
//
// A name qualifies ONLY because no JS call form exists at all. There is no
// second group any more: `key?` / `has_key?` sat here until RFC 0129 discharged
// them, and they stay in the comparison. Two things satisfy one now: a call of
// `@blazetrails/ruby-compat`'s `hasKey` (the port of `rb_hash_has_key`,
// `vendor/ruby/v3.3.11/hash.c:3671`), or the `in` operator / `Object.hasOwn` on
// the receiver the Ruby site names, which the extractor marks and
// `NATIVE_FORM_ANALOGUES` (enumerable-idioms.ts) credits for that one body
// (RFC 0190). A membership test on any other receiver, or none at all, is the
// dropped guard and still flags.
//
// `catch` left the same way: `kernelCatch` (`ruby-compat/lib/kernel-catch.ts`)
// is the call form Ruby's `Kernel#catch` ports onto.
//
// The six that remain are NOT candidates, and ruby-compat cannot make them
// so: each becomes a language CONSTRUCT with no callee, not a call some package
// could supply. `to_s` / `to_str` are a template literal and implicit String
// coercion; `each` is a `for…of`; `present?` / `blank?` are truthiness tests;
// and `synchronize` is a mutex
// acquisition JS has nothing to acquire (see below) — a Ruby `Mutex` is
// deferred by RFC 0129 and is the only thing that could ever revisit it.
//
// DELIBERATELY NOT suppressed — `size`, `empty?`, `first`, `last`: these read as
// plain Array/property idioms (`xs.length`, `xs.length === 0`, `xs[0]`, `xs.at(-1)`)
// but on an ActiveRecord::Relation/association receiver they are real methods with
// query-triggering bodies — `Relation#size` is `loaded? ? records.length : count(:all)`
// and `#empty?` is `loaded? ? records.empty? : !exists?` (relation.rb), `#first`/`#last`
// dispatch to `find_nth_with_limit`/`find_last` (finder_methods.rb; trails ports these
// as `performFirst`/`performLast`). A single global set has no receiver-type
// distinction, so suppressing them would make a TS port that rewrites a relation
// `.first`/`.size` into indexing a preloaded array (dropping the query trigger)
// permanently invisible to the gate — exactly the fidelity gap it exists to
// catch. `delete`, `merge`, `merge!` and `fetch` stay in the comparison too.
// Each is also satisfied by a marked native form on the receiver the Ruby site
// names (`delete h[k]`, `{ ...h, ...other }`, `Object.assign(h, other)`, and
// for a two-argument `fetch` on a proven Hash `Object.hasOwn(h, "k") ? h.k : d`;
// RFC 0190, RFC 0194): unlike `.length`
// and `[0]`, none of those forms is a spelling anyone gives a Relation call.
//
// MEASURED, 2026-08-08 (RFC 0092 `positional-idiom-analogues`): the question
// "can the comparator tell an Array/Hash receiver from a Relation/association
// one?" was put to the data, and the answer is no beyond what is already done.
// The comparator's only receiver signal is the extractor's inert-receiver
// filter (RFC 0083 `weakCalls` / {@link dropWeakCalls}), which drops a call
// name when EVERY occurrence in the Ruby body sat on a local variable or a
// literal. It is already applied to the population these rows come from, and
// it has already taken everything it can prove: of the 106 activerecord
// call-mismatch rows for `first`/`last`/`any?`/`size`/`include?`, **zero** are
// weak. What survives is ivars (`@stack.last`, `@inserts.first`), bare
// self-calls (23 of the 36 `any?` rows have no receiver at all), constants and
// method chains — and those same arms carry the real query triggers:
// `scope.first` (`associations/singular_association.rb:52`), `records.first` /
// `records.last` (`relation/finder_methods.rb:584,637`), `target.first`
// (`associations/has_many_association.rb:36`), `group_values.any?`
// (`relation/calculations.rb:223,446`), `default_scopes.any?`
// (`scoping/default.rb:56,157`). An ivar or a reader can hold either an Array
// or a Relation, so no receiver-token rule separates them; the audit's
// token proxy misclassifies in both directions. A property-analogue table or a
// `NO_JS_CALL_FORM` entry for these names would therefore buy ~90 row deletions
// at the price of making a dropped query trigger permanently invisible, so the
// tables are deliberately left alone and those rows go to the reason-text
// route (per-row human review), not to a mechanism. See the matching note in
// enumerable-idioms.ts.
//
// RE-CHECKED, 2026-09-18 (`receiver-typing-for-positional-array-idioms`):
// RFC 0129 shipped a receiver-kind mechanism this note said didn't exist —
// `callReceivers`, a per-call-site kind proven for a literal or a local
// Ripper proves is one. The population had also shrunk, independently, to 8
// rows. Against the three candidates this re-check considered:
//
// (1) BUILT — method-chain root typing off a NAME, not a literal:
// `shards.keys.first` (`connection_handling.rb:96`, off a kwarg-default Hash
// RFC 0129 already proves) and `String#split`/`#scan`
// (`attribute_assignment.rb:64,79`, unconditionally Array). See
// `chain_receiver_kind` (extract-ruby-api.rb) and
// {@link significantCallsForReceivers} below — a row-scoped exception that
// drops a {@link POSITIONAL_ARRAY_ANALOGUES} name from significance only when
// THIS body's own receiver-kind data proves every site `array`. It is a
// weaker proof than every other `receiver_kind` case — Ripper proves a
// literal or a traced assignment elsewhere; this trusts that
// `split`/`scan`/`keys`/`values` were not redefined somewhere unseen — but it
// cannot credit a real `Relation`/association receiver: `Relation` defines
// none of those four names, and `Hash#keys`/`#values` only fire off a
// receiver ALREADY proven a Hash literal or kwarg default. Converged 2 of
// this population's rows plus 5 more it surfaced elsewhere
// (`alias-tracker.ts#initialCountFor`, `schema-creation.ts#accept`,
// `migration.ts#parseMigrationFilename`, `calculations.ts#typeFor`,
// `activesupport/cache/file-store.ts#filePathKey` — hand-verified against
// Rails source as split/scan chains, none a Relation receiver), each
// previously carrying its own now-stale `@missingRailsCall` receipt.
// (2) BUILT for a literal, NOT for a parameter — per-class ivar typing.
// `typed_ivars` (extract-ruby-api.rb) proves an ivar `array` when every
// assignment to it in its class is an Array literal or a `Kernel#Array` call —
// `@stack = []` (`abstract/transaction.rb:499`), `@queue = []`
// (`connection_pool/queue.rb:17`) — and `Array(x)` is itself a proven receiver
// (`schema_statements.rb:1260`). Still unbuilt: `actionview/digestor.rb:112`'s
// `children.any?`, whose `@children` comes from a constructor PARAMETER
// (`children = []`), not a literal, so it needs the proof chained one hop further.
// (3) NOT BUILT, nothing to build against — bare self-calls typed via
// enclosing-class ancestry, the shape the original audit counted 23 rows
// under. None survive: `sharded?`'s `shard_keys.any?`
// (`connection_handling.rb:381`) and `insert_all.rb`'s
// `extract_types_from_columns_on` both have a receiver whose OWN type crosses
// a method boundary neither this nor (1) reaches.
//
// `Errors#empty?` (`activerecord/validations.rb:72`, `valid?`) is exactly the
// danger case this note warns about and stays flagged under every mechanism
// above, by construction — never provably a Hash or a split/scan chain. The
// unconverged rows still go to the reason-text route, not to a mechanism.
/**
 * `send` / `public_send` / `__send__` stay OUT of this set and of the call-name
 * comparison: they map to no TS candidate, so significantMissingCalls drops
 * them. The two differ only in visibility, which a JS member access cannot see
 * (docs/porting/visibility.md § "Method visibility is compile-time only"), and both port
 * to a computed member access — `public_send("#{name}=", value)`
 * (`persistence.rb:533`) is `this[name] = value`, with no callee. A call-name
 * check would flag that correct port too; setter-dispatch.ts reads the
 * skeleton marks instead.
 */
export const NO_JS_CALL_FORM = new Set([
  "to_s", // template literal / implicit String() coercion — `${x}`
  "each", // for...of loop — no .forEach callee
  "reverse_each", // a descending index loop, or a loop over a reversed copy
  "present?", // truthiness (`x != null && x !== ""`)
  "blank?", // truthiness (`!x`)
  "to_str", // implicit String coercion — same family as `to_s`
  "synchronize", // the block runs bare — JS has no mutex to acquire
  "symbolize_keys", // a bare-keyed JS object is already normalized (RFC 0149)
  "symbolize_keys!", // same, in place
  "nil?",
]);

// `synchronize` is the strongest member of that set rather than a marginal one.
// Every Ruby occurrence is a mutex acquisition — `Mutex#synchronize`,
// `MonitorMixin#synchronize`, or a wrapper that delegates straight to one
// (`queue.rb:80`, `asynchronous_queries_tracker.rb:18`) — and JS has no mutex,
// so a faithful port emits the guarded body with no callee at all. There is no
// TS body that could ever satisfy the call, which is what separates a
// NO_JS_CALL_FORM name from a baselined omission: the gate would otherwise
// carry a row per guarded method forever, with nothing to converge onto.

// `symbolize_keys` / `symbolize_keys!` (RFC 0149, `core_ext/hash/keys.rb:27-36`)
// collapse Ruby's two key types, String and Symbol, into one before a hash is
// read. A JS object has one key type, so an option hash Rails normalizes this
// way is ported bare-keyed, keyed by the camelCase spelling of the Symbol's
// name (`onlyPath` for `:only_path`), and the call is omitted:
// `build_db_config_from_raw_config`'s `config.symbolize_keys`
// (`database_configurations.rb:257`) and `RoutingUrlFor#url_for`'s
// `options.symbolize_keys` (`routing_url_for.rb:89`) have no callee in their
// ports. A port still calls `symbolizeKeys` where Symbol-ness is observable:
// (1) the hash is rendered by `inspect` / `rbInspect`, so the key spelling is
// in the output; (2) control flow turns on `Symbol === key`; (3) the hash is
// merged with, or compared to, a hash that already carries `":name"` keys.
// The entry makes the omission correct by default and still admits a present
// call. What it gives up, a dropped call becoming invisible, can only differ
// at those three observable sites, and each is an `inspect` or a key lookup a
// test pins. Before this entry the omission already passed, but only by
// accident: gate 2 of significantMissingCalls resolves `symbolizeKeys`'s
// signature inside the compared package alone (resolvePortedWithArgsSigs),
// and the one that takes arguments lives in activesupport's hash-utils.ts, so
// outside activesupport the call was never significant and a
// `@missingRailsCall` receipt for it read STALE.

/**
 * The JS iteration callee an Enumerable iterator's faithful port would name if
 * it named one at all — the one JS-side name the fold folds, against the Ruby
 * names {@link SKELETON_IDIOM_LOWERINGS} carries.
 */
const JS_ITERATION_CALLEE = "forEach";

/**
 * The camelCased spelling of every Ruby block iterator whose lowering is a
 * plain `loop` (`each_key` is `eachKey`). A port that keeps the call form —
 * ruby-compat's `eachKey` / `eachValue` / `eachPair` (hash.ts), or a ported
 * method of that name (`LazyAttributeHash#eachKey`) — iterates exactly as the
 * Ruby reach does, so the TS side folds it onto the same `loop` the Ruby side
 * gets, whatever its receiver.
 */
const TS_ITERATION_CALLEES = new Set(
  [...SKELETON_IDIOM_LOWERINGS]
    .filter(([, alternatives]) => alternatives.map((l) => l.join(" ")).join() === "loop")
    .map(([name]) => name.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())),
);

/**
 * Fold a skeleton stream's Ruby stdlib reaches onto the control constructs their
 * faithful port is forced to spell, so Ruby's `xs.each { |x| save(x) }`
 * (`ref:each ref:save`) and its `for (const x of xs) this.save(x)` port
 * (`loop ref:save`) read as the same sequence. The lowerings live in
 * {@link SKELETON_IDIOM_LOWERINGS} (enumerable-idioms.ts), beside the alias
 * table they parallel; `counterpart` is the other side's ALREADY-FOLDED stream,
 * which decides between a row's alternative lowerings — folded, so a `forEach`
 * port of the idiom's loop reads as the `loop` the row names.
 *
 * Applied where the two streams are COMPARED, never in the extractors: they
 * emit raw names by design (extract-ts-api.ts:extractSkeleton), and the Ruby↔TS
 * conventions live here.
 *
 * The idiom table is read on the RUBY side only, because several of its names
 * are JS methods too and a TS `xs.concat(ys)` must not read as a loop; the JS
 * iteration callee folds on either side, having no Ruby homonym. The fold only
 * ever ADDS expected control tokens to the Ruby stream, so it cannot hide a
 * missing arm on the TS side — a port that dropped an `if` still comes up one
 * short — only stop a faithful lowering from reporting an invented one.
 */
export type SkeletonSide = "ruby" | "ts";

/**
 * Ruby's `catch(:tag) { ... }` / `throw :tag` are ordinary `Kernel` calls, so
 * the extractor emits them as `ref:catch` / `ref:throw`; their only faithful TS
 * lowering is a `try` whose handler re-tests the tag and rethrows, which emits
 * `try` / `throw`. Folding the pair onto the construct the port is forced to
 * use is what lets a line-for-line body read as one — the residual `if` the TS
 * tag test contributes is a real extra arm and is left flagged (RFC 0113).
 *
 * `Kernel#loop` is the same kind of call: `loop do … end`
 * (`activerecord/lib/active_record/connection_adapters/abstract/connection_pool/queue.rb:116`)
 * emits `ref:loop`, and its port is a `for (;;)`, which emits `loop`.
 */
const CONSTRUCT_SKELETON_NAMES = new Map([
  ["catch", "try"],
  ["throw", "throw"],
  ["loop", "loop"],
]);

/**
 * trails' names for Ruby's `Kernel#throw` / `Kernel#catch`: `kernelThrow` /
 * `kernelCatch` (`ruby-compat/lib/kernel-catch.ts`). The Ruby side already
 * folds `ref:throw` / `ref:catch` onto the constructs
 * ({@link CONSTRUCT_SKELETON_NAMES}); without this mirror the call reads as an
 * ordinary `ref:` reach and a faithful port scores a missing `throw`.
 *
 * `rbEnsure` (`ruby-compat/lib/ensure.ts`) is the port of `begin … ensure`,
 * whose `:bodystmt` the Ruby side emits as `try`: a hand-written `try` cannot
 * defer the ensure clause to an async block's settlement.
 */
const TS_CONSTRUCT_SKELETON_NAMES = new Map([
  ["kernelThrow", "throw"],
  ["kernelCatch", "try"],
  ["rbEnsure", "try"],
]);

const NIL_GUARD_TOKEN = "if:nil-guard";
const RETRY_LOOP_TOKEN = "loop:retry";

/**
 * A `for … of` whose multi-statement body awaits and ends by pushing onto a
 * local (extract-ts-api.ts#awaitedCollect). It is the port of an awaiting
 * `map` block (`activerecord/lib/active_record/explain.rb:21-29`) and equally
 * of an `each` that `<<`s
 * (`activerecord/lib/active_record/connection_handling.rb:98-104`), so it reads
 * as `loop` while the Ruby stream still shows an unclaimed iteration, and as
 * `ref:map` otherwise. With no counterpart it reads as `loop`.
 */
const COLLECT_LOOP_TOKEN = "loop:collect";

/**
 * A `for … of` whose body awaits and ends in an `if` returning a boolean
 * literal, and that `if` (extract-ts-api.ts#awaitedPredicate). The pair is the
 * port of an awaiting `any?` / `all?` / `none?` block
 * (`activerecord/lib/active_record/associations/collection_association.rb:508-516`),
 * so it reads as `ref:some` while the Ruby stream still shows an unclaimed one
 * of {@link AWAITED_PREDICATE_REFS}, and as `loop` / `if` otherwise: a Ruby
 * `each` that returns early is the same TS shape. A TS `.some` / `.every` call
 * claims a Ruby predicate first, once the Ruby stream's `include?`-family
 * reaches, which a port also spells `.some`, are accounted for. With no
 * counterpart it reads as `loop` / `if`.
 */
const PREDICATE_LOOP_TOKEN = "loop:predicate";
const PREDICATE_IF_TOKEN = "if:predicate";
const AWAITED_PREDICATE_REFS = new Set(["ref:any?", "ref:all?", "ref:none?"]);
const SYNC_PREDICATE_REFS = new Set(["ref:some", "ref:every"]);
const CONTAINMENT_REFS = new Set(["ref:include?", "ref:member?", "ref:exclude?"]);

function isPlainIteration(token: string, side: SkeletonSide): boolean {
  if (token === "loop") return true;
  if (!token.startsWith("ref:")) return false;
  const name = token.slice("ref:".length);
  if (side === "ts") return name === JS_ITERATION_CALLEE || TS_ITERATION_CALLEES.has(name);
  return (
    SKELETON_IDIOM_LOWERINGS.get(name)
      ?.map((l) => l.join(" "))
      .join() === "loop"
  );
}

/**
 * The short-circuit MARKS: each is a `||` / `&&` one side spells where the
 * other spells one test, so each reads as its plain operator only while the
 * counterpart still shows an unclaimed one, and as nothing otherwise — the rule
 * `if:nil-guard` already takes for `if`. With no counterpart (a same-file
 * helper's skeleton), each reads as its operator, as before it was marked.
 *
 * - `and:class-narrow` / `and:string-not-symbol` (TS): an `instanceof` narrowing
 *   a class-equality test on the same operand, and the `!isSymbol(x)` a String
 *   test has to add (extract-ts-api.ts#narrowingAndToken).
 * - `or:string-subclass` (TS): a `x instanceof SqlLiteral` beside
 *   `typeof x === "string"` in a type-test chain, which Ruby's `String ===`
 *   covers (`class SqlLiteral < String`, `activerecord/lib/arel/nodes/sql_literal.rb:5`).
 * - `or:string-symbol` (Ruby): `String === x || Symbol === x`
 *   (`activerecord/lib/arel/nodes/window.rb:14-28`), one `typeof x === "string"`.
 */
const SHORT_CIRCUIT_MARKS = new Map([
  ["and:class-narrow", "and"],
  ["and:string-not-symbol", "and"],
  ["or:string-subclass", "or"],
  ["or:string-symbol", "or"],
]);

/**
 * `when:N` marks a Ruby `when` listing N values and a TS `||` chain of N type
 * tests on one operand (extract-ts-api.ts#whenListChain). The chain is that
 * clause's faithful port when the arities agree, so a TS `when:N` claiming an
 * unclaimed Ruby `when:N` emits nothing; an unclaimed one reads as the N - 1
 * `or`s it spells. The Ruby mark always folds away: the list emits no `or`, and
 * the clause's other lowerings (fall-through `case`s, `includes`) carry no mark.
 */
const WHEN_LIST_PREFIX = "when:";

/**
 * Ruby's `value || raise(Klass, …)` is one expression: `columns(table_name)
 * .detect { … } || raise(ActiveRecordError, "No such column: …")`
 * (activerecord/lib/active_record/connection_adapters/abstract_adapter.rb:1165-1169)
 * emits `or throw:ActiveRecordError`. JS has no throw expression, so its
 * faithful port is `if (!value) throw …`, which emits `if throw:…`. An `or`
 * directly before a `throw` reads as that `if` while the TS counterpart still
 * shows an unclaimed one, and as the plain `or` otherwise.
 */
function isRaiseOperand(token: string | undefined): boolean {
  return token === "throw" || token?.startsWith("throw:") === true;
}

export function foldSkeletonTokens(
  skeleton: readonly string[],
  side: SkeletonSide = "ruby",
  counterpart?: readonly string[],
): string[] {
  const folded: string[] = [];
  const surplus =
    side === "ruby" && counterpart !== undefined ? idiomSurplus(skeleton, counterpart) : undefined;
  const unclaimed = (arm: string) => {
    if (side !== "ts" || counterpart === undefined) return Infinity;
    const count = (tokens: readonly string[]) => tokens.filter((t) => t === arm).length;
    return count(counterpart) - count(skeleton);
  };
  let unclaimedIfs = unclaimed("if");
  let unclaimedLoops = unclaimed("loop");
  let unclaimedIterations =
    side !== "ts" || counterpart === undefined
      ? Infinity
      : counterpart.filter((t) => isPlainIteration(t, "ruby")).length -
        skeleton.filter((t) => isPlainIteration(t, "ts")).length;
  const countOf = (tokens: readonly string[], token: string) =>
    tokens.filter((t) => t === token).length;
  const unclaimedShortCircuits = new Map(
    ["and", "or"].map((op) => [
      op,
      counterpart === undefined ? Infinity : countOf(counterpart, op) - countOf(skeleton, op),
    ]),
  );
  const rubyWhenLists = side === "ts" ? [...(counterpart ?? [])] : [];
  const reaches = (tokens: readonly string[], refs: ReadonlySet<string>) =>
    tokens.filter((t) => refs.has(t)).length;
  let unclaimedPredicates =
    side !== "ts" || counterpart === undefined
      ? 0
      : reaches(counterpart, AWAITED_PREDICATE_REFS) -
        Math.max(
          0,
          reaches(skeleton, SYNC_PREDICATE_REFS) - reaches(counterpart, CONTAINMENT_REFS),
        );
  let predicateIfs = 0;
  for (const [index, token] of skeleton.entries()) {
    const marked = SHORT_CIRCUIT_MARKS.get(token);
    if (marked !== undefined) {
      const unclaimedOps = unclaimedShortCircuits.get(marked)!;
      unclaimedShortCircuits.set(marked, unclaimedOps - 1);
      if (unclaimedOps > 0) folded.push(marked);
      continue;
    }
    if (token.startsWith(WHEN_LIST_PREFIX)) {
      if (side === "ruby") continue;
      const claimed = rubyWhenLists.indexOf(token);
      if (claimed !== -1) {
        rubyWhenLists.splice(claimed, 1);
        continue;
      }
      const arity = Number(token.slice(WHEN_LIST_PREFIX.length));
      for (let i = 1; i < arity; i++) folded.push("or");
      continue;
    }
    if (token === NIL_GUARD_TOKEN) {
      folded.push(unclaimedIfs-- > 0 ? "if" : "and");
      continue;
    }
    if (token === COLLECT_LOOP_TOKEN) {
      folded.push(unclaimedIterations-- > 0 ? "loop" : "ref:map");
      continue;
    }
    if (token === PREDICATE_LOOP_TOKEN) {
      if (unclaimedPredicates-- > 0) {
        predicateIfs++;
        folded.push("ref:some");
      } else folded.push("loop");
      continue;
    }
    if (token === PREDICATE_IF_TOKEN) {
      if (predicateIfs > 0) predicateIfs--;
      else folded.push("if");
      continue;
    }
    if (token === RETRY_LOOP_TOKEN) {
      if (unclaimedLoops-- > 0) folded.push("loop");
      continue;
    }
    if (side === "ruby" && token === "or" && isRaiseOperand(skeleton[index + 1])) {
      const at = surplus?.indexOf("if") ?? -1;
      if (at !== -1) {
        surplus!.splice(at, 1);
        folded.push("if");
        continue;
      }
    }
    if (!token.startsWith("ref:")) {
      folded.push(token);
      continue;
    }
    const name = token.slice("ref:".length);
    if (side === "ruby" && isEnumeratorReceiver(name, skeleton[index + 1])) continue;
    if (name === JS_ITERATION_CALLEE || (side === "ts" && TS_ITERATION_CALLEES.has(name))) {
      folded.push("loop");
      continue;
    }
    const lowering = side === "ruby" ? skeletonIdiomLowering(name, surplus) : undefined;
    if (lowering !== undefined) {
      folded.push(...lowering);
      const alternatives = SKELETON_IDIOM_LOWERINGS.get(name)!.length;
      for (const spent of alternatives > 1 ? lowering : []) {
        const at = surplus?.indexOf(spent) ?? -1;
        if (at !== -1) surplus!.splice(at, 1);
      }
      continue;
    }
    const tsConstruct = side === "ts" ? TS_CONSTRUCT_SKELETON_NAMES.get(name) : undefined;
    folded.push(tsConstruct ?? CONSTRUCT_SKELETON_NAMES.get(name) ?? token);
  }
  return folded;
}

// The significant set (RFC 0047): admits EVERY ported Ruby call name as
// significant, except `super` (which the module-mixin port structurally drops —
// see the comment at the top of this section) and the NO_JS_CALL_FORM names
// (whose faithful port is a non-call construct, so no alias can ever match).
export const SIGNIFICANT_CALLS: { has(value: string): boolean } = {
  has: (value) => value !== "super" && !NO_JS_CALL_FORM.has(value),
};

/**
 * `first`/`last`/`any?`/`size`/`empty?`'s faithful ports are a
 * property/index access, never a call — the same fact that keeps them OUT of
 * {@link NO_JS_CALL_FORM} rather than in it, per that table's "DELIBERATELY
 * NOT suppressed" comment: a global suppression would make a port that
 * rewrites `relation.first` into indexing a preloaded array (dropping the
 * query trigger) permanently invisible. This is the row-scoped exception RFC
 * 0129's `callReceivers` makes possible: a name here is dropped from
 * significance for ONE row only when `extract-ruby-api.rb`'s
 * `chain_receiver_kind`/`hash_typed_locals` proved EVERY site of it, in THAT
 * Ruby body, an `array` — never on a bare name-only match, and never for a
 * row with no proof at all (an unproven row still flags, same as today). See
 * the 2026-09-18 addendum below `NO_JS_CALL_FORM` for the population this
 * closes.
 */
const POSITIONAL_ARRAY_ANALOGUES = new Set(["first", "last", "any?", "size", "empty?", "length"]);

/**
 * The {@link POSITIONAL_ARRAY_ANALOGUES} a proven `string` or `hash` receiver
 * answers through `.length` too (`isEmpty(s)` is otherwise written only to
 * earn the credit). The Relation homonym the comment above guards against
 * only reaches the `local` / `ivar` / `expr` kinds, never a proven literal.
 */
const SIZE_ANALOGUES = new Set(["size", "empty?", "length"]);
const SIZED_RECEIVER_KINDS = new Set(["array", "string", "hash"]);
const ARRAY_RECEIVER_KIND = new Set(["array"]);

/**
 * {@link SIGNIFICANT_CALLS}, narrowed for ONE Ruby body's own receiver-kind
 * data (RFC 0129) — built fresh per pair in the calls-parity check, never
 * module-level, because `receivers` belongs to that one body. Mirrors the
 * "admitted only where every site's kind is proven" discipline
 * `RECEIVER_KEYED_RUBY_COMPAT_EXPORTS` reads in ruby-compat.ts, but for the
 * property-form names {@link POSITIONAL_ARRAY_ANALOGUES} instead of a call
 * alias. `SIGNIFICANT_CALLS` itself is untouched: every other caller and
 * every existing test of its shape keeps working unmodified.
 */
export function significantCallsForReceivers(
  receivers: Record<string, readonly string[]> | undefined,
  base: { has(value: string): boolean } = SIGNIFICANT_CALLS,
  tsNativeForms: ReadonlySet<string> = new Set(),
  receiverNames?: Record<string, readonly string[]>,
  conventions: Conventions = TRAILS_CONVENTIONS,
): { has(value: string): boolean } {
  return {
    has: (value) => {
      if (!base.has(value)) return false;
      if (hasNativeFormAnalogue(value, receivers, tsNativeForms, receiverNames, conventions))
        return false;
      if (value === "new" && isCoreNewWithNoNewExpression(receivers?.new, tsNativeForms)) {
        return false;
      }
      if (value === "with_indifferent_access" && tsNativeForms.has("object")) return false;
      const kinds = receivers?.[value];
      if (isTypedNativeForm(value, kinds, tsNativeForms)) return false;
      if (!POSITIONAL_ARRAY_ANALOGUES.has(value)) return true;
      const proven = SIZE_ANALOGUES.has(value) ? SIZED_RECEIVER_KINDS : ARRAY_RECEIVER_KIND;
      return !(kinds && kinds.length > 0 && kinds.every((k) => proven.has(k)));
    },
  };
}

const TYPED_CREDITED_CALLS = new Set([
  "except",
  "first",
  "last",
  "take",
  "drop",
  "values_at",
  "transform_values",
  "count",
  "compact",
  "merge",
  "merge!",
  "update",
  "fetch",
  ...Object.values(TYPED_STRING_FORM).map((form) => form.replace(/@typed$/, "")),
]);

/**
 * Whether the paired TS body writes `value`'s native form on a receiver the TS
 * checker proved ({@link TYPED_NATIVE_FORM}). An implicit-self Ruby site is
 * never credited: a bare `empty?` in `Relation` is `Relation#empty?`.
 */
function isTypedNativeForm(
  value: string,
  kinds: readonly string[] | undefined,
  tsNativeForms: ReadonlySet<string>,
): boolean {
  if (kinds === undefined || kinds.length === 0 || kinds.includes("self")) return false;
  if (SIZE_ANALOGUES.has(value)) return tsNativeForms.has(TYPED_NATIVE_FORM.length);
  return TYPED_CREDITED_CALLS.has(value) && tsNativeForms.has(`${value}@typed`);
}

/**
 * The callee names a TS body invoked, from the `invoked:<name>` native forms
 * the extractor marks at each call expression. A property read records no such
 * mark, so `options.namespace` alone never answers `options[:namespace].call`.
 */
export function invokedNames(nativeForms: Iterable<string>): string[] {
  const names: string[] = [];
  for (const form of nativeForms) {
    if (form.startsWith("invoked:")) names.push(form.slice("invoked:".length));
  }
  return names;
}

/**
 * The `invoke` native forms (see NATIVE_FORM_ANALOGUES' `call`) for the callee
 * names a TS body invoked ({@link invokedNames}): `this.tableNameResolver()`
 * yields `invoke:tableNameResolver`, keyed also with a leading `_` dropped so
 * `this._block()` answers Ruby's `@block.call`.
 */
export function invokeForms(calls: Iterable<string>): string[] {
  const forms = ["invoke"];
  for (const c of calls) {
    if (!/^[_a-zA-Z]/.test(c)) continue;
    forms.push(`invoke:${c}`, `invoke:${c.replace(/^_+/, "")}`);
  }
  return forms;
}

/**
 * A Ruby body whose EVERY `new` site is one whose faithful port is not a `new`
 * expression (extract-ruby-api.rb#core_new_kind):
 *
 * - `literal-new`: an argument-less, block-less `Hash.new` / `Array.new` /
 *   `Concurrent::Array.new` / `String.new`, the literal `{}` / `[]` / `""`
 *   (`associations/foreign_association.rb:14`, `core.rb:220`).
 * - `string-new`: `String.new(x)`, whose faithful port is the JS string `x`
 *   itself, a Ruby String being a JS string primitive (docs/porting/strings.md, "Ruby
 *   Strings are JS string primitives"), so no native form is required
 *   (`relation/query_methods.rb:2047`). An argument-less `String.new` is a
 *   `literal-new`, the literal `""`.
 * - `hwia-new`: `HashWithIndifferentAccess.new` with at most one argument,
 *   credited against a TS body that builds a plain object (the `object` native
 *   form: `{}` or `Object.create(null)`), the shape RFC 0190 settles for a hash
 *   whose consumer reads literal string keys
 *   (`action_dispatch/http/param_builder.rb:162-164`).
 *
 * One `Foo.new` in the body leaves `new` significant, the all-sites discipline
 * {@link POSITIONAL_ARRAY_ANALOGUES} has.
 */
function isCoreNewWithNoNewExpression(
  kinds: readonly string[] | undefined,
  tsNativeForms: ReadonlySet<string>,
): boolean {
  if (kinds === undefined || kinds.length === 0) return false;
  return kinds.every(
    (k) =>
      k === "literal-new" ||
      k === "string-new" ||
      (k === "hwia-new" && tsNativeForms.has("object")),
  );
}

/** One Ruby member's claim on a TS member; see `tsMemberClaims`. */
export interface TsMemberClaim {
  /** `${rubyFile}#${rubyName}`. */
  self: string;
  /** Index of the matched name in the Ruby name's candidate list: 0 is its primary spelling. */
  candidate: number;
  /** The TS file is the one the Ruby file maps to, not a mixin or misplaced-cluster credit. */
  conventional: boolean;
}

/** The claim that answers for the TS member. An even contest keeps the earlier
 *  one, and the Ruby files claim in filename order. */
export function betterClaim(held: TsMemberClaim | undefined, next: TsMemberClaim): TsMemberClaim {
  if (held === undefined) return next;
  if (next.candidate !== held.candidate) return next.candidate < held.candidate ? next : held;
  return next.conventional && !held.conventional ? next : held;
}

/** The register of every claim on a TS member. `claim` answers a function that,
 *  once every claim is in, names the other Ruby member the TS one answers for. */
export class TsMemberClaims {
  private readonly held = new Map<string, TsMemberClaim>();

  claim(tsFile: string, tsName: string, next: TsMemberClaim): () => string | undefined {
    const key = `${tsFile}#${tsName}#${next.self.endsWith("=") ? "w" : "r"}`;
    this.held.set(key, betterClaim(this.held.get(key), next));
    return () => {
      const winner = this.held.get(key)!.self;
      return winner === next.self ? undefined : winner;
    };
  }
}

function hasNativeFormAnalogue(
  value: string,
  receivers: Record<string, readonly string[]> | undefined,
  tsNativeForms: ReadonlySet<string>,
  receiverNames: Record<string, readonly string[]> | undefined,
  conventions: Conventions,
): boolean {
  const analogue = NATIVE_FORM_ANALOGUES.get(value);
  if (analogue === undefined || !tsNativeForms.has(analogue.form)) return false;
  const kinds = receivers?.[value];
  if (analogue.receivers === "implicit-self") return kinds === undefined;
  const uncredited = analogue.uncreditedKinds ?? LENGTH_READ_UNCREDITED_RECEIVER_KINDS;
  if (kinds === undefined || kinds.some((k) => uncredited.has(k))) return false;
  const credited = analogue.creditedKinds;
  if (credited !== undefined && !kinds.every((k) => credited.has(k))) return false;
  const names = receiverNames?.[value] ?? [];
  if (analogue.named === true && names.length === 0) return false;
  return names.every((name) => {
    if (name.startsWith("tail:") && !tsNativeForms.has(`${analogue.form}:void`)) return false;
    return name
      .replace(/^tail:/, "")
      .split("|")
      .some((operand) => {
        const bare = operand.replace(/^@+/, "");
        return (
          tsNativeForms.has(`${analogue.form}:${snakeToCamel(bare, conventions)}`) ||
          (bare !== operand &&
            tsNativeForms.has(`${analogue.form}:_${snakeToCamel(bare, conventions)}`)) ||
          (analogue.key === true &&
            /^[A-Z][A-Z0-9_]*$/.test(bare) &&
            tsNativeForms.has(`${analogue.form}:${bare}`)) ||
          (analogue.form === "invoke" && tsNativeForms.has(`invoke:${bare}`)) ||
          (bare === "except" && tsNativeForms.has(TYPED_NATIVE_FORM.except))
        );
      });
  });
}

/**
 * Drop the extractor's inert-receiver call names (RFC 0083) from a Ruby
 * call-set. A name only reaches `weakCalls` when EVERY occurrence in the body
 * sat on a local variable or a literal (`xs.first`, `opts.fetch`) — a single
 * `owner.save` keeps `save`.
 */
export function dropWeakCalls(
  calls: readonly string[] | undefined,
  weakCalls: readonly string[] | undefined,
): readonly string[] {
  if (!calls) return [];
  if (!weakCalls || weakCalls.length === 0) return calls;
  const weak = new Set(weakCalls);
  return calls.filter((c) => !weak.has(c));
}

// Re-exported from the shared idiom table so existing importers (compare.test.ts,
// the redundancy guard) keep resolving these names from compare.ts.
export { JS_ENUMERABLE_ALIASES, jsEnumerableAliases, NEGATED_ALIASES, partitionNegatedCalls };

/**
 * Narrow a Ruby PREDICATE's candidate list against the rest of the body it was
 * read from (RFC 0084 `extractor-predicate-and-closure-order-artifacts`).
 *
 * `rubyMethodToTs` maps `find_target?` to BOTH spellings a port may use —
 * `["isFindTarget", "findTarget"]` — because trails prefixes some ported
 * predicates with `is` and leaves others bare, and the conventions table cannot
 * know which. That either-spelling candidate is safe on its own and wrong the
 * moment the SAME body also calls the plain `find_target`: the bare spelling is
 * then the plain call's port, and letting the predicate claim it makes the two
 * distinct Ruby calls resolve to one TS name. `CollectionAssociation#load_target`
 * is the worked case — Rails calls `find_target?` then `merge_target_lists` then
 * `find_target` (collection_association.rb:272-279), trails calls
 * `findTargetNeeded` then `mergeTargetLists` then `findTarget`
 * (collection-association.ts), and the predicate claiming `findTarget` reported
 * a call-ORDER inversion in a body whose order matches Rails exactly.
 *
 * So: when the body makes the plain call too, drop from the predicate's
 * candidates every name the plain call also maps to. The `is`-prefixed spelling
 * always survives — conventions.ts emits one only for a `?`-suffixed name, and
 * `plain` never ends in `?` — so a genuinely dropped predicate is still
 * flagged; this only stops one Ruby call from being credited to another's port.
 *
 * Deliberately narrow: the pairing is a predicate against its OWN bare sibling,
 * exact-string. Two DIFFERENT Ruby predicates whose candidate lists overlap are
 * not disambiguated here, because nothing says which of them owns the shared
 * spelling — there is no `plain` to reserve it for. That case is handled where
 * it actually costs something, the order check, by dropping the shared name
 * from both ({@link ambiguousTsNames}).
 */
export function narrowPredicateCandidates(
  rubyCall: string,
  mapped: readonly string[],
  rubyCalls: readonly string[],
  mapCall: (rubyCall: string) => string[] | null = (rubyCall) =>
    rubyMethodToTs(rubyCall, undefined, undefined, conventions),
  conventions: Conventions = TRAILS_CONVENTIONS,
): string[] {
  if (!rubyCall.endsWith("?")) return [...mapped];
  const plain = rubyCall.slice(0, -1);
  if (!rubyCalls.includes(plain)) return [...mapped];
  const claimed = new Set(mapCall(plain) ?? []);
  const narrowed = mapped.filter((c) => !claimed.has(c));
  return narrowed.length === 0 ? [...mapped] : narrowed;
}

/**
 * The TS call a Ruby name is spelled as when {@link significantMissingCalls}'s
 * ported-with-args gate SUPPRESSES it — i.e. the name maps to no ported TS
 * method that takes arguments, so the gate never asks whether the TS body makes
 * it, and it never consumes the TS name it actually ports.
 *
 * That is fine while the spelling is unique to it, and wrong the moment a
 * SIBLING Ruby call in the same body maps to the same TS name: the sibling is
 * then credited with the suppressed call's port and stops flagging, so the real
 * omission can be recorded in no register at all (RFC 0106 Open Question 1).
 * `GeneratedRelationMethods#generate_method` is the worked case — Rails calls
 * `method_defined?(method)` (delegation.rb:76) and
 * `RESERVED_METHOD_NAMES.include?(method.to_s)` (delegation.rb:78), trails
 * spells the memo guard `this._methods.has(name)` (relation/delegation.ts), and
 * `include?`'s `has` alias claimed it.
 *
 * Entries are here rather than in {@link JS_ENUMERABLE_ALIASES} because that
 * table's contract is that an alias can only ever SILENCE a flag; these
 * spellings exist to take a name away from a sibling, which can raise one.
 *
 * `method_defined?` — `Module#method_defined?(name)` asks whether a name is
 * installed on a method table; trails' generated-method tables are `Map`s, so
 * the port is `table.has(name)`, the same JS callee `include?`/`key?` alias to.
 */
export const SUPPRESSED_CALL_TS_SPELLINGS = new Map<string, string[]>([
  ["method_defined?", ["has"]],
]);

/**
 * The TS call names in `tsCalls` already spoken for by a Ruby call the
 * ported-with-args gate suppresses, so no OTHER Ruby call in the same body may
 * be credited with them (see {@link SUPPRESSED_CALL_TS_SPELLINGS}).
 *
 * Deliberately keyed on that gate ALONE. The other suppression —
 * {@link NO_JS_CALL_FORM} — is the set of names whose faithful port emits no
 * callee at all, so those calls have no TS spelling to consume and claiming one
 * for them would manufacture rows against ports that are correct.
 */
export function suppressedCallClaims(
  rubyCalls: readonly string[],
  tsCalls: Set<string>,
  isPortedWithArgs: (tsName: string) => boolean,
  mapCall: (rubyCall: string) => string[] | null = (rubyCall) =>
    rubyMethodToTs(rubyCall, undefined, undefined, conventions),
  significant: { has(value: string): boolean } = SIGNIFICANT_CALLS,
  aliasCall: (rubyCall: string) => string[] = jsEnumerableAliases,
  conventions: Conventions = TRAILS_CONVENTIONS,
): Set<string> {
  const claimed = new Set<string>();
  for (const rc of rubyCalls) {
    if (!significant.has(rc)) continue;
    const mapped = mapCall(rc);
    if (!mapped || mapped.length === 0) continue;
    if (mapped.some(isPortedWithArgs)) continue;
    const spelledByName = mapped.some((c) => tsCalls.has(c));
    for (const c of [
      ...mapped,
      ...(spelledByName ? [] : aliasCall(rc)),
      ...(spelledByName ? [] : (SUPPRESSED_CALL_TS_SPELLINGS.get(rc) ?? [])),
    ]) {
      if (tsCalls.has(c)) claimed.add(c);
    }
  }
  return claimed;
}

/**
 * Core of the advisory calls-parity check (pure, exported for tests). For a
 * name-matched pair, returns the fidelity-critical Ruby body calls that are
 * absent from the TS body's call-set, formatted as `ruby_call → tsCand|tsCand`.
 *
 * Three gates keep it high-signal (a GENERAL missing-call diff is ~72% noise —
 * Ruby Enumerable/Object idioms that translate to native JS and collide with
 * ported names):
 *   1. only calls in `significant` (SIGNIFICANT_CALLS);
 *   2. only calls whose mapped TS candidate is a ported method that TAKES
 *      arguments somewhere (`isPortedWithArgs`) — excludes zero-arg attribute
 *      readers, which Ruby records as calls but TS accesses as `this.x`, and
 *      with them the zero-arg guards {@link missingSelfPredicates} checks;
 *   3. flagged only when the TS body makes NONE of the mapped candidates, nor
 *      any JS-native analogue of the Ruby call (`aliasCall`, e.g. `some` for
 *      `any?`).
 *
 * `bodyRubyCalls` is the body's call list BEFORE `dropWeakCalls` — the
 * disambiguation above is about what the Ruby body NAMES, and a call the weak
 * filter drops (an inert receiver, `reflection.validate?`) still names a TS
 * spelling that another call would otherwise be credited with.
 */
export function significantMissingCalls(
  rubyName: string,
  rubyCalls: readonly string[],
  tsCalls: Set<string>,
  isPortedWithArgs: (tsName: string) => boolean,
  mapCall: (rubyCall: string) => string[] | null = (rubyCall) =>
    rubyMethodToTs(rubyCall, undefined, undefined, conventions),
  significant: { has(value: string): boolean } = SIGNIFICANT_CALLS,
  aliasCall: (rubyCall: string) => string[] = jsEnumerableAliases,
  negatedTsCalls: Set<string> = new Set(),
  bodyRubyCalls: readonly string[] = rubyCalls,
  conventions: Conventions = TRAILS_CONVENTIONS,
): string[] {
  const missing: string[] = [];
  const claimed = suppressedCallClaims(
    bodyRubyCalls.filter((rc) => rc !== rubyName),
    tsCalls,
    isPortedWithArgs,
    mapCall,
    significant,
    aliasCall,
    conventions,
  );
  const unclaimed = (calls: Set<string>) =>
    claimed.size === 0 ? calls : new Set([...calls].filter((c) => !claimed.has(c)));
  const availableTsCalls = unclaimed(tsCalls);
  const availableNegatedTsCalls = unclaimed(negatedTsCalls);
  for (const rc of rubyCalls) {
    if (rc === rubyName) continue; // self/recursive call
    if (!significant.has(rc)) continue;
    if (rc === "super") {
      // super bypasses the ported-with-args gate (it isn't a ported method
      // that takes args), and matches either TS spelling of a super-chain:
      //   - bare `super(...)` (constructor) → extractor records "super";
      //   - `super.<method>()` (a non-constructor override) → extractor
      //     records the method name, and Ruby's bare `super` in method `m`
      //     chains to the parent `m`, so `super.<m>()` (mapped to its camelCase
      //     TS name) is the faithful port.
      // Flag only when the TS body does NEITHER — a genuinely dropped chain.
      const selfTs = mapCall(rubyName) ?? [];
      const chained = tsCalls.has("super") || selfTs.some((c) => tsCalls.has(c));
      if (!chained) missing.push(`super → super|${[...selfTs].join("|")}`);
      continue;
    }
    const raw = mapCall(rc);
    if (!raw || raw.length === 0) continue;
    const mapped = narrowPredicateCandidates(rc, raw, bodyRubyCalls, mapCall, conventions);
    if (!mapped.some(isPortedWithArgs)) continue;
    if (mapped.some((c) => availableTsCalls.has(c))) continue;
    // A NEGATED alias (`exclude? → includes`, `none? → every`) is matched
    // against the negated call-set: a bare `xs.includes(y)` where Rails wrote
    // `exclude?`, or a bare `xs.every(p)` where it wrote `none?`, is the
    // inverted condition and must not silence the ratchet. The marker covers a
    // `!` on the call or inside its callback, so the de-Morgan port
    // `every((t) => !t.isDirty())` still counts (see NEGATED_ALIASES).
    const aliasMatched = aliasCall(rc).some((c) =>
      requiresNegatedAlias(rc, c) ? availableNegatedTsCalls.has(c) : availableTsCalls.has(c),
    );
    if (aliasMatched) continue;
    missing.push(`${rc} → ${mapped.join("|")}`);
  }
  return missing;
}

/**
 * The predicates a Ruby body calls on itself (`if using_node?`) that the TS body
 * neither calls nor reads, in {@link significantMissingCalls}'s row format. That
 * check skips a port taking no arguments, as Ruby's attribute readers do, and a
 * guard dropped with it changes what the method does.
 *
 * Only a predicate `isDefined` answers for, one the package's Ruby spells with a
 * `def`: an attribute query (`batch_id?`) is generated and has no port to call.
 * One called only on a receiver (`receivers`) names a method of a class this
 * comparison cannot see. {@link suppressedCallClaims} takes no name from these, since a
 * property read (`this.isUtc`) and a sibling's call (`isUtc(value)`) are one name
 * in `tsCalls`.
 */
export function missingSelfPredicates(
  rubyName: string,
  rubyCalls: readonly string[],
  tsCalls: ReadonlySet<string>,
  receivers: Record<string, readonly string[]> | undefined,
  isDefined: (rubyCall: string) => boolean,
  isPorted: (tsName: string) => boolean,
  mapCall: (rubyCall: string) => string[] | null,
  significant: { has(value: string): boolean } = SIGNIFICANT_CALLS,
  conventions: Conventions = TRAILS_CONVENTIONS,
): string[] {
  return rubyCalls.flatMap((rc) => {
    if (!rc.endsWith("?") || rc === rubyName || !significant.has(rc) || !isDefined(rc)) return [];
    const kinds =
      receivers !== undefined && Object.hasOwn(receivers, rc) ? receivers[rc] : ["self"];
    if (!kinds.includes("self")) return [];
    const mapped = narrowPredicateCandidates(
      rc,
      mapCall(rc) ?? [],
      rubyCalls,
      mapCall,
      conventions,
    );
    if (!mapped.some(isPorted) || mapped.some((c) => tsCalls.has(c))) return [];
    return [`${rc} → ${mapped.join("|")}`];
  });
}

/**
 * The TS names that TWO OR MORE of a body's Ruby calls could be ported as, so
 * no position in the TS sequence can be attributed to either of them (RFC 0084
 * `extractor-predicate-and-closure-order-artifacts`).
 *
 * The class is a predicate and its plain sibling in one body:
 * `define_autosave_validation_callbacks` calls `reflection.validate?`
 * (autosave_association.rb:221) and then `validate validation_method` (:231),
 * and trails spells the first `reflection.validate` — so the TS name `validate`
 * occurs twice with two different meanings, and `callSeq` (deduplicated at
 * first occurrence, like Ruby's `calls.uniq`) keeps only the predicate's
 * position. Charging the plain call with that position reported an inversion
 * against a body whose order matches Rails.
 *
 * Wired into the ORDER comparison ONLY, and the asymmetry with the membership
 * check is the semantics of the two, not an oversight. A position is one
 * indivisible fact that has to be attributed to exactly one call, so an
 * ambiguous name carries no usable position. Membership is a SET comparison on
 * both sides — Ruby's `calls.uniq` against the TS `Set` — and neither side
 * records multiplicity, so it cannot demand that two Ruby calls be satisfied by
 * two distinct TS names even in principle: a body calling one method twice is
 * already indistinguishable from one calling it once. Narrowing there would
 * only manufacture rows for a demand the artifact cannot express.
 */
export function ambiguousTsNames(
  rubyCalls: readonly string[],
  mapCall: (rubyCall: string) => string[] | null = (rubyCall) =>
    rubyMethodToTs(rubyCall, undefined, undefined, conventions),
  conventions: Conventions = TRAILS_CONVENTIONS,
): Set<string> {
  const owners = new Map<string, Set<string>>();
  for (const rc of new Set(rubyCalls)) {
    for (const c of mapCall(rc) ?? []) {
      (owners.get(c) ?? owners.set(c, new Set()).get(c)!).add(rc);
    }
  }
  return new Set([...owners].filter(([, rcs]) => rcs.size > 1).map(([c]) => c));
}

/**
 * Marker prefix on an ORDER-only call-parity flag (RFC 0084). The baseline keys
 * on the text left of the arrow (`callOf`), so the prefix is what makes an
 * order-only row distinguishable from a dropped-call row in the exclude tree
 * and in review, and greppable as a class.
 */
export const ORDER_PREFIX = "order:";

/**
 * Order-only divergence between a Ruby body and its matched TS body: both make
 * the same significant calls, but not in the same sequence. A set diff cannot
 * see this, and CLAUDE.md's "same branches, in the same order, with the same
 * guards and early returns" makes it a fidelity requirement — the shape is a
 * matched / reordered / divergent split over the ratchet's whole population.
 *
 * Only calls that pass the same gates as {@link significantMissingCalls} AND are
 * present in the TS body count: a dropped call is that check's finding, not
 * this one's, so the two never double-report the same divergence. `super` is
 * excluded for the same reason it is not significant — the mixin port
 * structurally drops or respells it, so its position says nothing.
 *
 * `tsCalls` must be the body's OWN source-ordered call sequence
 * (`MethodInfo.callSeq`), never the delegation/helper-union set: a wrapper
 * resolving in place of the implementation has no meaningful order of its own,
 * which is the `resolvePortFn` cross-file-fallback false-positive class the
 * codegen scorer hit on `relation.rb::computeCacheKey`.
 *
 * Compared over a SINGLE candidate declaration's sequence only — two
 * declarations under one name have no combined order — and the `rubyCalls` /
 * `tsCalls` sequences must both be deduplicated at first occurrence, since a
 * name's position is its first one.
 *
 * Both sequences are recorded in EVALUATION order by the extractors
 * (extract-ruby-api.rb#walk_call_in_order, extract-ts-api.ts#collectCalls):
 * a call's arguments come before the call itself, so a body that hoists a
 * nested argument into a local — which an `await` forces on the TS side —
 * reads as the same sequence as the nested spelling, and only a real
 * reordering flags here.
 *
 * At most one flag per body, naming the first inversion — `order:b,a → a,b`
 * reads "TS calls b before a; Rails calls a before b" — so the row is a stable
 * baseline key rather than a whole-sequence string that churns on every edit.
 *
 * A TS name that carries no position for the call under test is skipped here;
 * the membership check still sees it. Two causes, settled in ONE filter — the
 * union computed below — rather than two overlapping ones:
 *   - two of the body's Ruby calls could both be ported as it, so no position
 *     can be attributed to either ({@link ambiguousTsNames});
 *   - one of the body's Ruby calls is SUPPRESSED by the ported-with-args gate
 *     and the name is the spelling it ports ({@link suppressedCallClaims}), so
 *     the position belongs to a call this check never reaches. That is the
 *     same indivisible-position fact as an ambiguous name, arriving by a
 *     different route: the second owner is invisible to the gate rather than
 *     visible-and-tied (RFC 0106 Open Question 1). `significantMissingCalls`
 *     honours the same claims by withholding them from `tsCalls`.
 *
 * `bodyRubyCalls` is the body's call list BEFORE `dropWeakCalls` — the
 * disambiguation above is about what the Ruby body NAMES, and a call the weak
 * filter drops (an inert receiver, `reflection.validate?`) still names a TS
 * spelling that another call would otherwise be credited with.
 *
 * `rubyStringEval` says the Ruby body hands `module_eval` / `class_eval` a
 * String: the TS calls the extractor marked with {@link EVAL_CALLBACK_PREFIX}
 * then have no Ruby position and are dropped; otherwise they are positioned
 * where they were made, as the block form is.
 */
const NATIVE_SPREAD = `${NATIVE_FORM_PREFIX}spread`;

export function reorderedCalls(
  rubyName: string,
  rubyCalls: readonly string[],
  tsCalls: readonly string[],
  isPortedWithArgs: (tsName: string) => boolean,
  mapCall: (rubyCall: string) => string[] | null = (rubyCall) =>
    rubyMethodToTs(rubyCall, undefined, undefined, conventions),
  significant: { has(value: string): boolean } = SIGNIFICANT_CALLS,
  bodyRubyCalls: readonly string[] = rubyCalls,
  aliasCall: (rubyCall: string) => string[] = jsEnumerableAliases,
  rubyStringEval = false,
  conventions: Conventions = TRAILS_CONVENTIONS,
): string[] {
  tsCalls = resolveEvalCallbackCalls(tsCalls, rubyStringEval);
  const unpositioned = new Set([
    ...ambiguousTsNames(bodyRubyCalls, mapCall, conventions),
    ...suppressedCallClaims(
      bodyRubyCalls.filter((rc) => rc !== rubyName),
      new Set(tsCalls),
      isPortedWithArgs,
      mapCall,
      significant,
      aliasCall,
      conventions,
    ),
  ]);
  const rubySeq: string[] = [];
  for (const rc of rubyCalls) {
    if (rc === rubyName) continue;
    if (rc === "super") continue;
    if (!significant.has(rc)) continue;
    const raw = mapCall(rc);
    if (!raw || raw.length === 0) continue;
    const mapped = narrowPredicateCandidates(rc, raw, bodyRubyCalls, mapCall, conventions);
    if (!mapped.some(isPortedWithArgs)) continue;
    const hit = mapped.find((c) => tsCalls.includes(c) && !unpositioned.has(c));
    if (hit === undefined) continue;
    if (rubySeq.includes(hit)) continue;
    rubySeq.push(hit);
  }
  if (rubySeq.length < 2) return [];
  const reordered = (at: (name: string) => number): string | undefined => {
    for (const [i, name] of rubySeq.entries()) {
      for (const later of rubySeq.slice(i + 1)) {
        if (at(later) < at(name)) return `${ORDER_PREFIX}${later},${name} → ${name},${later}`;
      }
    }
    return undefined;
  };
  const flagged = reordered((name) => tsCalls.indexOf(name));
  if (flagged === undefined) return [];
  const spreadAt = tsCalls.indexOf(NATIVE_SPREAD);
  if (rubyCalls.includes("merge") && spreadAt !== -1 && spreadAt < tsCalls.indexOf("merge")) {
    if (reordered((name) => (name === "merge" ? spreadAt : tsCalls.indexOf(name))) === undefined)
      return [];
  }
  return [flagged];
}

function resolveEvalCallbackCalls(tsCalls: readonly string[], drop: boolean): string[] {
  const resolved = new Set<string>();
  for (const c of tsCalls) {
    if (!c.startsWith(EVAL_CALLBACK_PREFIX)) resolved.add(c);
    else if (!drop) resolved.add(c.slice(EVAL_CALLBACK_PREFIX.length));
  }
  return [...resolved];
}

/**
 * The signature populations `resolvePortedWithArgsSigs` reads, plus the
 * option-key side-map recorded from the same members.
 */
export interface TsPortedWithArgsMaps {
  /**
   * Every signature seen for a TS name, from THIS package only — no dep
   * packages. Arity's pool is package-wide (see `tsParamsByName` in main); this gate's
   * must not be widened back to match it.
   */
  paramsByNameInPkg: Map<string, ParamInfo[][]>;
  /**
   * Per-(file, name) counterpart, package-only: relative paths collide across
   * packages (`attribute-methods.ts` exists in both activemodel and
   * activerecord), so a same-file map that also held dep-package files would
   * still let a dep signature open the gate. Feeds the ported-with-args gate
   * and the literal-default check.
   */
  paramsByFileNameInPkg: Map<string, Map<string, ParamInfo[][]>>;
  /**
   * The same signatures keyed by DECLARING CLASS too (`<owner>#<name>`), for
   * the parameter-NAME check alone: a file-scoped pool lets two sibling classes
   * lend each other a signature (`OutputBuffer#capture(*args)`, buffers.rb:72,
   * scored against `StreamingBuffer#capture`, buffers.rb:126).
   */
  paramsByFileOwnerNameInPkg: Map<string, Map<string, ParamInfo[][]>>;
  /**
   * Signature objects (by identity) belonging to a `set` accessor. A Ruby
   * writer is its own method (`where_clause=`) but conventions.ts maps it onto
   * the bare camel name, so a get/set pair pools two signatures under one name.
   * The ported-with-args gate must not read the writer's parameter as proof
   * that the READER — the method a Ruby `where_clause` CALL maps to — takes
   * arguments; that is what made adding a writer Rails already has surface call
   * mismatches on bodies nobody touched. Arity keeps the signature; only this
   * gate subtracts it. See MethodInfo.writer.
   */
  writerSigs: Set<readonly ParamInfo[]>;
  /**
   * Per-(file, name) resolved options-object keys (null = uncheckable),
   * package-only for the same collision reason as `paramsByFileNameInPkg`.
   * Scoped per-FILE — unlike arity's global pool — so a sibling adapter's
   * same-named method (e.g. PostgreSQL `createDatabase`) can't lend its keys to
   * a different adapter's Ruby method and manufacture a cross-adapter
   * `missingInTs` artifact (`create_database :charset`). The mixin
   * re-export/real-type split is preserved because the option-key check runs
   * against the file the method actually MATCHED in.
   */
  optionKeysByFileName: Map<string, Map<string, (string[] | null)[]>>;
  optionReadsByFileName: Map<string, Map<string, string[][]>>;
  /**
   * The same two keyed by DECLARING CLASS too (`<owner>#<name>`), so a pair is
   * compared against its own class's member: unioned per file, `A#foo`'s
   * missing key is masked by a sibling `B#foo` declaring it
   * (schema_definitions.rb's three `defined_for?`). See {@link optionKeyPair}.
   */
  optionKeysByFileOwnerName: Map<string, Map<string, (string[] | null)[]>>;
  optionReadsByFileOwnerName: Map<string, Map<string, string[][]>>;
}

export function newTsPortedWithArgsMaps(): TsPortedWithArgsMaps {
  return {
    paramsByNameInPkg: new Map(),
    paramsByFileNameInPkg: new Map(),
    paramsByFileOwnerNameInPkg: new Map(),
    writerSigs: new Set(),
    optionKeysByFileName: new Map(),
    optionReadsByFileName: new Map(),
    optionKeysByFileOwnerName: new Map(),
    optionReadsByFileOwnerName: new Map(),
  };
}

/**
 * Record one package-scoped TS member into the ported-with-args populations.
 *
 * The `isTestHelperFile` guard lives HERE, with the population it protects: a
 * test helper standing in for a Ruby method must not open the calls gate for a
 * body that never calls it (see config.ts#isTestHelperFile). Held on `main()`'s
 * owner-map block instead — where a revert probe once put it — every gate, every
 * `packages/parity/lib/api-compare/` test and the `call-mismatches.json` artifact itself
 * stay byte-identical, which is why this half is exported and pinned by a test
 * rather than left as a closure over `main()`'s locals.
 */
export function recordTsPortedWithArgs(
  maps: TsPortedWithArgsMaps,
  m: MethodInfo,
  file: string,
  owner: string,
): void {
  if (isTestHelperFile(file)) return;
  if (m.declaredIn?.startsWith("../")) return;
  const pkgSigs = maps.paramsByNameInPkg.get(m.name) ?? [];
  pkgSigs.push(m.params);
  maps.paramsByNameInPkg.set(m.name, pkgSigs);
  const pkgByName = maps.paramsByFileNameInPkg.get(file) ?? new Map<string, ParamInfo[][]>();
  pkgByName.set(m.name, [...(pkgByName.get(m.name) ?? []), m.params]);
  maps.paramsByFileNameInPkg.set(file, pkgByName);
  const pkgByOwnerName =
    maps.paramsByFileOwnerNameInPkg.get(file) ?? new Map<string, ParamInfo[][]>();
  const ownerKey = `${owner}#${m.name}`;
  pkgByOwnerName.set(ownerKey, [...(pkgByOwnerName.get(ownerKey) ?? []), m.params]);
  maps.paramsByFileOwnerNameInPkg.set(file, pkgByOwnerName);
  if (m.writer) maps.writerSigs.add(m.params);
  if (m.optionKeys !== undefined) {
    const optionKeys = m.optionKeys;
    for (const [byFile, key] of [
      [maps.optionKeysByFileName, m.name],
      [maps.optionKeysByFileOwnerName, ownerKey],
    ] as const) {
      const byName = byFile.get(file) ?? new Map<string, (string[] | null)[]>();
      byName.set(key, [...(byName.get(key) ?? []), optionKeys]);
      byFile.set(file, byName);
    }
  }
  if (m.optionReads !== undefined) {
    const optionReads = m.optionReads;
    for (const [byFile, key] of [
      [maps.optionReadsByFileName, m.name],
      [maps.optionReadsByFileOwnerName, ownerKey],
    ] as const) {
      const byName = byFile.get(file) ?? new Map<string, string[][]>();
      byName.set(key, [...(byName.get(key) ?? []), optionReads]);
      byFile.set(file, byName);
    }
  }
}

/** One Ruby body's option keys and the params that filter them. */
export interface RubyOptionKeys {
  keys: string[];
  params: ParamInfo[];
}

/**
 * The two sides the option-key check compares for one matched pair.
 *
 * Paired by (owner, name) wherever the TS file carries a checkable options type
 * on the member of the Ruby owner's class: both sides then come from that one
 * class, since a union on EITHER side masks a finding — a sibling's TS type
 * hides a `missingInTs`, a sibling's Ruby body an `extraInTs`. Where it does
 * not (a mixin's `static x = x` re-export holds no options type), both sides
 * fall back to the per-name union, together, as keying one side alone would
 * manufacture rows. The Ruby owner is keyed by seat too ({@link rubyBodyKey}),
 * so `GlobalID::Locator.locate` and `#locate` stay apart, and a reopened class's
 * bodies merge. `owned` says which arm was taken. `undefined` when the chosen
 * Ruby side read no keys.
 */
export function optionKeyPair(
  rubyName: string,
  tsName: string,
  tsFile: string,
  rubyModule: string,
  level: OwnerSeat,
  ruby: { byName: Map<string, RubyOptionKeys>; byOwnerName: Map<string, RubyOptionKeys> },
  maps: TsPortedWithArgsMaps,
):
  | { ruby: RubyOptionKeys; candidates: (string[] | null)[]; reads: string[][]; owned: boolean }
  | undefined {
  const tsOwnerKey = `${rubyModule.split("::").at(-1) ?? rubyModule}#${tsName}`;
  const ownerCandidates = maps.optionKeysByFileOwnerName.get(tsFile)?.get(tsOwnerKey);
  if (ownerCandidates?.some((c) => c !== null)) {
    const rubyOwned = ruby.byOwnerName.get(rubyBodyKey(rubyModule, level, rubyName));
    if (rubyOwned === undefined) return undefined;
    return {
      owned: true,
      ruby: rubyOwned,
      candidates: ownerCandidates,
      reads: maps.optionReadsByFileOwnerName.get(tsFile)?.get(tsOwnerKey) ?? [],
    };
  }
  const rubyUnion = ruby.byName.get(rubyName);
  if (rubyUnion === undefined) return undefined;
  return {
    owned: false,
    ruby: rubyUnion,
    candidates: maps.optionKeysByFileName.get(tsFile)?.get(tsName) ?? [],
    reads: maps.optionReadsByFileName.get(tsFile)?.get(tsName) ?? [],
  };
}

/**
 * Signature candidates the ported-with-args gate (gate 2 above) resolves a
 * mapped TS name against: the same file's signatures when that file defines the
 * name, else the ones from the SAME PACKAGE only.
 *
 * It used to consult a pool built package + dependency wide, which made the
 * gate effectively global: one same-named method taking a parameter ANYWHERE in
 * the package or its deps opened the gate in every file, so porting a single
 * widely-called method (`Relation#first`) tripped unrelated bodies (arel's
 * `first`) at once. Arity's pool stays global on purpose — mixin re-export
 * bindings hide the real signature in another file — but this gate must not be
 * widened back to match it.
 *
 * Both scopes are asked for the Rails-private `_` spelling of the name too, and
 * only after the name's own spelling has come up empty there (RFC 0126). trails
 * ports a Rails private method as `_foo` — the convention
 * `packages/parity/eslint/rails-private-methods.json` is generated from, and the one
 * conventions.ts#rubyMethodToTs already offers as a call CANDIDATE — so without
 * it a file's own `_query` is invisible here and the package pool's unrelated
 * `query` answers in its place, which is the same-file preference above being
 * defeated by a prefix. A name that already carries the prefix is never
 * stripped, so a Ruby `_foo` resolves against the TS `_foo` alone.
 */
export function resolvePortedWithArgsSigs(
  byFileName: ReadonlyMap<string, ReadonlyMap<string, ParamInfo[][]>>,
  byNameInPkg: ReadonlyMap<string, ParamInfo[][]>,
  tsFile: string,
  name: string,
  writerSigs: ReadonlySet<readonly ParamInfo[]> = new Set(),
): ParamInfo[][] {
  const readers = (sigs: ParamInfo[][]): ParamInfo[][] => sigs.filter((s) => !writerSigs.has(s));
  const spellings = name.startsWith("_") ? [name] : [name, `_${name}`];
  for (const n of spellings) {
    const sameFile = byFileName.get(tsFile)?.get(n);
    if (sameFile && sameFile.length > 0) return readers(sameFile);
  }
  for (const n of spellings) {
    const inPkg = byNameInPkg.get(n);
    if (inPkg && inPkg.length > 0) return readers(inPkg);
  }
  return [];
}

/**
 * Largest own-call-set a TS body may have and still read as a pure delegating
 * wrapper: the self-named delegate call, the receiver accessor that produces the
 * delegate, and at most one guard/bookkeeping call (`clearDataSourceCacheBang`,
 * an `await`ed version probe). Above that the body is doing real work of its own,
 * so its omissions are its own.
 */
const DELEGATION_MAX_CALLS = 3;

/**
 * Whether a matched TS body is a pure delegating wrapper — `return
 * this.pgSchemaStatements().indexes(tableName)` — rather than the port itself.
 *
 * This exists because of how Ruby `include` attribution lands in the gate.
 * A Rails module mixed into a class (`PostgreSQL::SchemaStatements` into
 * `PostgreSQLAdapter`) has its methods attributed to the INCLUDING class's file
 * (postgresql_adapter.rb), so the gate name-matches them against
 * postgresql-adapter.ts. But trails ports those bodies into a sibling collaborator
 * (postgresql/schema-statements-class.ts) whose filename has no Rails counterpart,
 * so it is never itself paired; the adapter only keeps a one-line delegation. The
 * gate was therefore charging the wrapper with the whole mixin's Rails call set —
 * a pure attribution artifact, and the bulk of the +353 entries #5334's include
 * resolution added to the baseline.
 *
 * The extractor records call NAMES only, no body structure, so the wrapper shape
 * is inferred from the call-set: it contains the method's OWN name (the delegate
 * call) and is no larger than DELEGATION_MAX_CALLS. A self-recursive body can
 * also match, which is harmless — unioning its own calls into its own call-set
 * is a no-op.
 */
export function isDelegatingWrapper(tsName: string, tsCalls: Set<string>): boolean {
  return tsCalls.has(tsName) && tsCalls.size <= DELEGATION_MAX_CALLS;
}

/**
 * How many hops of same-file helper extraction the TS call-set follows
 * (`indexes` → `buildIndexRows` → `indexRowToDefinition`). Three covers the
 * extraction depth ports actually use — a body, the helper it factors out, and
 * that helper's own leaf helper — without letting a whole file's call graph
 * collapse into one call-set, which would silence real omissions in large files.
 *
 * It counts hops of RESOLVABLE same-file names, so the call-set reaches one
 * level further than the name count suggests: the third helper's own calls are
 * unioned in (they are its call-set), they are just not walked through. Depth 3
 * therefore admits `indexRowToDefinition`'s `columnNamesFromColumnNumbers`, and
 * stops before that leaf's callees.
 *
 * Three is deliberate, not the largest defensible value. Sweeping this constant
 * over the whole artifact (RFC 0083) shows the closure saturating at depth
 * 8: 3693 rows at 0, 3332 at 1, 3276 at 2, 3251 at 3, 3243 at 4, 3236 at 5 and
 * 6, 3230 at 8, and 12 and 40 identical to 8. The mean effective call-set per
 * body saturates on the same schedule — 2.35 (depth 0) → 6.77 (depth 3) → 9.00
 * (depth 8) → 9.05 (depth 12 = depth 40). Absolute row counts drift with the
 * ported surface; the fixed point does not.
 *
 * Moving 3 → 8 was evaluated and REJECTED. It is sound in the way the
 * DELEGATION_MAX_CALLS cap is not — the closure never leaves the file, so it
 * cannot credit a sibling adapter with a delegate's work — but it silences
 * about 15 keys (~0.5%) and adds none, and most of those are omissions worth
 * keeping: `relation.ts`'s `to_sql` and `exec_main_query` missing
 * `apply_join_dependency`, its `update_all` / `delete_all` / `ids` missing
 * `arel_columns`, its `exec_queries` missing `preload_associations`, plus
 * `migration.ts#migrate` missing `with_connection`. Those sit in files large
 * enough (`relation.ts` alone carries ~420 rows) that a helper several hops
 * away discharging the call is precisely the case the cap exists to catch.
 * Depth 3 is where extraction-shaped false positives are already gone but a
 * body is still held to the calls it makes.
 */
export const SAME_FILE_CLOSURE_DEPTH = 3;

/**
 * Call names the extractor synthesizes from a syntactic form instead of reading
 * them off a named callee, so a same-file member carrying the name is NOT what
 * the body called and must not be walked into.
 *
 * `new Requested({...})` records the call as `constructor` — the name every
 * class in the file declares, whichever class was constructed. Resolving it in
 * the same-file closure unions an unrelated constructor's call-set (and, three
 * hops out, everything that constructor reaches) into this body's effective
 * calls, so editing that constructor changes THIS body's `missing` set with its
 * own body byte-identical: `lookup_context.rb`'s `detail_args_for_any` stopped
 * flagging `details_cache_key` because `LookupContext`'s constructor was edited
 * to reach `detailsKey` (RFC 0025
 * `extractor-missing-set-perturbed-by-unrelated-edits`).
 *
 * `length` used to be listed here for the same reason from the other end — an
 * `xs.length` read bridged 29 relation.ts bodies into `Relation#length` and, three
 * hops on, into `toArray`'s `withConnection` (`relation/delegation.rb:101`; RFC
 * 0107). It is gone because the FOREIGN_READ_PREFIX marker now covers it and
 * every other read off a non-`this` receiver, by receiver rather than by name:
 * removing the entry moves no row in the whole artifact, and keeping it would
 * silence a genuine call to a same-file helper that happens to be spelled
 * `length`.
 */
const SYNTHETIC_CALL_NAMES: ReadonlySet<string> = new Set(["constructor"]);

/**
 * {@link rubyCallToTs} for one body's call, given the receiver kinds its sites
 * had. In a file defining an instance `def new`, a `recv.new(...)` whose
 * receivers are never a constant may be that method — `@scope.new(...)`
 * (mapper.rb:1046) calls `Scope#new` (mapper.rb:2351), which a TS
 * `this._scope.new(...)` ports — so a TS `new` call answers it beside
 * `constructor`. `Klass.new` keeps expecting `constructor` alone.
 */
export function rubyCallToTsForReceivers(
  rc: string,
  pkg: string | undefined,
  receivers: Record<string, string[]> | undefined,
  fileDefinesInstanceNew: boolean,
  conventions: Conventions = TRAILS_CONVENTIONS,
): string[] | null {
  const mapped = rubyCallToTs(rc, pkg, conventions);
  const kinds = receivers?.[rc];
  if (rc !== "new" || !fileDefinesInstanceNew || kinds === undefined || kinds.includes("const")) {
    return mapped;
  }
  return [...(mapped ?? []), "new"];
}

/**
 * `significant` less the calls an instance body cannot make to a same-file
 * method defined only on the singleton: every site's receiver is an
 * expression, so `shift.split(":", 2)` (`thor/parser/arguments.rb:98`) is
 * `String#split`, not `Arguments.split` (`arguments.rb:8-17`).
 */
export function unreachableSingletonCallsDropped(
  significant: { has(value: string): boolean },
  level: OwnerSeat,
  receivers: Record<string, readonly string[]> | undefined,
  isSingletonOnly: (rc: string) => boolean,
): { has(value: string): boolean } {
  if (level !== "instance") return significant;
  return {
    has: (value) => {
      if (!significant.has(value)) return false;
      const kinds = receivers?.[value];
      if (kinds === undefined || kinds.length === 0 || kinds.some((k) => k !== "expr")) return true;
      return !isSingletonOnly(value);
    },
  };
}

/**
 * The same-file methods a TS body reaches transitively, up to `depth` hops.
 *
 * `sameFileCalls` resolves a method name to its call-set ONLY when that method
 * is defined in the same TS file as the body under comparison — that scoping is
 * what makes the closure sound (unlike the package-wide `delegateCalls` map,
 * which an unrelated same-named method can satisfy). `tsName` seeds the visited
 * set, so self-recursion and longer cycles terminate. Names in
 * SYNTHETIC_CALL_NAMES are never resolved or expanded.
 *
 * Neither are the names a body recorded ONLY off another object
 * (FOREIGN_READ_PREFIX) — read or invoked: `details.locale` and
 * `details.digest(x)` name members of `details`, not the same-file methods
 * `locale` / `digest`, so resolving one would union an unrelated
 * method's call-set — and everything it reaches — into a body that never
 * called it, making this body's `missing` set move when that method is edited
 * (RFC 0108; the constructor half of the same receiver-blindness is
 * SYNTHETIC_CALL_NAMES). `foreignReads` answers that population per OWNER —
 * the body itself is `tsName` — because a name foreign to this body may well
 * be a genuine `this.` call in the helper one hop out.
 */
export function reachedSameFileMethods(
  tsName: string,
  tsCalls: Iterable<string>,
  sameFileCalls: (name: string) => Iterable<string> | undefined,
  depth = SAME_FILE_CLOSURE_DEPTH,
  foreignReads: (owner: string) => Iterable<string> | undefined = () => undefined,
): Set<string> {
  const reached = new Set<string>();
  const visited = new Set<string>([tsName]);
  const foreignOf = new Map<string, Set<string>>();
  const foreign = (owner: string): Set<string> => {
    let set = foreignOf.get(owner);
    if (set === undefined) {
      set = new Set(foreignReads(owner) ?? []);
      foreignOf.set(owner, set);
    }
    return set;
  };
  let frontier: Array<[name: string, owner: string]> = [...tsCalls].map((n) => [n, tsName]);
  for (let hop = 0; hop < depth && frontier.length > 0; hop++) {
    const next: Array<[string, string]> = [];
    for (const [name, owner] of frontier) {
      if (SYNTHETIC_CALL_NAMES.has(name)) continue;
      if (foreign(owner).has(name)) continue;
      if (visited.has(name)) continue;
      visited.add(name);
      const calls = sameFileCalls(name);
      if (calls === undefined) continue; // not defined in this file
      reached.add(name);
      for (const c of calls) next.push([c, name]);
    }
    frontier = next;
  }
  return reached;
}

/**
 * The call-set `checkCalls` should actually hold a matched TS body to: its own,
 * plus the calls of every same-file helper it reaches (see
 * reachedSameFileMethods) — extracting a helper moves calls out of the body but
 * not out of the port, and charging the body for them is the most common false
 * positive the gate produces.
 *
 * On top of that, a delegating wrapper (see isDelegatingWrapper) also gets the
 * same-named DELEGATE's calls unioned in so the port gets compared instead of
 * the forwarder.
 *
 * The closure is name-based, not purpose-based: it holds a body to "some helper
 * I reach also calls X", so a helper that calls X for an UNRELATED reason
 * discharges the flag. That is the same imprecision `delegateCalls` carries,
 * at a smaller radius — bounded to one file and to calls the body actually
 * makes, which is what makes it worth trading for the extraction false
 * positives. The cost lands on rows a human had already investigated, so a
 * reseed prints every hand-reviewed row it drops (see droppedReviewed) instead
 * of letting one vanish into a 400-row diff.
 *
 * `delegateCalls` resolves a method name to every call made by that name anywhere
 * in the package (and its deps) — deliberately coarser than the per-(file, name)
 * scoping the primary population uses, so an unrelated same-named method can
 * satisfy a call. That imprecision is confined to bodies that
 * `isDelegatingWrapper` has already established contain no ported logic to hold to
 * account; the alternative is baselining a whole mixin's Rails call set against a
 * one-line `return`. It is transparency, not suppression: when the delegate ALSO
 * omits the Ruby call, the flag survives.
 */
export function effectiveTsCalls(
  tsName: string,
  tsCalls: Set<string>,
  delegateCalls: (name: string) => Iterable<string> | undefined,
  sameFileCalls: (name: string) => Iterable<string> | undefined = () => undefined,
  // Pass the closure in when the caller already computed it (checkCalls also
  // needs the reached names to union their NEGATED calls) — walking it twice
  // per matched pair is pure waste.
  reached: Set<string> = reachedSameFileMethods(tsName, tsCalls, sameFileCalls),
): Set<string> {
  const wrapper = isDelegatingWrapper(tsName, tsCalls);
  if (reached.size === 0 && !wrapper) return tsCalls;
  const merged = new Set(tsCalls);
  for (const name of reached) for (const c of sameFileCalls(name) ?? []) merged.add(c);
  if (wrapper) for (const c of delegateCalls(tsName) ?? []) merged.add(c);
  return merged;
}

const DETAIL_PACKAGES = new Set([
  "arel",
  "activemodel",
  "activerecord",
  "activesupport",
  "actiondispatch",
  "actioncontroller",
  "abstractcontroller",
  "actionpackversion",
  "actionview",
]);

// Files intentionally excluded from comparison live in unported-files/.

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface MethodResult {
  level?: OwnerSeat;
  rubyName: string;
  tsName: string;
  rubyModule: string;
}

interface MoveResult {
  tsName: string;
  rubyName: string;
  rubyModule: string;
  expectedFile: string;
  actualFile: string;
  inDefiningFile?: true;
}

interface FileResult {
  rubyFile: string;
  expectedTsFile: string;
  tsFileExists: boolean;
  /**
   * If set, the expected TS file does not exist but methods cluster at
   * this sibling path (cross-file misplacement detection). Reported with
   * a `↦` marker and counted in the package's `misplacedFiles` tally.
   */
  misplacedAt?: string;
  matched: number;
  missing: number;
  total: number;
  missingMethods: MethodResult[];
  /**
   * The subset of `missingMethods` whose TS name IS declared in this file, but
   * only as a bodyless signature — see `declarationOnlyInFile`.
   */
  declarationOnly: MethodResult[];
  /** Owners of a matched name that lack it themselves (`ownerLacksPort`); in no total. */
  unportedOwners: Omit<MethodResult, "tsName">[];
  moves: MoveResult[];
}

interface PackageResult {
  package: string;
  totalMethods: number;
  matched: number;
  missing: number;
  percent: number;
  totalFiles: number;
  filesExist: number;
  misplacedFiles: number;
  excludedFiles: string[];
  files: FileResult[];
  inheritance: InheritanceResult;
  /** Inheritance edges the walk followed to NOTHING — see `output/ambiguous-parents.json`. */
  ambiguousParents: number;
  arity: ArityResult;
  paramNames: ParamNameResult;
  blockParams: { compared: number; mismatches: BlockParamMismatch[] };
  optionKeys: OptionKeyResult;
  /** Report-only (RFC 0156): predicates matched by a non-boolean getter or property. */
  predicateKindMismatches: PredicateKindMismatch[];
  /** Name-matched pairs whose Ruby side is a predicate — the denominator of `predicateKindMismatches` (RFC 0222). */
  predicatesCompared: number;
  /** Report-only (RFC 0156): where Rails' definitions went — see `rubyDefinitionBreakdown`. */
  denominator: DenominatorBreakdown;
  literals: LiteralResult;
  calls: CallResult;
  callArgs: CallArgsResult;
  bodyHashes: BodyHashRecord[];
}

// Source-hash pinning (RFC 0025): the current normalized Ruby body digest for
// one name-matched (Ruby, TS) pair. Keyed by (package, rubyFile, rubyName) —
// the same identity the pin manifest (packages/<pkg>/parity/body-pins.json) uses. Written to
// output/body-hashes.json; lint-body-pins.ts diffs the committed pins against
// it to report upstream body drift. Advisory — never affects the parity %.
interface BodyHashRecord {
  rubyFile: string;
  rubyName: string;
  tsFile: string;
  tsName: string;
  digest: string;
}

interface CallResult {
  compared: number;
  mismatched: number;
  mismatches: CallMismatch[];
  staleTags: StaleCallTag[];
  uncomparedTags: StaleCallTag[];
  suppressed: SuppressedCall[];
  skeletons: CallSkeleton[];
  /** `@inventedArm` tags on a declaration no skeleton row was written for. */
  uncomparedArmTags: StaleCallTag[];
  uncomparedRaiseTags: StaleCallTag[];
  unpairedWriters: UnpairedWriter[];
}

/** A Ruby `x=` with a body, matched to a `set x` accessor it could not be
 *  compared with, and why. */
export interface UnpairedWriter {
  rubyFile: string;
  rubyName: string;
  rubyModule: string;
  tsFile: string;
  tsName: string;
  reason: string;
}

/** The refusals no skeleton answers: one Ruby writer is tried once per owner
 *  declaring it, and a pair made for any of them compares the accessor. */
export function unpairedWriters(
  refused: readonly UnpairedWriter[],
  skeletons: readonly CallSkeleton[],
): UnpairedWriter[] {
  const key = (r: { rubyFile: string; rubyName: string; tsFile: string; tsName: string }) =>
    [r.rubyFile, r.rubyName, r.tsFile, r.tsName].join("\0");
  const paired = new Set(skeletons.map(key));
  const seen = new Set<string>();
  return refused.filter((r) => {
    if (paired.has(key(r)) || seen.has(key(r))) return false;
    seen.add(key(r));
    return true;
  });
}

/**
 * The ordered control + call skeleton of one name-matched (Ruby, TS) pair, both
 * sides run through {@link foldSkeletonTokens} and otherwise UNCOLLAPSED — no
 * `effectiveTsCalls` delegation union, no
 * `includeGraphCalls` merge, no dedup. Those are set operations by
 * construction, and a sequence needs its own merge rule; RFC 0113 decided it
 * (`report-arms.ts:ArmVerdict`, which carries why the two rejected options
 * were rejected): project each stream onto its CONTROL tokens — if / loop /
 * try / rescue / throw — take the multiset difference for a `count` verdict, and let
 * the projection's order decide only when the multisets agree. Both unions
 * above stay out of this artifact deliberately: the rule reads the reaches only
 * to discard them, so carrying the body's own stream and nothing else remains
 * the honest shape. Recorded for every compared pair, not just the flagged
 * ones: this is the population the arms report reads, not a mismatch list.
 * Signal only (RFC 0084) — written to its own output/call-skeletons.json, so
 * call-mismatches.json and its ratchet read exactly what they read before, and
 * nothing gates on it yet.
 */
export interface CallSkeleton {
  rubyFile: string;
  rubyName: string;
  /** The Ruby class/module the `def` sits in, and the seat it is defined on. */
  rubyOwner?: string;
  rubySeat?: OwnerSeat;
  tsFile: string;
  tsName: string;
  /** See `CallMismatch.tsWriter`. */
  tsWriter?: true;
  /** The TS class the pair resolved to; `""` is a top-level function. */
  tsOwner?: string;
  ruby: string[];
  ts: string[];
  /** The SAME-FILE methods this pair's own `ref:` reaches resolve to, folded
   *  like the two streams above, one entry per reached name — the splice input
   *  `report-arms.ts#spliceHelperSkeletons` reads (RFC 0113). Recorded here
   *  rather than resolved in the report because the resolution is compare.ts'
   *  own: exactly the per-(file, name) scoping `effectiveTsCalls` unions a call
   *  set over, so the arms report forgives an extracted helper on the same
   *  terms and no wider. Absent when nothing resolves. */
  rubyHelpers?: Record<string, string[]>;
  tsHelpers?: Record<string, string[]>;
  /** The TS declaration's `@inventedArm` receipts, sorted. */
  inventedArms?: string[];
  /** The TS declaration's `@missingRailsRaise` receipts, sorted. */
  missingRailsRaises?: string[];
  /** The `file:line` of the declaration those two kinds of receipt are written on: `tsOwner`
   *  differs between the pairs of one top-level function. */
  receiptSite?: string;
}

/**
 * The folded skeletons of the same-file methods `skeleton`'s `ref:` reaches
 * resolve to, excluding the body's own name so a self-recursive call cannot
 * splice a body into itself — unless `ownNameDelegate` names a SECOND
 * declaration of that name in the same file (a method delegating to a
 * same-named top-level function, `has-many-through-association.ts`'s
 * `markOccurrence`), which is a helper reach rather than recursion. One hop
 * only: the entries are recorded as their authors wrote them, so a helper's
 * own reaches stay reaches and the splice cannot walk a mutual-recursion
 * cycle.
 *
 * Accumulated in a Map, because a reach is a method name and `ref:constructor`
 * / `ref:toString` would read as already-present against a plain object's
 * prototype; `report-arms.ts#spliceHelperSkeletons` reads the record back with
 * the matching own-property test.
 */
export function sameFileHelperSkeletons(
  ownName: string,
  skeleton: readonly string[],
  resolve: (name: string) => string[] | undefined,
  side: SkeletonSide = "ruby",
  ownNameDelegate?: readonly string[],
): Record<string, string[]> | undefined {
  const helpers = new Map<string, string[]>();
  for (const token of skeleton) {
    if (!token.startsWith("ref:")) continue;
    const name = token.slice("ref:".length);
    if (helpers.has(name)) continue;
    if (name === ownName) {
      if (ownNameDelegate !== undefined) {
        helpers.set(name, foldSkeletonTokens(ownNameDelegate, side));
      }
      continue;
    }
    const resolved = resolve(name);
    if (resolved !== undefined) helpers.set(name, foldSkeletonTokens(resolved, side));
  }
  return helpers.size === 0 ? undefined : Object.fromEntries(helpers);
}

/** A flag a `@missingRailsCall` tag suppressed. Reported in the artifact
 *  because the mismatch list no longer carries it and `parity:api:build` reconciles
 *  tags against that list: without this, the next parity:api:build run would read the
 *  call as satisfied, drop the tag it just honoured, and hand the flag straight
 *  back to the ratchet. */
export interface SuppressedCall {
  tsFile: string;
  rubyName: string;
  tsName: string;
  /** See `CallMismatch.tsClass`. */
  tsClass?: string;
  /** See `CallMismatch.tsDeclFile`. */
  tsDeclFile?: string;
  /** See `CallMismatch.tsWriter`. */
  tsWriter?: true;
  call: string;
  /** The tag's reason, carried so the report can group the receipts by the
   *  permanence claim it opens with (RFC 0099). `""` when the artifact the
   *  entry was read from predates the reasons. */
  reason?: string;
}

/** The separator {@link callTagKey} joins on, shared with the readers that take
 *  a key apart — a character no TS file path, class or method name contains. */
const TAG_KEY_SEP = "\u0000";

/** Identity of the declaration a `@missingRailsCall` tag is written on. Keyed
 *  by (tsFile, tsClass, tsName), so a tag justifies the deviation for exactly
 *  the method that carries it — never for a same-named method in another file,
 *  and never for a sibling class's method in the SAME file (`NullPool#checkout`
 *  next to `ConnectionPool#checkout`). `tsClass` is `""` for a top-level
 *  function and `"*"` when the owning class could not be resolved. */
export function callTagKey(tsFile: string, tsClass: string, tsName: string): string {
  return [tsFile, tsClass, tsName].join(TAG_KEY_SEP);
}

/**
 * The TS class that owns `tsName` in the file a pair matched, given every
 * class in that file declaring the name and the Ruby entity the pair came
 * from. One declaration needs no disambiguation; several are resolved in the
 * steps below, each of which must name exactly ONE owner or fall through — an
 * unresolved (`undefined`) result records nothing rather than pairing wrongly
 * (see ambiguousTsOwner):
 *
 *  1. the Ruby class's own short name
 *     (`ActiveRecord::ConnectionAdapters::NullPool` → `NullPool`), which the
 *     naming rules make the TS class name too;
 *  2. the include graph: Ruby flattens a mixin's methods onto the INCLUDING
 *     class, so the Ruby module never names the TS owner — `FinderMethods#first`
 *     lands in relation.ts, whose `Relation` records `extends: ["FinderMethods"]`
 *     and whose sibling `ExplainProxy` does not (`hosts`, see includeGraphHosts);
 *  3. the SEAT (`OwnerSeat`), for the file that ports both halves of one name:
 *     persistence.ts spells `Persistence::ClassMethods#_update_record`
 *     (persistence.rb:687-692) as the free export and the instance half
 *     (`:900-916`) as `InstanceMethods`, so the class seat is the one owner
 *     that is not the instance seat.
 *
 * Step 3 runs only where the RUBY file poses a seat question — the same name on
 * both the singleton and the instance half. Where every Ruby owner sits on one
 * seat the several TS declarations are not the two halves of anything, and
 * picking one by seat is the mispairing this resolution exists to avoid:
 * time-ext.ts's single `toTime` body answers `Time#to_time`, `Date#to_time` and
 * `DateTime#to_time` alike (RFC 0108).
 *
 *  0. reader vs WRITER. Ruby's `name` / `name=` pair both translate to the TS
 *     name `name` (conventions.ts), spelled as a plain member for the reader
 *     and a `set name` accessor for the writer, so a file holding both declares
 *     the name on two owners. Pairing by name alone let the class's `set`
 *     accessor answer for the Ruby READER — `mime_negotiation.rb:85`'s
 *     `set_header k, v` held to `set formats`'s
 *     `set_header "action_dispatch.request.formats", …` (`:137`), and the
 *     `variant` reader's argument-less `ArrayInquirer.new` (`:100`) held to the
 *     error `variant=` raises (`:96`). Keep only the owners whose writer-ness
 *     matches the Ruby method's, so a writer pairs with the `set` accessor and
 *     a reader never does (RFC 0108). An owner of both halves answers for
 *     both. Runs first: the Ruby class's own short name (step 1) names the
 *     class the accessor sits on either way.
 *
 *  4. one BODY declared twice. The trails mixin convention (docs/porting/modules.md "Module
 *     mixins") exports a top-level function and re-exports the very same
 *     function through a grouping object — `export function toTime()` beside
 *     `export const TimeExt = { toTime }` — so the file's owners are `""` and
 *     `TimeExt` for one body. Where every owner declaring the name records the
 *     SAME call-set the comparison is identical whichever is picked, so pick
 *     one (`callSetOf`; the sorted first, which is the free export). Owners
 *     whose call-sets differ are two bodies and stay unresolved. Equality of
 *     the recorded sets is the whole test, so two genuinely different bodies
 *     recording the same set (both empty, say) also resolve — harmless while
 *     the resolved owner only gates `ambiguousTsOwner` / `ownerRecordsNothing`
 *     and the comparison itself unions the file's declarations (checkCalls),
 *     but a reader that consumed the owner's OWN set would need more here.
 */
export function resolveTsOwner(
  owners: ReadonlySet<string> | undefined,
  rubyModule: string,
  {
    hosts,
    seatOf,
    rubySeat,
    rubySeats = new Set(),
    callSetOf,
    writerOf,
    rubyIsWriter,
  }: TsOwnerResolution = {},
): string | undefined {
  if (!owners || owners.size === 0) return undefined;
  if (owners.size === 1) return [...owners][0];
  if (writerOf && rubyIsWriter !== undefined) {
    const kept = [...owners].filter((o) => writerOf(o) === rubyIsWriter);
    if (kept.length > 0 && kept.length < owners.size) {
      if (kept.length === 1) return kept[0];
      owners = new Set(kept);
    }
  }
  const short = rubyModule.split("::").at(-1) ?? rubyModule;
  if (owners.has(short)) return short;
  if (hosts) {
    const via = [...owners].filter((o) => hosts.has(o));
    if (via.length === 1) return via[0];
  }
  if (seatOf && rubySeats.size > 1) {
    const exact = [...owners].filter((o) => seatOf(o) === rubySeat);
    if (exact.length === 1) return exact[0];
    const compatible = [...owners].filter((o) => (seatOf(o) ?? rubySeat) === rubySeat);
    if (compatible.length === 1) return compatible[0];
  }
  if (callSetOf) {
    const sorted = [...owners].sort();
    const keys = sorted.map((o) => {
      const sets = callSetOf(o);
      return sets === undefined ? undefined : JSON.stringify(sets);
    });
    if (keys[0] !== undefined && keys.every((k) => k === keys[0])) return sorted[0];
  }
  return undefined;
}

/**
 * Which half of its host a member sits on: Ruby's singleton/instance split,
 * which TS spells as `static` vs prototype and Rails spells as an `X::ClassMethods`
 * module beside the bare `X` (`persistence.rb:687-692` vs `:900-916`).
 */
export type OwnerSeat = "class" | "instance";

/** What `resolveTsOwner` needs to pick one of a file's several declarations of
 *  a name: the include-graph hosts of the Ruby module (see includeGraphHosts),
 *  the seat each TS owner declares the name on, and the seat the Ruby method
 *  itself sits on. All optional — absent, the resolution is name-only, as it
 *  was before RFC 0108. */
export interface TsOwnerResolution {
  hosts?: ReadonlySet<string>;
  seatOf?: (tsOwner: string) => OwnerSeat | undefined;
  rubySeat?: OwnerSeat;
  /** The seats of EVERY Ruby owner declaring the name in this Ruby file. The
   *  seat arm runs only when they differ — see resolveTsOwner. */
  rubySeats?: ReadonlySet<OwnerSeat>;
  /** The call-sets the file records for each TS owner declaring the name, for
   *  the one-body-two-declarations arm — see resolveTsOwner step 4. */
  callSetOf?: (tsOwner: string) => readonly string[][] | undefined;
  /** Whether each TS owner declares the name as a `set` accessor — the port's
   *  spelling of Ruby's `name=` writer. See resolveTsOwner step 0. */
  writerOf?: (tsOwner: string) => boolean;
  /** Whether the Ruby method under comparison is the `name=` writer rather than
   *  the same-named reader. Absent leaves the writer arm off. */
  rubyIsWriter?: boolean;
}

/** The seat a Ruby owner FQN states, if any: `ActiveRecord::Persistence::ClassMethods`
 *  is the singleton half of `ActiveRecord::Persistence`. A method the extractor
 *  bucketed as a class method (`def self.foo`) is the class seat wherever it
 *  lives, which is what `klass` carries. */
export function rubyOwnerSeat(rubyModule: string, klass: boolean): OwnerSeat {
  if (klass) return "class";
  return (rubyModule.split("::").at(-1) ?? rubyModule) === "ClassMethods" ? "class" : "instance";
}

/**
 * The seat a TS owner declares `tsName` on. The trails grouping names come
 * first: an object literal named `ClassMethods` / `InstanceMethods` holds the
 * halves that could not both be free exports (persistence.ts), and its members
 * are prototype members of the grouping either way, so `isStatic` would read
 * every one of them as the instance seat.
 *
 * A const named after the Rails module its file mirrors (`export const
 * Timestamp = {...}` in timestamp.ts) is the settled spelling of that module's
 * instance half, and reaches here through `instanceOwners`: see
 * `tsMemberStatesSeat`.
 *
 * `undefined` for a top-level function (`""`), which is neither — the port
 * spells both a `ClassMethods` body and an instance mixin body that way.
 */
export function tsOwnerSeat(
  tsOwner: string,
  staticOwners: ReadonlySet<string> | undefined,
  instanceOwners: ReadonlySet<string> | undefined,
): OwnerSeat | undefined {
  if (tsOwner === "ClassMethods") return "class";
  if (tsOwner === "InstanceMethods") return "instance";
  const isStatic = staticOwners?.has(tsOwner) ?? false;
  const isInstance = instanceOwners?.has(tsOwner) ?? false;
  if (isStatic === isInstance) return undefined;
  return isStatic ? "class" : "instance";
}

/**
 * Whether a TS member states the seat it is declared on. A class member does,
 * by its staticness, and so does an `interface` signature, which types the
 * instance. A non-static member of an object literal does not: the literal may
 * be either half of a module (`ClassInfo.objectLiteral`), and where it merges
 * with an `interface` only the members harvested from the literal are seatless
 * (`MethodInfo.objectLiteralMember`): `interface Optimistic { lockOptimistically }`
 * beside `const Optimistic = { lockingEnabled }` still types the instance. A `namespace`
 * function is the same shape, bodied where the interface it may merge with is
 * not: `interface Naming { modelName }` is `Naming#model_name` and
 * `namespace Naming { function plural }` is `def self.plural`
 * (active_model/naming.rb:283), as `CallTemplate.build` is
 * (active_support/callbacks.rb:494). The exception is an owner named after a
 * Rails module its file mirrors, for a name that module declares as an
 * instance method: `include(Base, Timestamp.Timestamp)` is `include Timestamp`,
 * so the member is `Timestamp#name` exactly as an `InstanceMethods` literal's
 * would be. A name the module declares only on its singleton (`Mime.symbols`,
 * action_dispatch/http/mime_type.rb:50-67) still states none.
 */
export function tsMemberStatesSeat(
  owner: { name: string; objectLiteral?: boolean; declaredAsNamespace?: boolean },
  member: { name: string; isStatic?: boolean; bodyless?: boolean; objectLiteralMember?: boolean },
  rubyInstanceNames: ReadonlyMap<string, ReadonlySet<string>> | undefined,
): boolean {
  const namespaceFunction = owner.declaredAsNamespace === true && member.bodyless !== true;
  const literalMember = owner.objectLiteral === true || member.objectLiteralMember === true;
  if ((!literalMember && !namespaceFunction) || member.isStatic === true) return true;
  return rubyInstanceNames?.get(owner.name)?.has(member.name) ?? false;
}

/**
 * Records the seat each TS owner declares each name on (file → name → owners),
 * split by staticness: `tsOwnerSeat`'s population.
 */
export function recordTsSeatOwners(
  staticOwnersByFileName: Map<string, Map<string, Set<string>>>,
  instanceOwnersByFileName: Map<string, Map<string, Set<string>>>,
  entities: readonly ClassInfo[],
  shouldInclude: (m: MethodInfo) => boolean,
  rubyInstanceNames: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<string>>>,
): void {
  for (const cls of entities) {
    const file = cls.file || "";
    for (const m of [...cls.instanceMethods, ...cls.classMethods]) {
      if (!shouldInclude(m) || !tsMemberStatesSeat(cls, m, rubyInstanceNames.get(file))) continue;
      const bySeat = m.isStatic === true ? staticOwnersByFileName : instanceOwnersByFileName;
      const seatOwners = bySeat.get(file) ?? new Map<string, Set<string>>();
      seatOwners.set(m.name, (seatOwners.get(m.name) ?? new Set<string>()).add(cls.name));
      bySeat.set(file, seatOwners);
    }
  }
}

/**
 * The TS spellings of the instance methods each Ruby module declares, keyed by
 * the TS file mirroring the module and then by the module's short name:
 * `tsMemberStatesSeat`'s population. `ClassMethods` is the singleton half of
 * its enclosing module, never a module a const is named after. A TS owner
 * carries only its short name, so modules sharing one within a file are
 * unioned: `Compatibility::V7_0::TableDefinition` … `V4_2::TableDefinition`
 * (migration/compatibility.rb) and `HttpAuthentication::Basic` / `Digest` /
 * `Token::ControllerMethods` (metal/http_authentication.rb) are the two such
 * sets, and neither declares a name on a singleton as well.
 */
export function rubyModuleInstanceNamesByTsFile(
  rubyModules: Record<string, { file?: string; instanceMethods: { name: string }[] }>,
  pkg: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
): Map<string, Map<string, Set<string>>> {
  const byFile = new Map<string, Map<string, Set<string>>>();
  for (const [fqn, mod] of Object.entries(rubyModules)) {
    const short = fqn.split("::").at(-1) ?? fqn;
    if (!mod.file || short === "ClassMethods") continue;
    const tsFile = rubyFileToTs(mod.file, pkg, true, conventions);
    const byModule = byFile.get(tsFile) ?? new Map<string, Set<string>>();
    const names = byModule.get(short) ?? new Set<string>();
    for (const m of mod.instanceMethods) {
      for (const c of rubyMethodToTsForFqn(fqn, m.name, undefined, pkg, conventions) ?? [])
        names.add(c);
    }
    byModule.set(short, names);
    byFile.set(tsFile, byModule);
  }
  return byFile;
}

/**
 * True when a file declares `tsName` on several owners and the one this pair
 * resolved to has no body to compare AND some same-named sibling might wrongly
 * stand in for it.
 *
 * The extractor records a call set for every member that HAS a body, empty
 * bodies included (`extractCalls` returns `undefined` only for a missing body
 * node — an interface member, an ambient `declare`, an abstract signature). So
 * a missing entry means "this owner is a bodyless DECLARATION", never "this
 * owner's body makes no calls".
 *
 * A bodyless declaration beside the body is the settled trails mixin shape
 * (docs/porting/modules.md "Module mixins"): `export function forgetAttributeAssignments()`
 * at top level, re-declared on `interface Dirty` so the host types it. The
 * guard's original reading — "the resolved owner records nothing, so compare
 * nothing" — dropped every such pair, 68 of them measured across the compared
 * packages (`activemodel dirty.ts forget_attribute_assignments`,
 * `activerecord relation.ts exec_explain`, `activesupport callbacks.ts
 * run_callbacks`, …). None was visible to either call gate and none was
 * represented by a baseline row.
 *
 * `MethodInfo.bodyless` is that marker, and `resolveTsOwner`'s retry over
 * {@link ownersWithBodies} already prefers a bodied owner where one resolves —
 * but only when the full population came out ambiguous, so a pair that resolves
 * cleanly TO the declaration still lands here. The relaxation is therefore
 * exactly the shape left over: the resolved owner is bodyless AND the file's
 * single recorded body is the TOP-LEVEL function (owner `""`).
 *
 * Both halves are load-bearing. Without the marker the test would relax for an
 * owner that has a body the maps merely failed to key. And a single body is not
 * enough on its own: `relation.ts` declares `first` on the `Relation` interface
 * that types its mixins (body in `relation/finder-methods.ts`) and on
 * `ExplainProxy`, whose one-line body is the file's only one — pairing
 * `FinderMethods#first` with it reports `find_nth` / `find_nth_with_limit`
 * missing, the exact mispairing this guard exists to prevent. A CLASS body is a
 * sibling that can stand in wrongly; the top-level function is not any class's
 * own copy but the one body every declaration in the file re-declares
 * (RFC 0126).
 */
export function ownerRecordsNothing(
  byFileNameOwner: ReadonlyMap<string, ReadonlyMap<string, ReadonlyMap<string, unknown[]>>>,
  tsFile: string,
  tsName: string,
  tsClass: string | undefined,
  owners: ReadonlySet<string> | undefined,
  bodylessOwners: ReadonlySet<string> | undefined = undefined,
): boolean {
  if (tsClass === undefined || (owners?.size ?? 0) <= 1) return false;
  const byOwner = byFileNameOwner.get(tsFile)?.get(tsName);
  if (byOwner?.get(tsClass) !== undefined) return false;
  return !(bodylessOwners?.has(tsClass) === true && byOwner?.size === 1 && byOwner.has(""));
}

/**
 * Whether the skeleton recorded for (file, name) is some OTHER owner's body.
 *
 * Where {@link skeletonsOfOwner} falls back to the (file, name) list, its one
 * skeleton may belong to a different owner than the resolved one. A resolved
 * owner with a body of its own compares only against a skeleton that owner
 * recorded.
 */
export function skeletonIsAnotherOwners(
  ownerHasBody: boolean,
  tsClass: string | undefined,
  skeletonOwners: ReadonlySet<string> | undefined,
): boolean {
  return tsClass !== undefined && ownerHasBody && skeletonOwners?.has(tsClass) !== true;
}

/** One name's bodies in one file, keyed by declaration site (`file:line`). */
export type SkeletonBodies = Map<string, { owners: Set<string>; skeleton: string[] }>;

/**
 * Records a body under every owner that declares it.
 *
 * A namespace entity re-lists the file's top-level functions, so one
 * declaration arrives under two owners (`Inflector` and `""` for
 * `inflector.ts`'s `camelize`). The body is kept once, and each owner reads it.
 */
export function recordSkeletonBody(
  bodies: SkeletonBodies,
  site: string,
  owner: string,
  skeleton: string[],
): void {
  const body = bodies.get(site);
  if (body === undefined) bodies.set(site, { owners: new Set([owner]), skeleton });
  else body.owners.add(owner);
}

/** {@link SkeletonBodies} grouped by owner; a shared body is the same array under each. */
export function skeletonsByOwner(
  bodies: SkeletonBodies | undefined,
): Map<string, string[][]> | undefined {
  if (bodies === undefined) return undefined;
  const byOwner = new Map<string, string[][]>();
  for (const { owners, skeleton } of bodies.values())
    for (const owner of owners) byOwner.set(owner, [...(byOwner.get(owner) ?? []), skeleton]);
  return byOwner;
}

/**
 * The skeletons a matched pair compares against: the resolved owner's own
 * wherever the file records that owner a body, else every one the file records
 * under the name.
 *
 * `validations/with.ts` holds `validatesWith` twice, on the `ClassMethods`
 * object literal and as the top-level instance function; `callbacks.ts` holds
 * six `expand`s, one per class. Read by name that is several bodies for one
 * pair, which compares none; read by owner each Rails method
 * (`activemodel/lib/active_model/validations/with.rb:88`, `:144`) meets its own
 * port.
 *
 * `byOwner` is {@link skeletonsByOwner}'s, which holds each body once however
 * many owners re-list it. Where that is ONE body it answers whatever the
 * by-name list holds: the extractor's synthesized file module re-lists every
 * top-level function, so the by-name list carries a lone `export function`
 * twice.
 *
 * The caller reads these maps for the file the `.rb` path mirrors where that
 * file holds the name's one body, past a `RUBY_FILE_TS_OVERRIDES` entry:
 * `String#camelize` (`core_ext/string/inflections.rb:101`) is
 * `core-ext/string/inflections.ts`'s, not `Inflector.camelize`'s.
 */
export function skeletonsOfOwner(
  byName: string[][] | undefined,
  byOwner: ReadonlyMap<string, string[][]> | undefined,
  tsClass: string | undefined,
): string[][] | undefined {
  const declared = new Set([...(byOwner?.values() ?? [])].flat());
  if (declared.size === 1) return [...declared];
  if (tsClass === undefined || byOwner?.has(tsClass) !== true) return byName;
  return byOwner.get(tsClass);
}

/**
 * The owners of `tsName` a matched pair may be held to: the ones whose
 * declaration has a BODY, wherever the file declares at least one.
 *
 * The extractor records a member for every exported interface, type alias and
 * object-literal const, so a Rails-matched file that also exports its host type
 * (`export interface AttributeMethodHost { attributeMethodPatternsCache(): … }`)
 * declares the name twice: once on the type, once as the real
 * `export function`. A declaration carries no `calls` / `callArgs`, so the
 * second owner made the pairing ambiguous and the call gates recorded NOTHING —
 * every baselined row for the method then read as STALE, and deleting it (the
 * one sanctioned remedy) retired a live divergence nobody fixed. Whether a type
 * is exported is not a fact about the port's fidelity, so the bodyless
 * declarations drop out and the body answers (RFC 0126).
 *
 * Consulted only by `resolveOwner`, and only as a SECOND pass after the full
 * population came back ambiguous: preferring a body up front answers questions
 * the full population already answers correctly, which is how
 * `FinderMethods#first` came to be held to `ExplainProxy#first`.
 *
 * All-bodyless is left alone: there is no body to prefer, and the population is
 * the same one the resolution saw before. An owner NAME that declares the same
 * method both ways — `class Relation` and the `interface Relation` that types
 * its mixins — has a body and stays.
 */
/**
 * Is `name`'s ONLY declaration in `tsFile` a bodyless one (RFC 0126)?
 *
 * `parity:api` credits a Ruby method against a TS name wherever that name is
 * declared, and an `interface`/`type` signature is a declaration. So
 * `packages/arel/lib/crud.ts` — four bare signatures mirroring `crud.rb`'s four
 * module bodies — scored 4/4, and a Rails developer opening the two files side
 * by side found nothing to compare. A signature is a shape claim, not a port,
 * so it earns no matched credit.
 *
 * The settled trails mixin shapes are unaffected: an `Included<>` interface and
 * the `this`-typed functions it types live in the SAME file, so the name has a
 * bodied declaration there and this returns false. Only a file whose whole
 * declaration of the name is a signature — the body inlined onto some other
 * class — comes back true.
 */
/**
 * How the misplaced-file cluster answers for a Ruby method (RFC 0126).
 *
 * The cross-file fallback credits a method to the sibling file its Ruby file's
 * members cluster at when the conventional path does not exist. That credit has
 * to make the same body/signature distinction the expected file's direct-match
 * arm makes, or a cluster whose only declaration of the name is a bodyless
 * signature scores as a port — the very hole {@link declarationOnlyInFile}
 * closes on the conventional path.
 *
 * `"declaration-only"` is returned only when the cluster DOES declare a
 * candidate and every one of them is bodyless; a cluster that declares none is
 * `"absent"`, an ordinary miss.
 */
export type MisplacedClusterVerdict =
  | { kind: "match"; tsName: string }
  | { kind: "declaration-only"; tsName: string }
  | { kind: "absent" };

export function misplacedClusterVerdict(
  tsCandidates: readonly string[],
  actualMethods: ReadonlySet<string>,
  misplacedFile: string,
  bodylessOwnersByFile: ReadonlyMap<string, Map<string, Set<string>>>,
  bodiedOwnersByFile: ReadonlyMap<string, Map<string, Set<string>>>,
): MisplacedClusterVerdict {
  const inCluster = tsCandidates.filter((c) => actualMethods.has(c));
  if (inCluster.length === 0) return { kind: "absent" };
  const tsName = inCluster.find(
    (c) => !declarationOnlyInFile(misplacedFile, c, bodylessOwnersByFile, bodiedOwnersByFile),
  );
  return tsName === undefined
    ? { kind: "declaration-only", tsName: inCluster[0] }
    : { kind: "match", tsName };
}

/**
 * Is the only declaration of `name` in `tsFile` a bodyless one?
 *
 * `rubyNotes` and `aliasNamesByFile` are the alias arm: Ruby's
 * `alias :build_having_clause :build_where_clause`
 * (`relation/query_methods.rb:1654`) synthesizes an entry with no body of its
 * own, and TS spells it as a second binding to the same function
 * (`buildHavingClause: buildWhereClause`). The bodyless marker exists to stop a
 * real declaration from silently retiring its method's call-parity rows; an
 * alias entry has no calls to retire, so the faithful alias IS the port. See
 * `MethodInfo.aliasOf`.
 *
 * A `register_detail` entry (`actionview/lib/action_view/lookup_context.rb:21-34`)
 * is defined at run time on both sides — `Accessors.module_eval` in Ruby,
 * `Object.defineProperty` in `registerDetail` — so the only static TS form it
 * can have is the declaration typing it on the merged interface.
 *
 * A `define_model_callbacks` entry (`activemodel/lib/active_model/callbacks.rb:109-152`)
 * is the same shape: `define_singleton_method` in Ruby and `defineModelCallbacks`
 * in TS, so `ActiveRecord::Callbacks::ClassMethods`' interface is its only
 * static form.
 *
 * A `define_method_macro` entry, a `define_method` a class's own macro runs
 * (`Rack::Cache::Options.option_accessor`, `rack-cache/lib/rack/cache/options.rb:13-18`),
 * is the same shape again: `optionAccessor` defines it with
 * `Object.defineProperty`.
 */
export function declarationOnlyInFile(
  tsFile: string,
  name: string,
  bodylessOwnersByFile: ReadonlyMap<string, Map<string, Set<string>>>,
  bodiedOwnersByFile: ReadonlyMap<string, Map<string, Set<string>>>,
  rubyNotes?: string,
  aliasNamesByFile?: ReadonlyMap<string, ReadonlySet<string>>,
): boolean {
  if (bodylessOwnersByFile.get(tsFile)?.has(name) !== true) return false;
  if (rubyNotes === "alias" && aliasNamesByFile?.get(tsFile)?.has(name) === true) return false;
  if (
    rubyNotes === "register_detail" ||
    rubyNotes === "define_model_callbacks" ||
    rubyNotes === "define_method_macro" ||
    rubyNotes === "class_eval_macro"
  )
    return false;
  return bodiedOwnersByFile.get(tsFile)?.has(name) !== true;
}

export function ownersWithBodies(
  owners: ReadonlySet<string> | undefined,
  bodylessOwners: ReadonlySet<string> | undefined,
  bodiedOwners: ReadonlySet<string> | undefined = undefined,
): ReadonlySet<string> | undefined {
  if (owners === undefined || bodylessOwners === undefined) return owners;
  const withBody = [...owners].filter(
    (o) => !bodylessOwners.has(o) || (bodiedOwners?.has(o) ?? false),
  );
  if (withBody.length === 0 || withBody.length === owners.size) return owners;
  return new Set(withBody);
}

/**
 * The file a matched member is DECLARED in, when that is not the file the pair
 * matched under.
 *
 * `extract-ts-api.ts` attributes a class to the file that exports it, so
 * `cache.rb`'s `Store` — which trails splits into `cache/store.ts` — is
 * harvested as the entity `cache.ts:Store` while every member keeps its own
 * declaring path. compare.ts matches, and the baseline keys, on `cache.ts`;
 * `parity:api:build` has to open `cache/store.ts` to write the tag, so the
 * artifact carries the declaring path (RFC 0106).
 *
 * With no resolved owner, every owner in the file must agree — two classes
 * declaring the name in different files say nothing about which one this pair
 * is, exactly as `ambiguousTsOwner` treats the call sets.
 */
export function declFileFor(
  byFileNameOwner: ReadonlyMap<string, ReadonlyMap<string, ReadonlyMap<string, string>>>,
  tsFile: string,
  tsName: string,
  tsClass: string | undefined,
): string | undefined {
  const byOwner = byFileNameOwner.get(tsFile)?.get(tsName);
  if (byOwner === undefined) return undefined;
  if (tsClass !== undefined) return byOwner.get(tsClass);
  const files = new Set(byOwner.values());
  return files.size === 1 ? [...files][0] : undefined;
}

/**
 * The ONE TS call-site list `checkCallArgs` compares a Ruby body against, or
 * `undefined` when the file gives no unambiguous answer.
 *
 * The whole-file map holds one entry per DECLARATION, so the trails mixin
 * convention (docs/porting/modules.md "Module mixins") — `export function toTime()` beside
 * `export const TimeExt = { toTime }`, one body declared twice — always records
 * two entries and used to be dropped by a bare `length !== 1` guard, before the
 * resolved owner was ever consulted (RFC 0108). Prefer the owner-scoped list
 * under the resolved owner: a single body re-exported through a grouping object
 * records the same sites under each owner, so either is the body's own.
 *
 * Unresolved owner, or an owner declaring the name more than once, is the
 * guard's original case and still records nothing.
 */
export function ownerCallArgSites<T>(
  byFileNameOwner: ReadonlyMap<string, ReadonlyMap<string, ReadonlyMap<string, readonly T[][]>>>,
  byFileName: ReadonlyMap<string, ReadonlyMap<string, readonly T[][]>>,
  tsFile: string,
  tsName: string,
  tsClass: string | undefined,
): readonly T[] | undefined {
  if (tsClass !== undefined) {
    const owned = byFileNameOwner.get(tsFile)?.get(tsName)?.get(tsClass);
    if (owned !== undefined) return owned.length === 1 ? owned[0] : undefined;
  }
  const sites = byFileName.get(tsFile)?.get(tsName);
  return sites?.length === 1 ? sites[0] : undefined;
}

/**
 * True when the TS file declares `tsName` on SEVERAL owners and
 * `resolveTsOwner` could not say which one this Ruby entity ported to.
 *
 * `ownerRecordsNothing` only covers the resolved case; unresolved, the call
 * gates fell back to the whole-FILE union and compared a Ruby body against
 * whichever same-named member happened to carry calls. `relation.rb`'s
 * `ExplainProxy#first` / `#last` (`:24-30`) are one-line
 * `exec_explain { @relation.first(limit) }` sitting in relation.ts next to the
 * `Relation` overloads of the same names, so `FinderMethods#first`
 * (`relation/finder_methods.rb:100-108`) was held to the proxy's body and
 * reported `find_nth` / `find_nth_with_limit` / `find_last` / `limit` missing.
 * Record nothing instead — the same answer `ownerRecordsNothing` gives.
 */
export function ambiguousTsOwner(
  owners: ReadonlySet<string> | undefined,
  tsClass: string | undefined,
): boolean {
  return tsClass === undefined && (owners?.size ?? 0) > 1;
}

/**
 * True when SEVERAL Ruby owners in one file declare `rubyName` but the TS file
 * ports it as a single member, so nothing says which Ruby method that member
 * is.
 *
 * `persistence.rb` defines `_update_record` twice — `ClassMethods` (`:687-692`)
 * and the instance (`:900-916`) — and persistence.ts exports one
 * `_updateRecord` (the ClassMethods half; the instance half rides
 * `InstanceMethods` under a distinct implementation name). The gate paired the
 * Ruby INSTANCE body with the TS ClassMethods one, so making the instance body
 * call `attributesForUpdate` exactly as `persistence.rb:901` does could not
 * retire the row. Bidirectional too: a genuine omission in either body is
 * masked by the other.
 *
 * Resolved, and so NOT ambiguous, when exactly one of the Ruby owners sits on
 * the seat the single TS member is declared on (`RubyOwnerResolution`): it is
 * then that member's counterpart, and every other owner's counterpart is
 * elsewhere or nowhere, so this arm compares and the others record nothing.
 * Several owners sharing that seat says no more than the bare count did —
 * routing/mapper.rb declares `add_route` on `Base`, `Resources` and `Scoping`,
 * all instance (RFC 0108).
 */
export function ambiguousRubyOwner(
  rubyOwners: ReadonlySet<string> | undefined,
  tsOwners: ReadonlySet<string> | undefined,
  { rubySeat, tsSeat, rubyOwnersOnTsSeat }: RubyOwnerResolution = {},
): boolean {
  if ((rubyOwners?.size ?? 0) <= 1 || (tsOwners?.size ?? 0) > 1) return false;
  if (tsSeat !== undefined && rubyOwnersOnTsSeat === 1) return rubySeat !== tsSeat;
  return true;
}

/** The Ruby owner `tsClass` ports: `RestoreOnFailure#site=` wraps `URI#site=` in one file. */
export function soleNamesake(
  rubyOwners: ReadonlySet<string> | undefined,
  tsClass: string | undefined,
): string | undefined {
  const named = [...(rubyOwners ?? [])].filter((o) => o.split("::").at(-1) === tsClass);
  return named.length === 1 ? named[0] : undefined;
}

/** The seat data `ambiguousRubyOwner` resolves a many-to-one pairing with: the
 *  seat of the Ruby method under comparison, the seat the single TS member is
 *  declared on, and how many of the file's Ruby owners of that name sit on it. */
export interface RubyOwnerResolution {
  rubySeat?: OwnerSeat;
  tsSeat?: OwnerSeat;
  rubyOwnersOnTsSeat?: number;
}

/** A Ruby `name=` writer, as opposed to an operator method that merely ends in
 *  `=` (`==`, `<=`, `!=`) — those port to a named method, never a `set` accessor. */
const RUBY_WRITER_NAME = /^[A-Za-z_]\w*=$/;

/**
 * True when a Ruby WRITER resolved to the TS READER's body.
 *
 * `rubyMethodToTs` offers `foo=` both the bare camel name and `setFoo`, bare
 * first (conventions.ts). The bare name is the READER, so when the port spells
 * the writer as the awaitable `setFoo()` — CLAUDE.md's sanctioned shape for a
 * writer whose Rails body blocks on I/O — but the file has no `setFoo` the
 * gate can see, the writer's Ruby call set is compared against the reader's
 * body and every call the writer makes reads as missing (`current_scope=` →
 * `currentScope`, losing `set_current_scope`). A reader body is not the
 * writer's counterpart at all, so record nothing.
 *
 * `tsNameIsWriter` says the file also declares the bare name as a `set`
 * accessor, whose body is the writer's counterpart (see {@link tsBodyName}).
 */
export function writerPairedWithReader(
  rubyName: string,
  tsName: string,
  siblingRubyNames: ReadonlySet<string>,
  tsNameIsWriter: boolean,
  conventions: Conventions = TRAILS_CONVENTIONS,
): boolean {
  if (!rubyName.endsWith("=") || tsNameIsWriter) return false;
  const base = rubyName.slice(0, -1);
  if (!siblingRubyNames.has(base)) return false;
  return (rubyMethodToTs(base, undefined, undefined, conventions) ?? []).includes(tsName);
}

/**
 * True when a Ruby PREDICATE resolved to the TS declaration that ports its
 * NON-predicate twin.
 *
 * `docs/ruby-ts-conventions.md` drops a predicate's trailing `?`, so `foo?` and
 * `foo` produce the same TS spelling. When Ruby has both, the bare camel name
 * is the TWIN's — `ActionController::Parameters#deep_merge?`
 * (`strong_parameters.rb:1027`) is the DeepMergeable hook asking whether a
 * value merges recursively, while `strong-parameters.ts:295`'s `deepMerge` is
 * the port of `ActiveSupport::DeepMergeable#deep_merge`
 * (`deep_mergeable.rb:29`). Scoring the predicate's signature against that
 * declaration reports its parameter as a rename (`otherHash` → `other`) with
 * nothing to converge: the predicate is simply unported, and renaming the
 * parameter would adopt the identifier of a method the body does not
 * implement. So the pair is not compared for parameter NAMES, the same way
 * {@link writerPairedWithReader} withholds a reader's body from a writer.
 */
export function predicatePairedWithBareTwin(
  rubyName: string,
  tsName: string,
  twinRubyNames: ReadonlySet<string>,
  conventions: Conventions = TRAILS_CONVENTIONS,
): boolean {
  if (!rubyName.endsWith("?")) return false;
  const base = rubyName.slice(0, -1);
  if (!twinRubyNames.has(base)) return false;
  return (rubyMethodToTs(base, undefined, undefined, conventions) ?? []).includes(tsName);
}

/**
 * Whether a Ruby predicate `foo?` was matched only through its bare candidate
 * (`foo`) by a getter or property whose every declaration here has
 * `admitsBoolean === false`. It reports the predicate's kind, not its value:
 * `ConnectionPool#active_connection?` returns `connection_lease.connection`
 * (`connection_pool.rb:376-377`), which `get activeConnection()` returns
 * faithfully as the port of the `active_connection` alias (`:379`), but the
 * predicate's own spelling, `isActiveConnection()`, is unported. Report-only.
 */
export function predicateKindMismatch(
  rubyName: string,
  tsName: string,
  admitsBoolean: readonly (boolean | undefined)[] | undefined,
  conventions: Conventions = TRAILS_CONVENTIONS,
): boolean {
  if (!rubyName.endsWith("?")) return false;
  if (
    !(rubyMethodToTs(rubyName.slice(0, -1), undefined, undefined, conventions) ?? []).includes(
      tsName,
    )
  )
    return false;
  return (
    admitsBoolean !== undefined &&
    admitsBoolean.length > 0 &&
    admitsBoolean.every((a) => a === false)
  );
}

/**
 * Method names a Ruby file's entities inherit from `include`d modules that live
 * in ANOTHER gem.
 *
 * `flattenIncludedMethodInfos` resolves an `include` against `rubyPkg` alone,
 * so `Parameters`'s `include ActiveSupport::DeepMergeable`
 * (`strong_parameters.rb:161`) contributes nothing to actioncontroller's
 * expected surface — correctly, since that mixin is activesupport's to port.
 * But the names it contributes are still what decides whether a predicate's
 * bare camel spelling is free, so {@link predicatePairedWithBareTwin} needs
 * them. Names only, one level, fully-qualified include sites only: this answers
 * "is that spelling already some other Ruby method's" and nothing else, so it
 * never moves a matched/missing figure.
 */
export function crossPackageIncludedMethodNames(
  entities: readonly ClassInfo[],
  pkg: string,
  ruby: ApiManifest,
): Set<string> {
  const names = new Set<string>();
  for (const entity of entities) {
    for (const inc of [...(entity.includes ?? []), ...(entity.extends ?? [])]) {
      if (!inc.includes("::")) continue;
      for (const [otherPkg, otherRubyPkg] of Object.entries(ruby.packages)) {
        if (otherPkg === pkg) continue;
        const mod = otherRubyPkg.modules[inc] as unknown as ClassInfo | undefined;
        if (!mod) continue;
        for (const m of [...mod.instanceMethods, ...mod.classMethods]) names.add(m.name);
      }
    }
  }
  return names;
}

/** The tags that justify deviations for `owner`'s copy of a method. A resolved
 *  owner reads ONLY its own class's tags, so a tag on a sibling class cannot
 *  silence a flag raised against this one. With no owner resolved the tags of
 *  the file's single tagged class — or, ambiguously, their union — apply.
 *
 *  A BODYLESS owner — a mixin object literal listing the file's top-level
 *  `export function` (`BiasableQueue = { withABiasFor }`, queue.ts) — is held
 *  to that function's body (see ownerRecordsNothing), so it reads the tags on
 *  that body too: the top-level (`""`) entry. */
export function tagsForOwner(
  byClass: ReadonlyMap<string, ReadonlyMap<string, string>> | undefined,
  owner: string | undefined,
  bodylessOwners: ReadonlySet<string> | undefined = undefined,
): ReadonlyMap<string, string> | undefined {
  if (!byClass || byClass.size === 0) return undefined;
  if (owner !== undefined) {
    return byClass.get(owner) ?? (bodylessOwners?.has(owner) ? byClass.get("") : undefined);
  }
  if (byClass.size === 1) return [...byClass.values()][0];
  const union = new Map<string, string>();
  for (const calls of byClass.values()) for (const [c, reason] of calls) union.set(c, reason);
  return union;
}

/** Record one declaration's tagged calls (call → the reason that justified it,
 *  `""` for an artifact predating the reasons) under (file, name, owner). The
 *  two families are recorded identically, so they share one writer. */
export function recordTaggedCalls(
  byFileName: Map<string, Map<string, Map<string, Map<string, string>>>>,
  file: string,
  name: string,
  owner: string,
  calls: string[],
  reasons: Record<string, string> | undefined,
): void {
  const byName = byFileName.get(file) ?? new Map<string, Map<string, Map<string, string>>>();
  const byClass = byName.get(name) ?? new Map<string, Map<string, string>>();
  const tagged = byClass.get(owner) ?? new Map<string, string>();
  for (const c of calls) tagged.set(c, reasons?.[c] ?? "");
  byClass.set(owner, tagged);
  byName.set(name, byClass);
  byFileName.set(file, byName);
}

/** Drop the flagged calls a tag on this declaration justifies, recording each
 *  one in `used` (a suppression is what makes a tag non-stale). A tag for one
 *  call never silences another: `tags` is matched against each flag's own call
 *  name. */
export function suppressTaggedCalls(
  missing: string[],
  tags: ReadonlyMap<string, string> | ReadonlySet<string>,
  used: Set<string>,
): string[] {
  return missing.filter((m) => {
    const call = callOf(m);
    if (!tags.has(call)) return true;
    used.add(call);
    return false;
  });
}

/**
 * Apply one declaration's `@missingRailsCall` tags to EVERY flag its pair
 * raised — the dropped-call ones and the ORDER-only ones alike — returning what
 * survives plus the suppressions bought, each with the reason that justified it.
 *
 * The order flags used to be appended AFTER suppression ran, so a tag migrated
 * from an `order:` baseline row suppressed nothing: `parity:api:calls` reported
 * that one row's call twice at once, as a STALE tag (it never suppressed) and as
 * a NEW mismatch (the flag came back), and the row could not leave the baseline
 * (RFC 0106). An order-only divergence is a divergence like any other, so it
 * takes a receipt like any other.
 */
export function applyCallTags(
  flagged: readonly string[],
  tags: ReadonlyMap<string, string>,
  used: Set<string>,
): { kept: string[]; suppressed: { call: string; reason: string }[] } {
  const suppressed = flagged
    .filter((m) => tags.has(callOf(m)))
    .map((m) => ({ call: callOf(m), reason: tags.get(callOf(m)) ?? "" }));
  return { kept: suppressTaggedCalls([...flagged], tags, used), suppressed };
}

/** The union of every owner's suppressions for one (tsFile, tsName) — the set
 *  {@link staleCallTags} asks about a top-level function, whose tag is recorded
 *  under the `""` owner while the pair that suppressed with it may have
 *  resolved a real one. `undefined` when no owner consulted a tag there, which
 *  is what tells {@link staleCallTags} the declaration was never compared. */
export function usedForAnyOwner(
  used: Map<string, Set<string>>,
  tsFile: string,
  tsName: string,
): Set<string> | undefined {
  const union = new Set<string>();
  let seen = false;
  for (const [key, calls] of used) {
    const [file, , name] = key.split(TAG_KEY_SEP);
    if (file !== tsFile || name !== tsName) continue;
    seen = true;
    for (const c of calls) union.add(c);
  }
  return seen ? union : undefined;
}

/** Mark a tagged declaration COMPARED the moment any of its call-site pairs
 *  is compared, not only when a tag suppresses a mismatch. `staleCallTags`
 *  skips an unseeded key as "not compared", so seeding only on suppression
 *  hides a tag whose call site has since converged. */
export function seedComparedTagKey(
  used: Map<string, Set<string>>,
  tags: ReadonlyMap<string, string> | undefined,
  key: string,
): void {
  if (tags && !used.has(key)) used.set(key, new Set());
}

/** Every tagged call on a COMPARED (tsFile, tsClass, tsName) that never
 *  suppressed a flag — the tag's stale half. Sorted for a deterministic
 *  artifact. A pair whose owning class stayed unresolved recorded its
 *  suppressions under the `"*"` class, so both keys are consulted.
 *
 *  A TOP-LEVEL function (`tsClass === ""`) needs every owner consulted, not
 *  just those two: one exported function can be the TS side of two pairs — the
 *  module-scoped Ruby method, whose owner resolves to the class the file
 *  mirrors (`Inflector.safe_constantize`), and an unowned one — and only the
 *  owned pair raises the flags the tag suppresses. Keying its staleness on the
 *  `""` set alone reports a tag that IS suppressing as stale while the
 *  artifact simultaneously lists the same call as suppressed. A real owner is
 *  still matched exactly, so a sibling class's tag never borrows another's
 *  suppression. */
export function staleCallTags(
  tagsByFileName: Map<string, Map<string, Map<string, Map<string, string>>>>,
  used: Map<string, Set<string>>,
  declFileByFileNameOwner: ReadonlyMap<
    string,
    ReadonlyMap<string, ReadonlyMap<string, string>>
  > = new Map(),
): StaleCallTag[] {
  const out: StaleCallTag[] = [];
  for (const [tsFile, byName] of tagsByFileName) {
    for (const [bodyName, byClass] of byName) {
      const { tsName, ...tsWriter } = tsMemberOf(bodyName);
      for (const [tsClass, calls] of byClass) {
        const anyOwner = tsClass === "" ? usedForAnyOwner(used, tsFile, bodyName) : undefined;
        const hit =
          anyOwner ??
          used.get(callTagKey(tsFile, tsClass, bodyName)) ??
          used.get(callTagKey(tsFile, "*", bodyName));
        if (hit === undefined) continue;
        const tsDeclFile = declFileFor(declFileByFileNameOwner, tsFile, tsName, tsClass);
        for (const call of calls.keys()) {
          if (!hit.has(call)) out.push({ tsFile, tsClass, tsDeclFile, tsName, ...tsWriter, call });
        }
      }
    }
  }
  return out.sort((a, b) =>
    `${a.tsFile} ${a.tsClass} ${a.tsName} ${a.call}` <
    `${b.tsFile} ${b.tsClass} ${b.tsName} ${b.call}`
      ? -1
      : 1,
  );
}

/** Every tagged call on a declaration NO pair compared — the half
 *  {@link staleCallTags} skips, since "no longer flagged" is unknowable there.
 *  Reported by `receipt-audit.ts`, not gated. One declaration is recorded under
 *  every file reaching it (a barrel, maybe under an alias), and only one pair
 *  compares it: a view whose `tsDeclFile` has its own record defers to it, a
 *  pair compared through a view covers that record, and each uncompared
 *  declaration is reported once. `include` seats one declaration on every host
 *  in the module's own file too, so a tag whose declaration site
 *  (`declSiteByTagKey`) was compared under another owner is covered. */
export function uncomparedCallTags(
  tagsByFileName: Map<string, Map<string, Map<string, Map<string, string>>>>,
  used: Map<string, Set<string>>,
  declFileByFileNameOwner: ReadonlyMap<
    string,
    ReadonlyMap<string, ReadonlyMap<string, string>>
  > = new Map(),
  declSiteByTagKey: ReadonlyMap<string, string> = new Map(),
): StaleCallTag[] {
  const compared = new Set<string>();
  const comparedSites = new Set<string>();
  const candidates = new Map<string, StaleCallTag[]>();
  for (const [tsFile, byName] of tagsByFileName) {
    for (const [bodyName, byClass] of byName) {
      const { tsName, ...tsWriter } = tsMemberOf(bodyName);
      for (const [tsClass, calls] of byClass) {
        const tsDeclFile = declFileFor(declFileByFileNameOwner, tsFile, tsName, tsClass);
        const anyOwner = tsClass === "" ? usedForAnyOwner(used, tsFile, bodyName) : undefined;
        const hit =
          anyOwner ??
          used.get(callTagKey(tsFile, tsClass, bodyName)) ??
          used.get(callTagKey(tsFile, "*", bodyName));
        const view = tsDeclFile === undefined ? undefined : callTagKey(tsDeclFile, "", bodyName);
        if (hit !== undefined) {
          compared.add(view ?? callTagKey(tsFile, tsClass, bodyName));
          const site = declSiteByTagKey.get(callTagKey(tsFile, tsClass, bodyName));
          if (site !== undefined) comparedSites.add(site);
          continue;
        }
        if (tsDeclFile !== undefined && tagsByFileName.get(tsDeclFile)?.has(bodyName)) continue;
        const key = view ?? callTagKey(tsFile, tsClass, bodyName);
        if (candidates.has(key)) continue;
        candidates.set(
          key,
          [...calls.keys()].map((call) => ({
            tsFile,
            tsClass,
            tsDeclFile,
            tsName,
            ...tsWriter,
            call,
          })),
        );
      }
    }
  }
  const siteCompared = (t: StaleCallTag): boolean => {
    const site = declSiteByTagKey.get(callTagKey(t.tsFile, t.tsClass, bodyNameOf(t)));
    return site !== undefined && comparedSites.has(site);
  };
  const out = [...candidates]
    .filter(
      ([key, [t]]) =>
        !compared.has(key) &&
        !compared.has(callTagKey(t.tsFile, "", bodyNameOf(t))) &&
        !siteCompared(t),
    )
    .flatMap(([, tags]) => tags);
  return out.sort((a, b) =>
    `${a.tsFile} ${a.tsClass} ${a.tsName} ${a.call}` <
    `${b.tsFile} ${b.tsClass} ${b.tsName} ${b.call}`
      ? -1
      : 1,
  );
}

/** A `@missingRailsCall` tag (RFC 0083) on a COMPARED method whose call is no
 *  longer flagged — the tag's only-shrink half, mirroring the baseline dir's
 *  STALE entries: once the TS body makes the call, the justification must go.
 *  Tags on methods no pair matched are NOT reported: nothing compared them, so
 *  "no longer flagged" would be unknowable rather than true. */
export interface StaleCallTag {
  tsFile: string;
  /** The class that declares the tagged member (`""` for a top-level
   *  function) — the `callTagKey` identity the suppression side is keyed by.
   *  Without it two declarations of one name reachable from `tsFile` share a
   *  retirement key, so retiring a stale tag on one deletes the reviewed
   *  receipt on the other (RFC 0106). */
  tsClass: string;
  /** The file the declaration actually lives in, when trails split the Rails
   *  class into a subdirectory module and it differs from `tsFile`. See
   *  `CallMismatch.tsDeclFile`. */
  tsDeclFile?: string;
  tsName: string;
  /** See `CallMismatch.tsWriter`. */
  tsWriter?: true;
  call: string;
}

// Advisory signature comparison: for a name-matched (ruby, ts) pair whose
// positional-arg ranges don't overlap. Never affects the parity %.
/** A predicate matched by a non-boolean value member — see `predicateKindMismatch`. */
interface PredicateKindMismatch {
  rubyFile: string;
  rubyName: string;
  rubyModule: string;
  tsFile: string;
  tsName: string;
}

interface ArityMismatch {
  rubyFile: string;
  tsFile: string;
  rubyName: string;
  tsName: string;
  rubySig: string;
  tsSig: string;
  rubyRange: ArityRange;
  tsRange: ArityRange;
}

// Advisory parameter-NAME comparison: for a name-matched pair whose signatures
// line up positionally but whose parameters are spelled differently. One row per
// differing POSITION. Never affects the parity %.
interface ParamNameMismatch {
  rubyFile: string;
  rubyModule: string;
  tsFile: string;
  rubyName: string;
  tsName: string;
  position: number;
  rubyParam: string;
  tsParam: string;
}

interface BlockParamMismatch {
  rubyFile: string;
  tsFile: string;
  rubyModule: string;
  rubyName: string;
  tsName: string;
}

interface ParamNameResult {
  /** Pairs whose parameter names were actually compared (i.e. aligned). */
  compared: number;
  /** Pairs with at least one differing position. */
  mismatchedPairs: number;
  mismatches: ParamNameMismatch[];
}

interface ArityResult {
  /** Pairs whose arity was actually compared (skips excluded). */
  compared: number;
  /** Pairs dropped because the RUBY entry is a forwarding-macro placeholder
   *  (`delegate`/unresolved `alias`, see arity.ts `isForwardingRubyEntry`).
   *  Reported so the shrunken `compared` denominator is auditable rather than
   *  silently absorbing the skip. */
  forwardingSkipped: number;
  mismatched: number;
  mismatches: ArityMismatch[];
}

// Advisory option-key comparison: for a name-matched pair where Ruby consumed
// option symbols and TS exposed a checkable options type. Never affects parity.
interface OptionKeyMismatch {
  rubyFile: string;
  tsFile: string;
  rubyModule: string;
  rubyName: string;
  tsName: string;
  missingInTs: string[];
  extraInTs: string[];
}

interface OptionKeyResult {
  compared: number;
  mismatched: number;
  mismatches: OptionKeyMismatch[];
}

// Advisory: a name-matched method's TS body omits calls Rails makes to other
// ported methods. `missing` entries read "ruby_call → tsCandidate|tsCandidate".
interface CallMismatch {
  rubyFile: string;
  tsFile: string;
  rubyName: string;
  tsName: string;
  /** The class declaring `tsName` in `tsFile`, when the file's declarations of
   *  that name resolve to one (see `resolveTsOwner`). `parity:api:build` mints
   *  the tag on that declaration alone. */
  tsClass?: string;
  /** The file `tsName` is DECLARED in, when trails split it out of the file
   *  the Ruby path mirrors — `cache.rb`'s `Store` members live in
   *  `cache/store.ts` while the row stays keyed `cache.ts`. Absent when the
   *  declaration is in `tsFile` itself. See `declFileFor`. */
  tsDeclFile?: string;
  /** Set when the pair is a `set` accessor's body, which shares `tsName` with
   *  its getter (see `tsBodyName`). `parity:api:build` mints on that half alone. */
  tsWriter?: true;
  missing: string[];
  /** The Ruby body's `callReceivers` (RFC 0129) for the flagged calls alone —
   *  what the ruby-compat report (report-ruby-compat.ts) reads to tell which
   *  row a flagged `fetch` belongs to. */
  receivers?: Record<string, string[]>;
}

/**
 * Advisory (RFC 0095): one call site whose ARGUMENTS differ between the Ruby
 * body and the matched TS one. `parity:api:calls` compares the set of call NAMES, so a
 * port that calls `injectJoin` where Rails calls `inject_join` and reorders its
 * arguments reads as identical to it. `call` is the Ruby call name; `class`
 * splits the population the way RFC 0095's rollout gates it — `shape` (count,
 * order, literal values, kwarg keys) and the report-only `naming`.
 */
interface CallArgMismatch {
  rubyFile: string;
  rubyModule: string;
  tsFile: string;
  rubyName: string;
  tsName: string;
  /** See `CallMismatch.tsWriter`. */
  tsWriter?: true;
  call: string;
  class: CallArgClass;
  rubyArgs: string[];
  tsArgs: string[];
  /** A `naming` row's `@missingRailsName` receipts (RFC 0153): the Ruby
   *  identifiers of its differing `ref:` pairs that the declaration receipts. */
  receipts?: string[];
}

type OptionalCall = Omit<CallArgMismatch, "class" | "rubyArgs" | "tsArgs" | "receipts">;

interface CallArgsResult {
  compared: number;
  mismatched: number;
  /** Sites the comparison could not reach, by reason (RFC 0095). The last three
   *  reasons are population the dimension is losing, so a normalization change
   *  that shrinks the comparable set is countable rather than silent. */
  skipped: Record<CallArgSkipReason, number>;
  mismatches: CallArgMismatch[];
  optionalCalls: OptionalCall[];
  /** `@missingRailsArgs` tags on a COMPARED pair that suppressed nothing —
   *  the tag's only-shrink half, read by lint-call-args.ts. */
  staleTags: StaleCallTag[];
  /** `@missingRailsArgs` tags on a declaration no pair compared. */
  uncomparedTags: StaleCallTag[];
  /** The mismatches those tags DID suppress, each with its reason — the
   *  permanence report's population (RFC 0099). */
  suppressed: SuppressedCall[];
  /** `@missingRailsName` tags on a COMPARED pair that matched no naming row. */
  staleNameTags: StaleCallTag[];
}

function emptySkipTally(): Record<CallArgSkipReason, number> {
  return Object.fromEntries(CALL_ARG_SKIP_REASONS.map((r) => [r, 0])) as Record<
    CallArgSkipReason,
    number
  >;
}

// Advisory: a default's or constant's literal value differs for a matched pair.
interface LiteralMismatch {
  rubyFile: string;
  tsFile: string;
  name: string;
  rubyValue: string;
  tsValue: string;
  kind: "default" | "constant";
}

interface LiteralResult {
  compared: number;
  skipped: number;
  mismatched: number;
  mismatches: LiteralMismatch[];
}

interface InheritanceMismatch {
  rubyFqn: string;
  rubyFile: string;
  tsFile: string;
  tsName: string;
  rubySuper: string | null;
  tsSuper: string | null;
  tsChain: string[];
  reason: "super-mismatch" | "ts-class-missing";
}

interface InheritanceResult {
  checked: number;
  matched: number;
  mismatches: InheritanceMismatch[];
}

// Ruby builtin types whose TS equivalent cannot meaningfully extend them
// (e.g. `class X < String`, `class X < Struct.new(...)`, `class X < Module`
// for Ruby metaprogramming primitives). Treat the TS side's choice of
// base class as always matching when Ruby uses one of these.
const RUBY_UNEXTENDABLE_BUILTINS = new Set([
  "String",
  "Struct",
  "Array",
  "Hash",
  "Numeric",
  "Integer",
  "Float",
  "Set",
  "Delegator",
  "SimpleDelegator",
  "Module",
]);

// Ruby builtin exception classes → TS `Error` is the accepted equivalent.
const RUBY_ERROR_BUILTINS = new Set([
  "StandardError",
  "RuntimeError",
  "Exception",
  "ArgumentError",
  "TypeError",
  "NotImplementedError",
  "NameError",
  "NoMethodError",
  "IndexError",
  "KeyError",
  "RangeError",
  "IOError",
  "LoadError",
]);

/**
 * Does `source` reopen `short` inside a `declare module "@blazetrails/…"`
 * block, the TS port of a superclass-less Ruby reopen of another gem's class
 * (`class Mail::Address` in `actionmailbox/lib/action_mailbox/mail_ext/address_equality.rb`),
 * or define a method on it by its constant path
 * (`rbModDefineMethod(Devise.Mapping!, "routes", …)` for `class Devise::Mapping`)?
 */
export function augmentsForeignClass(source: string, short: string): boolean {
  const member = new RegExp(`^\\s*(?:export\\s+)?(?:interface|class)\\s+${short}\\b`, "m");
  for (const block of source.matchAll(/^declare module "@blazetrails\/[^"]*" \{\n([^]*?)^\}/gm)) {
    if (member.test(block[1])) return true;
  }
  return new RegExp(`^rbModDefineMethod\\(\\s*(?:\\w+!?\\.)+${short}!?,`, "m").test(source);
}

/**
 * Does `source` import `short` as a value from another `@blazetrails/…`
 * package? For a Ruby class with no superclass, members or mixins in its file,
 * that import is the port of a reopen that only nests a constant in it
 * (`class GlobalID` around `GlobalID::Railtie` in `globalid/lib/global_id/railtie.rb:9-12`).
 */
export function importsForeignClass(
  source: string,
  short: string,
  info: Pick<ClassInfo, "instanceMethods" | "classMethods" | "includes" | "extends"> &
    Partial<Pick<ClassInfo, "prepends">>,
): boolean {
  if (
    info.instanceMethods.length > 0 ||
    info.classMethods.length > 0 ||
    info.includes.length > 0 ||
    info.extends.length > 0
  )
    return false;
  const specifier = new RegExp(`(?:^|,)\\s*${short}(?:\\s+as\\s+(\\w+))?\\s*(?:,|$)`);
  for (const imported of source.matchAll(/^import \{([^}]*)\} from "@blazetrails\/[^"]*";/gm)) {
    const m = specifier.exec(imported[1]);
    if (!m) continue;
    if ((info.prepends ?? []).length === 0) return true;
    const local = m[1] ?? short;
    return new RegExp(`^prepend\\(${local},`, "m").test(source);
  }
  return false;
}

function shortName(fqn: string | undefined | null): string | null {
  if (!fqn) return null;
  // Ruby uses `::` as the namespace separator; TS extractor stores the
  // raw superclass expression, so `extends globalThis.Error` ends up as
  // `globalThis.Error` — strip either separator to reach the leaf name.
  const delegated = /^DelegateClass\((.+)\)$/s.exec(fqn.trim());
  if (delegated) return shortName(delegated[1]);
  const parts = fqn.split(/::|\./);
  return parts[parts.length - 1] || null;
}

// Trails rename prefixes/suffixes used to disambiguate when a Rails class
// name would collide with a built-in, a TS keyword, or another identifier
// already in scope. Each entry lets `<ruby>` match `<prefix><ruby>` /
// `<ruby><suffix>` on the TS side so the inheritance check sees through the
// alias.
// - `Abstract<X>`: parent import-aliased so an adapter can shadow its name
//   (e.g. PG's `TableDefinition extends TableDefinition`).
// - `Base<X>`: TS-added intermediate base class (`BaseLogSubscriber`,
//   `BaseAbsenceValidator`) — Rails has a single class Trails splits in two.
// - `ActiveModel<X>`: ActiveRecord's `Type::Date` collides with the JS
//   `Date` constructor, so we import the ActiveModel type aliased.
// - `<X>Type` suffix: Trails suffixes attribute-type classes to avoid
//   clashing with the value they represent (e.g. `Json` value vs
//   `JsonType` the cast type).
export const TS_PARENT_ALIASES: { transform: (ruby: string) => string }[] = [
  { transform: (r) => `Abstract${r}` },
  { transform: (r) => `Base${r}` },
  { transform: (r) => `ActiveModel${r}` },
  { transform: (r) => `${r}Type` },
];

export function nameMatches(
  rubyName: string,
  tsName: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
): boolean {
  if (rubyName === tsName) return true;
  if (RUBY_ERROR_BUILTINS.has(rubyName) && tsName === "Error") return true;
  if (
    Object.hasOwn(conventions.tables.tokenRenames, rubyName) &&
    tsName === conventions.tables.tokenRenames[rubyName]
  )
    return true;
  if (
    Object.hasOwn(conventions.tables.tsClassRenames, rubyName) &&
    tsName === conventions.tables.tsClassRenames[rubyName]
  )
    return true;
  for (const { transform } of TS_PARENT_ALIASES) {
    if (tsName === transform(rubyName)) return true;
  }
  return false;
}

/**
 * Ruby inheritance is preserved on the TS side if Ruby's immediate
 * superclass appears *anywhere* in TS's ancestor chain. This accepts
 * Trails' common pattern of inserting an abstract intermediate class
 * (e.g. `TableDefinition extends AbstractTableDefinition extends TableDefinition`).
 */
// Rails classes where the TS port adds an abstract intermediate above
// what Rails treats as the root. Accept null-ruby-super + TS extending
// that intermediate as a matched deviation rather than a fidelity gap.
//
// Keyed by ts class name → ts superclass name that should be accepted.
// - Arel Table/Attribute: Rails has no super (plain object or
//   `Struct.new(...)`), TS roots them at `Node` for uniform AST walking.
const TS_ROOT_INTERMEDIATE = new Map<string, string>([
  ["Table", "Node"],
  ["Attribute", "Node"],
  // `ActiveRecord::Base` has no Ruby super; TS `Base` extends `Model`
  // so the ActiveModel mixin surface is type-visible on subclasses.
  ["Base", "Model"],
  // `ActionController::MimeResponds::Collector` is a plain class in Rails
  // that `include AbstractController::Collector`; TS extends the
  // ActionDispatch `Collector` (re-aliased as `DispatchCollector`) to share
  // the negotiation pipeline.
  ["Collector", "DispatchCollector"],
  // `core_ext/name_error.rb` reopens Ruby's core `NameError`, so the Ruby
  // side records no superclass. TS has no NameError, and trails uses
  // `ReferenceError` as the analogue throughout, so the port declares it.
  ["NameError", "ReferenceError"],
  // `ActiveSupport::Messages::Codec` has no Ruby super; it `include Metadata`
  // and then overrides `use_message_serializer_for_metadata?` with a body that
  // calls `super`. Ruby's include puts the module in the ancestor chain, so TS
  // `Codec extends Metadata` reproduces both the chain and that `super`.
  ["Codec", "Metadata"],
  ["CLI", "Thor"],
]);

/**
 * Resolve the TS class that corresponds to a Ruby class. Tries, in order:
 *
 *   1. The direct short-name match in the expected file.
 *   2. The Trails rename aliases (`Abstract<X>`, `Base<X>`,
 *      `ActiveModel<X>`, `<X>Type`) in the same file.
 *   3. Explicit per-class renames (conventions.tables.tsClassRenames).
 *
 * When both (1) and (2) hit, prefer whichever declares a superclass —
 * TS files sometimes keep a query-value helper under the plain Ruby
 * name while the real Rails-shape class lives under the alias
 * (`oid/range.ts`: the bounds helper `Range` + the OID cast type
 * `RangeType extends ValueType<Range>`).
 */
export function resolveTsClassForRuby(
  short: string,
  expectedFile: string,
  tsByFileName: Map<string, ClassInfo>,
  conventions: Conventions = TRAILS_CONVENTIONS,
): ClassInfo | undefined {
  const direct = tsByFileName.get(`${expectedFile}::${short}`);
  const aliasMatches = TS_PARENT_ALIASES.map(({ transform }) =>
    tsByFileName.get(`${expectedFile}::${transform(short)}`),
  ).filter((c): c is ClassInfo => Boolean(c));

  let resolved = direct;
  if (!resolved) {
    resolved = aliasMatches[0];
  } else if (!resolved.superclass) {
    const withSuper = aliasMatches.find((c) => Boolean(c.superclass));
    if (withSuper) resolved = withSuper;
  }
  if (!resolved) {
    const rename = conventions.tables.tsClassRenames[short];
    if (rename) resolved = tsByFileName.get(`${expectedFile}::${rename}`);
  }
  if (!resolved) {
    const renamed = applyTokenRenames(short, conventions);
    if (renamed !== short) resolved = tsByFileName.get(`${expectedFile}::${renamed}`);
  }
  return resolved;
}

/**
 * The per-file "which class is this file about?" selection used by the
 * inheritance check: the shortest fqn, RUBY_ONLY_CLASSES excluded. A shim we
 * deliberately do not port must not become the one class a file contributes
 * to that check, or the real class in the file is never checked at all —
 * `I18n::JSON` (key_value.rb:8, two segments) would otherwise win over
 * `I18n::Backend::KeyValue` (:68, three) and key_value.rb would contribute
 * nothing.
 *
 * This used to return a second map (`folding`) that named a file's lexical
 * parent so nested classes could be dropped from the population. They are no
 * longer dropped — see {@link collectRubyEntities} — so nothing selects a
 * lexical parent any more.
 */
export function primaryClassesPerFile(
  classes: Record<string, ClassInfo>,
  conventions: Conventions = TRAILS_CONVENTIONS,
): Map<string, string> {
  const inheritance = new Map<string, string>();
  const shorter = (fqn: string, existing: string | undefined) =>
    !existing || fqn.split("::").length < existing.split("::").length;

  for (const [fqn, cls] of Object.entries(classes)) {
    if (!cls.file) continue;
    if (isRubyOnlyClass(fqn, conventions) || isInheritanceSkipClass(fqn, conventions)) continue;
    if (shorter(fqn, inheritance.get(cls.file))) inheritance.set(cls.file, fqn);
  }
  return inheritance;
}

export function superclassesMatch(
  rubySuper: string | null,
  tsChain: string[],
  tsName: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
  constantized = false,
): boolean {
  if (constantized) return tsChain.length > 0;
  // `class X < ::Foo` records the absolute marker; TS names never carry it.
  rubySuper = rubySuper?.replace(/^::/, "") ?? null;
  if (!rubySuper && tsChain.length === 0) return true;
  // `class X < ::BasicObject` (connection_pool/wrapper.rb:2) is a root class,
  // which in TS is a class with no `extends`.
  if (rubySuper === "BasicObject") return tsChain.length === 0;
  // Ruby builtins have no faithful TS superclass; accept whatever TS uses.
  if (rubySuper && RUBY_UNEXTENDABLE_BUILTINS.has(rubySuper)) return true;
  // Rails-idiomatic "plain object" classes extend Arel.Node in TS.
  const expectedIntermediate = TS_ROOT_INTERMEDIATE.get(tsName);
  if (!rubySuper && expectedIntermediate && tsChain.includes(expectedIntermediate)) return true;
  if (!rubySuper || tsChain.length === 0) return false;
  return tsChain.some((ancestor) => nameMatches(rubySuper, ancestor, conventions));
}

/**
 * Comparison bucket a method participates in.
 *   - "all":     default — public + private combined (full surface).
 *                Reported by `pnpm parity:api` with no flags.
 *   - "public":  `--public-only` — drops `internal: true` on both sides
 *                for a contract-only view (matches the historical
 *                default's numbers).
 *   - "private": `--privates-only` — Ruby `private`/`protected` and TS
 *                `private`/`protected`/`#`-prefixed methods only.
 * Exported so compare.test.ts can pin the filter semantics.
 */
export type CompareMode = "public" | "all" | "private";

export function methodInMode(m: MethodInfo, mode: CompareMode): boolean {
  if (mode === "all") return true;
  if (mode === "private") return m.internal === true;
  return m.internal !== true;
}

/**
 * Whether a TS method should be included in the per-file lookup index for a
 * given mode. This is the TS-side counterpart to methodInMode (which filters
 * the Ruby side).
 *
 *   public: only public TS methods — internal helpers must not satisfy Ruby
 *           public method coverage (would inflate scores).
 *   private: ALL TS methods — Rails private methods implemented as exported
 *            TS functions (e.g. exported for wiring) still count as matched.
 *   all:    ALL TS methods — full combined surface, same widening as private.
 */
export function tsShouldIncludeInIndex(m: MethodInfo, mode: CompareMode): boolean {
  return mode === "public" ? !m.internal : true;
}

function nearestNamespaceMatch(
  incName: string,
  contextFqn: string,
  candidates: readonly string[],
): string | undefined {
  const parts = contextFqn.split("::");
  for (let i = parts.length; i > 0; i--) {
    const candidate = `${parts.slice(0, i).join("::")}::${incName}`;
    if (candidates.includes(candidate)) return candidate;
  }
  return undefined;
}

/**
 * Resolve a bare include name (e.g. `"Quoting"`) to the best-matching FQN(s)
 * from the perspective of `contextFqn` (the including class or module).
 *
 * Ruby's constant lookup walks enclosing namespaces outward. Given
 * `ActiveRecord::ConnectionAdapters::AbstractAdapter` including `"Quoting"`,
 * Ruby resolves to `ActiveRecord::ConnectionAdapters::Quoting` — NOT to
 * `ActiveRecord::ConnectionAdapters::PostgreSQL::Quoting` even though both
 * have the same short name. This scoped resolution avoids the false-positive
 * where PostgreSQL-specific methods inflate AbstractAdapter's missing count.
 *
 * A partially-qualified name gets the same walk, keyed on its last segment:
 * `include PostgreSQL::Quoting` inside `module ActiveRecord::ConnectionAdapters`
 * names `ActiveRecord::ConnectionAdapters::PostgreSQL::Quoting`. With no prefix
 * match it falls back to the verbatim name, which is the top-level reading.
 *
 * If only one FQN matches an unqualified short name, that single candidate is
 * returned regardless of context. When multiple candidates exist,
 * namespace-prefix walking picks the nearest enclosing match; if none of the
 * candidates share a namespace prefix with the context the verbatim name is
 * returned — the top-level reading, matching the qualified-name arm.
 *
 * Returns exactly one FQN, because Ruby's constant lookup binds exactly one:
 * lexical scope, then the ancestry chain, then top-level, then `NameError`.
 * The return type is `string` rather than `string[]` to keep that structural.
 *
 * The ANCESTRY step is deliberately not implemented, on a measurement. Ruby
 * binds `class Sub < Base; include Foo` to `Base::Foo` when `Sub`'s own
 * namespaces do not answer `Foo`, and `ClassInfo.superclass` is on the
 * entities both callers iterate, so the step is buildable. Swept over the real
 * `output/rails-api.json` — every `includes`/`extends` site on every class and
 * module of all 15 packages, 784 sites — 280 resolve to a name absent from
 * `rubyPkg.modules` (the case where a missed binding costs expected surface),
 * and for ZERO of them does a walk up the `superclass` chain, trying each
 * ancestor's namespace prefixes, find a module the lexical walk missed. The 11
 * sites where an ancestor's namespace does answer the name — `Arel::Nodes::In`
 * including `FetchAttribute`, `PostgreSQL::TableDefinition` including
 * `ColumnMethods`, `Rails::Command::CredentialsCommand` including
 * `Helpers::Editor` — are every one of them already bound by the lexical walk,
 * because the ancestor shares the includer's own enclosing namespace. So the
 * step would move no method onto any host, and adding it is unexercised
 * machinery. Same disposition PR #5354 gave the ambiguous-fallback arm below;
 * re-measure before building it, rather than assuming it is still empty.
 *
 * Every consumer of `moduleFqnByShort` resolves through here —
 * `flattenIncludedMethodInfos` (expected surface) and `buildModuleIncluderFqns`
 * (where that surface may be implemented). A broader lookup in either one lets
 * a method count as implemented in a file Ruby's constant lookup never binds.
 * That is why the last arm no longer returns the *whole* candidate list
 * ("original behavior, safe fallback"): safe against false negatives, but each
 * extra candidate donates its methods to the expected surface and its
 * includers' files to the search set, so a wrong one is a false match.
 * Measured over the real manifests, that arm never fired — 26 ambiguous
 * unqualified include sites across all 13 packages, every one resolved by the
 * namespace walk — so dropping it moved no method counts. Same false-positive
 * shape PR #5344 removed from the includer graph, where 21 methods were
 * counting as implemented in files Ruby's lookup never reaches.
 *
 * This is the RUBY side, and it needs no declaring-file hint the way the TS
 * superclass/mixin sites do (`resolveEntityByDeclaringFile`). A duplicated
 * short name here is disambiguated by the enclosing namespace, which is
 * exactly how Ruby itself binds it — `ConnectionAdapters::PostgreSQL::Quoting`
 * beats `ConnectionAdapters::Quoting` for a context inside `PostgreSQL::`
 * regardless of which `.rb` either lives in. The TS sites have no namespaces
 * to walk, which is why they need the file.
 */
export function resolveModuleName(
  incName: string,
  contextFqn: string,
  moduleFqnByShort: Map<string, string[]>,
): string {
  // A leading `::` is Ruby's absolute-reference marker, not a namespace
  // qualifier: `include ::Foo` names top-level `Foo` regardless of context.
  if (incName.startsWith("::")) return incName.slice(2);
  if (incName.includes("::")) {
    const candidates = moduleFqnByShort.get(incName.split("::").pop()!) ?? [];
    return nearestNamespaceMatch(incName, contextFqn, candidates) ?? incName;
  }
  const candidates = moduleFqnByShort.get(incName);
  if (!candidates || candidates.length === 0) return incName;
  if (candidates.length === 1) return candidates[0];

  // No prefix match — take the top-level reading, the same fall-through the
  // qualified-name arm above uses.
  return nearestNamespaceMatch(incName, contextFqn, candidates) ?? incName;
}

/** The modules a class's own mixins put in its ancestors, and the ones its superclasses hold. */
function ancestryOf(
  klass: ClassInfo,
  fqn: string,
  rubyPkg: PackageInfo,
  moduleFqnByShort: Map<string, string[]>,
): { inherited: Set<string>; ancestors: ModuleAncestors } {
  const resolve = (incName: string, contextFqn: string) =>
    resolveModuleName(incName, contextFqn, moduleFqnByShort);
  const classFqnByShort = new Map<string, string[]>();
  for (const name of Object.keys(rubyPkg.classes)) {
    const short = name.split("::").pop()!;
    classFqnByShort.set(short, [...(classFqnByShort.get(short) ?? []), name]);
  }
  const inherited = inheritedModules(
    klass,
    fqn,
    rubyPkg.classes,
    rubyPkg.modules,
    resolve,
    (name, ctx) => resolveModuleName(name, ctx, classFqnByShort),
  );
  return {
    inherited,
    ancestors: moduleAncestors(klass, fqn, rubyPkg.modules, resolve, inherited),
  };
}

/** {@link claimsTaggedConstructor} over the ancestry the package records for the Ruby class. */
export function rubyClassClaims(
  fqn: string,
  owner: string,
  tags: readonly InlinedFrom[],
  rubyPkg: PackageInfo,
  moduleFqnByShort: Map<string, string[]>,
): boolean {
  return claimsTaggedConstructor(fqn, owner, tags, () => {
    const klass = rubyPkg.classes[fqn];
    const { ancestors, inherited } = ancestryOf(klass, fqn, rubyPkg, moduleFqnByShort);
    return new Set([...ancestors.prepended, ...ancestors.included, ...inherited]);
  });
}

/**
 * Build the direct `include`/`extend` graph: module FQN → FQNs that mix it in.
 *
 * Downstream this becomes "TS files a module's methods may legitimately live
 * in", so a wrong edge here is a false match, not just noise. `include` names
 * resolve through `resolveModuleName` — the same Ruby constant lookup
 * `flattenIncludedMethodInfos` uses, and the reason both live in this file.
 * The two must never diverge: this builder once resolved unqualified names
 * against the raw short-name map, which made `Rack::Response::Helpers`'
 * `response.ts` an implementation site for `Rack::Request`'s headers even
 * though `class Rack::Request; include Helpers` binds its own nested module.
 */
export function buildModuleIncluderFqns(
  entities: { fqn: string; info: ClassInfo }[],
  moduleFqnByShort: Map<string, string[]>,
): Map<string, Set<string>> {
  const moduleIncluderFqns = new Map<string, Set<string>>();
  for (const { fqn, info } of entities) {
    for (const inc of [
      ...(info.includes || []),
      ...(info.extends || []),
      ...(info.prepends || []),
    ]) {
      const modFqn = resolveModuleName(inc, fqn, moduleFqnByShort);
      const includers = moduleIncluderFqns.get(modFqn) || new Set<string>();
      includers.add(fqn);
      moduleIncluderFqns.set(modFqn, includers);
    }
    // `def self.included(base); base.send :include, Invocation; end`
    // (thor/base.rb:117-121): whatever includes `fqn` includes these too, so
    // `fqn` stands in as their includer and the transitive walk reaches its own.
    for (const hook of [...(info.includedHookMixins ?? []), ...(info.bootMixins ?? [])]) {
      for (const name of hook.names) {
        const modFqn = resolveModuleName(name, fqn, moduleFqnByShort);
        const includers = moduleIncluderFqns.get(modFqn) || new Set<string>();
        includers.add(fqn);
        moduleIncluderFqns.set(modFqn, includers);
      }
    }
  }
  return moduleIncluderFqns;
}

/**
 * Flatten `include`/`extend`-reachable methods onto a host entity.
 *
 * Ruby's `include Mod` flattens Mod's instance methods onto the including
 * class's lookup chain; `extend Mod` flattens them as singleton (class)
 * methods. The api-compare manifest records each entity's *own* declared
 * methods only, so without this expansion `Base.includes = ["Querying"]`
 * doesn't surface `Querying`'s methods as part of `Base`'s expected TS
 * surface — and a Rails class can pass api-compare with the mixin's
 * methods living in some other TS file but never reachable on the host.
 *
 * Only the host's *own* `extend` lands as class methods. Ruby `extend`
 * affects only the receiver's singleton class and does not propagate
 * through `include` chains, so a module's `extend X` (e.g. `module M;
 * extend ActiveSupport::Concern; end`) does NOT give `X`'s methods to
 * a class that does `include M`. (Rails' "class methods via include"
 * pattern is ASC's nested `ClassMethods` submodule, which compare.ts
 * folds into the parent module before this helper runs.) Nested
 * `include` chains do propagate, so a module that includes another
 * module contributes those chained methods to the host as instance
 * methods (or class methods if the host got them via `extend`).
 *
 * Cycles are guarded by `visited`. Modules outside the package are
 * silently skipped — stdlib like `Comparable`/`Enumerable` falls through.
 *
 * `entityFqn` drives namespace-scoped include resolution (see
 * `resolveModuleName`): `AbstractAdapter` including `"Quoting"` resolves
 * only to `ConnectionAdapters::Quoting`, not to adapter-specific siblings.
 */
export function flattenIncludedMethodInfos(
  entity: ClassInfo,
  entityFqn: string,
  rubyPkg: PackageInfo,
  moduleFqnByShort: Map<string, string[]>,
  pkg?: string,
): { instance: MethodInfo[]; klass: MethodInfo[] } {
  const instance: MethodInfo[] = [...entity.instanceMethods];
  const klass: MethodInfo[] = [...entity.classMethods];
  const visited = new Set<string>();

  const walk = (incName: string, asClassMethods: boolean, contextFqn: string): void => {
    const fqn = resolveModuleName(incName, contextFqn, moduleFqnByShort);
    if (visited.has(fqn)) return;
    visited.add(fqn);
    const mod = rubyPkg.modules[fqn] as unknown as ClassInfo | undefined;
    if (!mod) return;
    // A module whose source file we've explicitly declined to port should
    // not contribute its methods to includers either — otherwise an
    // unported mixin (e.g. Railties::ControllerRuntime, included into
    // ActionController via an `on_load` block, not into Railtie itself)
    // leaks expected methods onto the host. See UNPORTED_FILES.
    if (mod.file && isSourceUnported(mod.file, pkg)) return;
    const sink = asClassMethods ? klass : instance;
    for (const m of mod.instanceMethods) sink.push(mod.file ? { ...m, mixinFile: mod.file } : m);
    for (const inc of mod.includes ?? []) walk(inc, asClassMethods, fqn);
  };

  for (const inc of entity.includes ?? []) walk(inc, false, entityFqn);
  for (const ext of entity.extends ?? []) walk(ext, true, entityFqn);
  return { instance, klass };
}

/**
 * Whether an include-credited pair compares a flattened mixin method against
 * an includer's own override.
 *
 * `Redis::Commands` flattens `Hashes#himport_prepare`
 * (`vendor/redis/v6.1.1/lib/redis/commands/hashes.rb:591`) and the arm finds
 * `Redis#himportPrepare` in `redis.ts`, but that member ports `Redis`'s own
 * override (`vendor/redis/v6.1.1/lib/redis.rb:185`), which the file's own
 * bucket already pairs. Holding the override to the mixin body charges it
 * the calls and raises the override does not make.
 */
export function includeCreditPairsAnOverride(
  mixinFile: string | undefined,
  mirrorRubyNames: ReadonlySet<string> | undefined,
  rubyName: string,
): boolean {
  return mixinFile !== undefined && mirrorRubyNames?.has(rubyName) === true;
}

/**
 * Whether an include-credited pair lands on the member the includer got from
 * the mixin's own mirror. That body is compared in the mixin's bucket, against
 * the module's own owner; here it would be read as a member of the includer.
 */
export function includeCreditPairsACopy(
  mixinFile: string | undefined,
  tsDeclFile: string | undefined,
  pkg: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
): boolean {
  return (
    mixinFile !== undefined &&
    tsDeclFile !== undefined &&
    tsDeclFile === rubyFileToTs(mixinFile, pkg, true, conventions)
  );
}

/**
 * Whether a (flattened) Ruby method makes its host a separate owner of the
 * name. A same-file module's body flattened onto its includer is one body,
 * not a second owner: `TestCase::Behavior#controller_class_name` copied onto
 * `TestCase` (actionpack/lib/action_controller/test_case.rb:552) made the one
 * TS member read as ambiguous, and both call gates skipped it.
 */
export function countsAsRubyOwner(rm: { mixinFile?: string }, hostRubyFile: string): boolean {
  return rm.mixinFile !== hostRubyFile;
}

/**
 * Is this flattened mixin method already credited in the file mirroring the
 * mixin's OWN Ruby file, and therefore not a gap in the host's file?
 *
 * Ruby's `include` flattens a module's methods onto every host, and
 * `flattenIncludedMethodInfos` reproduces that — so `PostgreSQL::Quoting#escape_bytea`
 * is expected in `connection_adapters/postgresql/quoting.rb` (where trails
 * ports it, and where it matches) and again in
 * `connection_adapters/postgresql_adapter.rb`, where trails does not repeat it
 * because Rails does not either. The host copy is a duplicate expectation: the
 * same method counted twice in the denominator and once in the numerator.
 *
 * The credit is deliberately narrow. It applies only when the mixin's own Ruby
 * file has a bucket of its own in this run (so the method IS being measured
 * somewhere) and one of its TS candidates really is present in that bucket's
 * mirrored TS file. An unported mixin method is credited nowhere and still
 * lands as missing on the host, which is how `encrypted_attributes?` stayed
 * visible while the other 18 `EncryptableRecord` methods on `base.rb` did not.
 *
 * The host expectation is credited, not dropped: the method stays in the host
 * file's denominator and is reported as a move to the mixin's own TS file, the
 * same accounting the include-chain and misplaced-file arms already use.
 */
export function mixinMethodCreditedToOwnFile(
  rm: { rubyName: string; rubyModule: string; mixinFile?: string },
  hostRubyFile: string,
  pkg: string,
  rubyFileHasBucket: (rubyFile: string) => boolean,
  tsMethodsByFile: ReadonlyMap<string, Set<string>>,
  conventions: Conventions = TRAILS_CONVENTIONS,
): { tsName: string; tsFile: string } | null {
  const mixinFile = rm.mixinFile;
  if (mixinFile === undefined || mixinFile === hostRubyFile) return null;
  if (!rubyFileHasBucket(mixinFile)) return null;
  const candidates = rubyMethodToTsForFqn(rm.rubyModule, rm.rubyName, undefined, pkg, conventions);
  if (candidates === null) return null;
  const tsFile = rubyFileToTs(mixinFile, pkg, true, conventions);
  const mixinTsMethods = tsMethodsByFile.get(tsFile);
  if (mixinTsMethods === undefined) return null;
  const tsName = candidates.find((c) => mixinTsMethods.has(c));
  return tsName === undefined ? null : { tsName, tsFile };
}

/**
 * Is `candidate` the host's own `_x` member rather than the flattened mixin
 * method `x`? `Redis::Commands::Server#client` is credited as `client` in
 * commands/server.ts, so `Redis#_client` (redis.rb:124) is not its port.
 */
export function underscoredHostHomonym(
  candidate: string,
  rubyName: string,
  mixinCredit: { tsName: string } | null,
): boolean {
  return (
    candidate.startsWith("_") &&
    !rubyName.startsWith("_") &&
    mixinCredit !== null &&
    !mixinCredit.tsName.startsWith("_")
  );
}

/**
 * Is this method defined by a *reopening* of the class in another Ruby file,
 * and ported to the TS file mirroring that reopening?
 *
 * Ruby reopens a class across many files but the extractor stamps ONE `file` on
 * the entity, so a class's whole surface buckets under whichever reopening came
 * first. `core_ext/object/acts_like.rb` is the first core_ext file to reopen
 * `Object`, so `blank?` (`core_ext/object/blank.rb:14`), `duplicable?`
 * (`core_ext/object/duplicable.rb:26`) and `instance_values`
 * (`core_ext/object/instance_variables.rb:19`) all land in its bucket — and
 * `RUBY_FILE_TS_OVERRIDES` maps a Ruby file to exactly ONE TS file, so at most
 * one of those three arms could ever be measured against the file trails
 * actually ports it to.
 *
 * So credit each arm to its own reopening's TS file, the same accounting
 * `mixinMethodCreditedToOwnFile` gives an included method. Narrow by
 * construction: the credit only lands when the reopening's mirrored TS file
 * exists in this run AND really defines one of the method's TS candidates. An
 * unported reopening arm (`acts_like?`, duck typing in JS) is credited nowhere
 * and still reports missing.
 */
export function reopeningMethodCreditedToOwnFile(
  rm: { rubyName: string; rubyModule: string; definedInFile?: string },
  hostRubyFile: string,
  pkg: string,
  tsMethodsByFile: ReadonlyMap<string, Set<string>>,
  conventions: Conventions = TRAILS_CONVENTIONS,
): { tsName: string; tsFile: string } | null {
  const definedInFile = rm.definedInFile;
  if (definedInFile === undefined || definedInFile === hostRubyFile) return null;
  const candidates = rubyMethodToTsForFqn(rm.rubyModule, rm.rubyName, undefined, pkg, conventions);
  if (candidates === null) return null;
  const tsFile = rubyFileToTs(definedInFile, pkg, true, conventions);
  const reopeningTsMethods = tsMethodsByFile.get(tsFile);
  if (reopeningTsMethods === undefined) return null;
  const tsName = candidates.find((c) => reopeningTsMethods.has(c));
  return tsName === undefined ? null : { tsName, tsFile };
}

/**
 * The file mirroring the `.rb` that defines this method, when a BODY for it
 * sits there.
 *
 * The include-chain arm credits a flattened expectation through whichever
 * includer names it first, and an includer names every mixin member it types:
 * `declare static modelName` on `Model`, a `validatesAbsenceOf` signature on
 * `interface API`. That declaration is the type-level cost of `include`, not
 * the port. `model_name` is defined by `naming.rb:270` and ported in naming.ts;
 * `validates_acceptance_of` by `validations/acceptance.rb:108`, a reopening of
 * `HelperMethods`, and ported in validations/acceptance.ts. Naming the
 * includer's file as where the member lives tells the reader to move a method
 * out of its Rails file.
 *
 * A bodyless-only presence in the defining file is not a port
 * ({@link declarationOnlyInFile}), so it earns nothing here and the includer's
 * file is still reported.
 */
export function bodyInDefiningFile(
  rm: {
    rubyName: string;
    rubyModule: string;
    mixinFile?: string;
    definedInFile?: string;
    notes?: string;
  },
  hostRubyFile: string,
  pkg: string,
  rubyFileHasBucket: (rubyFile: string) => boolean,
  tsMethodsByFile: ReadonlyMap<string, Set<string>>,
  bodylessOwnersByFile: ReadonlyMap<string, Map<string, Set<string>>>,
  bodiedOwnersByFile: ReadonlyMap<string, Map<string, Set<string>>>,
  aliasNamesByFile?: ReadonlyMap<string, ReadonlySet<string>>,
  conventions: Conventions = TRAILS_CONVENTIONS,
): { tsName: string; tsFile: string } | null {
  const credited =
    mixinMethodCreditedToOwnFile(
      rm,
      hostRubyFile,
      pkg,
      rubyFileHasBucket,
      tsMethodsByFile,
      conventions,
    ) ?? reopeningMethodCreditedToOwnFile(rm, hostRubyFile, pkg, tsMethodsByFile, conventions);
  if (credited === null) return null;
  const declarationOnly = declarationOnlyInFile(
    credited.tsFile,
    credited.tsName,
    bodylessOwnersByFile,
    bodiedOwnersByFile,
    rm.notes,
    aliasNamesByFile,
  );
  return declarationOnly ? null : credited;
}

/**
 * Which cross-file arm credits a method the expected file does not port: the
 * member the move row names (`move`) and the member the pair is compared
 * against (`compared`).
 *
 * - `"include"`: an includer names it. `compared` is the includer's member,
 *   the pair this arm has always measured. `move` is the includer's member
 *   too when no body sits in the defining file: that is drift (the four
 *   `crud.rb` bodies in select-manager.ts) and a relocation. When
 *   {@link bodyInDefiningFile} finds the body, `move` names that member and
 *   file instead and is flagged `inDefiningFile`.
 * - `"mixin"`: ported in the file mirroring the mixin's own `.rb`. `compared`
 *   is null: the same pair is compared in the mixin's own bucket, so a second
 *   run per host double-counts every mismatch.
 * - `"reopening"`: ported in the file mirroring the reopening that defines it,
 *   and compared against that member.
 *
 * `moves.ts` leaves an `inDefiningFile` move out of the relocation plan.
 */
export function crossFileCredit(
  rm: {
    rubyName: string;
    rubyModule: string;
    mixinFile?: string;
    definedInFile?: string;
    notes?: string;
  },
  hostRubyFile: string,
  pkg: string,
  rubyFileHasBucket: (rubyFile: string) => boolean,
  tsMethodsByFile: ReadonlyMap<string, Set<string>>,
  bodylessOwnersByFile: ReadonlyMap<string, Map<string, Set<string>>>,
  bodiedOwnersByFile: ReadonlyMap<string, Map<string, Set<string>>>,
  aliasNamesByFile: ReadonlyMap<string, ReadonlySet<string>> | undefined,
  viaInclude: { tsName: string; tsFile: string } | null,
  conventions: Conventions = TRAILS_CONVENTIONS,
): {
  arm: "include" | "mixin" | "reopening";
  move: { tsName: string; tsFile: string; inDefiningFile: boolean };
  compared: { tsName: string; tsFile: string } | null;
} | null {
  if (viaInclude !== null) {
    const definedIn = bodyInDefiningFile(
      rm,
      hostRubyFile,
      pkg,
      rubyFileHasBucket,
      tsMethodsByFile,
      bodylessOwnersByFile,
      bodiedOwnersByFile,
      aliasNamesByFile,
      conventions,
    );
    return {
      arm: "include",
      move:
        definedIn === null
          ? { ...viaInclude, inDefiningFile: false }
          : { ...definedIn, inDefiningFile: true },
      compared: viaInclude,
    };
  }
  const mixin = mixinMethodCreditedToOwnFile(
    rm,
    hostRubyFile,
    pkg,
    rubyFileHasBucket,
    tsMethodsByFile,
    conventions,
  );
  if (mixin !== null) {
    return { arm: "mixin", move: { ...mixin, inDefiningFile: true }, compared: null };
  }
  const reopening = reopeningMethodCreditedToOwnFile(
    rm,
    hostRubyFile,
    pkg,
    tsMethodsByFile,
    conventions,
  );
  if (reopening === null) return null;
  return { arm: "reopening", move: { ...reopening, inDefiningFile: true }, compared: reopening };
}

/**
 * The TS candidates for a Ruby method, with a MODULE's `new` offered its own
 * member first.
 *
 * `Deduplicable::ClassMethods#new`
 * (`connection_adapters/deduplicable.rb:13-15`) wraps the includer's
 * constructor through `super` and is ported as a `new` member, so it is
 * offered `new` ahead of the includer's `constructor` (`Column`, column.ts).
 */
export function moduleInitializeCandidates(
  rubyName: string,
  ownerIsModule: boolean,
  tsMethods: ReadonlySet<string>,
  candidates: string[],
): string[] {
  if (rubyName === "new" && ownerIsModule && tsMethods.has("new")) return ["new", ...candidates];
  return candidates;
}

/** A Ruby class or module, paired with the fully-qualified name it was found under. */
export interface RubyEntity {
  fqn: string;
  info: ClassInfo;
}

/**
 * The Rails-side population a package contributes: every class, plus every
 * module that carries something (an empty module has no surface to measure).
 *
 * **Nested classes are included.** A class nested inside a same-file parent —
 * `Preloader::Association::LoaderQuery` in preloader/association.rb — used to
 * be skipped here, which dropped it from the population ENTIRELY rather than
 * merely from file pairing: its methods never reached the coverage
 * denominator, so an unported nested class scored as nothing missing (926
 * Ruby methods across 187 classes repo-wide, 518 of them on a class that does
 * have a TS counterpart). Pairing is per FILE and deduped by method name
 * (`dedupeRubyMethodInto`), so a nested class is measured against the same TS
 * file its parent pairs with, and a name both define is still counted once.
 *
 * A `ClassMethods` submodule is folded into its parent module's class methods
 * first — Ruby's `included do extend ClassMethods end` shape — and then
 * dropped, since the parent now accounts for it. That fold MUTATES the parent
 * entry in `rubyPkg`, matching how the caller has always consumed it.
 */
export function collectRubyEntities(rubyPkg: PackageInfo): RubyEntity[] {
  const allRuby: RubyEntity[] = [];

  for (const [fqn, info] of Object.entries(rubyPkg.classes)) {
    allRuby.push({ fqn, info: info });
  }

  const classMethodModuleFqns = new Set<string>();
  for (const [fqn, info] of Object.entries(rubyPkg.modules)) {
    if (!fqn.endsWith("::ClassMethods")) continue;
    const parentFqn = fqn.replace(/::ClassMethods$/, "");
    const parentMod = rubyPkg.modules[parentFqn] as unknown as ClassInfo | undefined;
    if (parentMod) {
      const mod = info;
      for (const m of mod.instanceMethods) {
        if (!parentMod.classMethods.some((pm: MethodInfo) => pm.name === m.name)) {
          parentMod.classMethods.push(m);
        }
      }
      classMethodModuleFqns.add(fqn);
    }
  }

  for (const [fqn, info] of Object.entries(rubyPkg.modules)) {
    const mod = info;
    if (classMethodModuleFqns.has(fqn)) continue;
    if (
      mod.instanceMethods.length === 0 &&
      mod.classMethods.length === 0 &&
      mod.includes.length === 0 &&
      mod.extends.length === 0
    ) {
      continue;
    }
    allRuby.push({ fqn, info: mod });
  }

  return allRuby;
}

/**
 * Split an entity's methods out of its home-file bucket for every file that
 * reopens it.
 *
 * Ruby reopens a class/module across many files, but the extractor stamps ONE
 * `file` on the entity — where its first method was defined — so by default
 * every later file's methods are measured against that file's TS counterpart.
 * For `ActiveSupport::Inflector` that means `inflector/methods.rb`'s 20 methods
 * are looked for in `inflector/inflections.ts` and reported missing forever.
 * A reopening file gets its own bucket instead, holding only the methods it
 * defines. Splits carry no `includes`/`extends`: the include-flattened methods
 * belong to the home bucket, not to every file the entity is reopened in.
 *
 * The Ruby extractor records a per-METHOD `file`, so every reopening is
 * splittable, and the split is unconditional (RFC 0126). It used to need an
 * explicit `RUBY_FILE_TS_OVERRIDES` mapping, which made the unmapped
 * reopenings invisible twice over: `module ARTest` opens in
 * `test/support/config.rb` and reopens in `connection.rb`, so all seven of its
 * methods were held against `config.ts` — `connection_name`,
 * `test_configuration_hashes` and `connect` read as MISSING although
 * `support/connection.ts` ports and exports each — and `connection.rb` never
 * appeared as a compared file at all, inflating `files N/N`.
 *
 * A reopening file declared unported (UNPORTED_FILES) is split for the same
 * reason with the opposite outcome: only a file that owns a bucket can be
 * excluded by `isSourceUnported`, which the caller consults per bucket. Without
 * the split, `version.rb`'s `.version` would sit in `active_record.rb`'s bucket
 * and read as missing however the exclusion is spelled.
 */
export function splitOverriddenFileBuckets(entity: RubyEntity): RubyEntity[] {
  const home = entity.info.file || "unknown.rb";
  const allMethods = [...entity.info.instanceMethods, ...entity.info.classMethods];
  const splitFiles = new Set(
    allMethods.map((m) => m.file).filter((f): f is string => f !== undefined && f !== home),
  );
  if (splitFiles.size === 0) return [entity];

  const inSplit = (m: MethodInfo) => m.file !== undefined && splitFiles.has(m.file);
  const out: RubyEntity[] = [
    {
      fqn: entity.fqn,
      info: {
        ...entity.info,
        instanceMethods: entity.info.instanceMethods.filter((m) => !inSplit(m)),
        classMethods: entity.info.classMethods.filter((m) => !inSplit(m)),
      },
    },
  ];
  for (const file of splitFiles) {
    out.push({
      fqn: entity.fqn,
      info: {
        ...entity.info,
        file,
        includes: [],
        extends: [],
        instanceMethods: entity.info.instanceMethods.filter((m) => m.file === file),
        classMethods: entity.info.classMethods.filter((m) => m.file === file),
      },
    });
  }
  return out;
}

/**
 * Whether `m` is a class module's getter over the column it is named for. A
 * column's reader keeps the column's own snake_case name, so Ruby's
 * `def otp_secret` reading `self[:otp_secret]` ports as `get otp_secret()`. A
 * `declare`d column carries `attributeReader` too, but has no body to call from.
 */
export function overridesColumnReader(m: MethodInfo): boolean {
  return m.attributeReader === true && m.calls !== undefined;
}

/**
 * `rubyMethodToTs`, plus the OPERATOR spellings pinned per declaring Ruby class
 * in `OPERATOR_SPELLING_BY_FQN` (`operator-order-spelling.ts`).
 *
 * `rubyMethodToTs` returns `null` for every member of `OPERATORS` — they carry
 * no canonical camelCase spelling — so an operator is dropped from the expected
 * set entirely: a faithful port (`Arel::Math#+` → `math.ts` `add`) earns no
 * matched credit, and an unported one is invisible rather than missing. The
 * pinned table is the safe subset: each entry was verified against BOTH the
 * Rails source position and the TS member, so a pinned operator is a real,
 * locatable port. An operator with no entry keeps the old behaviour — still
 * `null`, still neither expected nor reported missing — so no total can fall.
 */
export function rubyMethodToTsForFqn(
  fqn: string,
  name: string,
  siblingRubyNames?: ReadonlySet<string>,
  pkg?: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
): string[] | null {
  return operatorSpelling(fqn, name) ?? rubyMethodToTs(name, siblingRubyNames, pkg, conventions);
}

/**
 * Dedup expected Ruby methods by (level, Ruby method name) — NOT first TS
 * candidate, and NOT name alone: `ClassMethods#attribute_method?` and the
 * instance `attribute_method?` (attribute_methods.rb:224, :470) are two
 * methods, and keying on the name let either TS member satisfy both. Two distinct Ruby methods can produce the same first TS
 * candidate (`is_number?` and `number?` both → `"isNumber"`); keying
 * by the TS candidate would silently drop the second method from the
 * expected set. Caller supplies a per-file `seen` map (keyed by method
 * name); this helper just records the first sighting and ignores
 * subsequent ones, matching the original per-file dedup behavior with
 * a different key. Skips methods with no TS-candidate mapping
 * (operators, SKIP list).
 */
export function dedupeRubyMethodInto(
  seen: Map<string, SeenRubyMethod>,
  rm: MethodInfo,
  itemFqn: string,
  rubyFile?: string,
  klass = false,
  pkg?: string,
  conventions: Conventions = TRAILS_CONVENTIONS,
): void {
  const tsMirrorNames =
    rubyFile === undefined ? null : scopedSkipMirrorName(rm.name, rubyFile, pkg, conventions);
  if (
    tsMirrorNames === null &&
    rubyMethodToTsForFqn(itemFqn, rm.name, undefined, pkg, conventions) === null
  ) {
    return;
  }
  if (isRubyOnlyClass(itemFqn, conventions)) return;
  if (
    rubyFile !== undefined &&
    tsMirrorNames === null &&
    isScopedSkip(rm.name, rubyFile, pkg, conventions)
  )
    return;
  const level = rubyOwnerSeat(itemFqn, klass);
  const key = rubyLevelKey(level, rm.name);
  if (!seen.has(key)) {
    seen.set(key, {
      level,
      ...(tsMirrorNames === null ? {} : { tsMirrorNames }),
      rubyName: rm.name,
      rubyModule: itemFqn,
      notes: rm.notes,
      mixinFile: rm.mixinFile,
      definedInFile: rm.file,
      generated: isGeneratedEntry(rm),
    });
  } else if (!isGeneratedEntry(rm)) {
    seen.get(key)!.generated = false;
  }
}

/**
 * Whether a Ruby macro defines the method (`attr_accessor`, `Struct.new`,
 * `scope`, `delegate`, `alias`, a looped `define_method`) rather than a `def`.
 * Its port is as generated as it is, so a `declare` class property is the one
 * static form it can have ({@link declarationOnlyInFile}). A looped
 * `define_method` has a Ruby body, but its port assigns under the same computed
 * name, which ties no TS body to this one. A literal `define_method` is a `def`.
 */
export function isGeneratedEntry(rm: Pick<MethodInfo, "bodyDigest" | "looped">): boolean {
  return rm.bodyDigest === undefined || rm.looped === true;
}

/**
 * Whether `tsName` already answers another of the file's copy hooks
 * (`COPY_HOOKS`). `initialize_copy` and `initialize_dup` may each be ported
 * as either spelling or as an own `dup`, so without the claim one TS `dup`
 * would credit both Ruby hooks.
 */
export function copyHookClaimed(
  rubyName: string,
  tsName: string,
  claims: ReadonlySet<string>,
): boolean {
  return COPY_HOOKS.has(rubyName) && claims.has(tsName);
}

/**
 * The `seen` key for a Ruby method at one level: `self.foo` for the singleton
 * seat, bare `foo` for the instance seat — Ruby's own `def self.foo` / `def foo`
 * spellings, so a file declaring both keeps two expected rows.
 */
export function rubyLevelKey(level: OwnerSeat, name: string): string {
  return level === "class" ? `self.${name}` : name;
}

const DENOMINATOR_BUCKETS = [
  "excludedFile",
  "rowlessFile",
  "globalSkip",
  "scopedSkip",
  "operator",
  "sameNameCollapse",
  "ownRow",
] as const;
type DenominatorBucket = (typeof DENOMINATOR_BUCKETS)[number];

/**
 * Where a package's Ruby definitions went on the way to `totalMethods`, each
 * in the first `DENOMINATOR_BUCKETS` bucket that applies. Include-flattened
 * host copies are not definitions. Report-only (RFC 0156).
 */
export type DenominatorBreakdown = Record<DenominatorBucket | "definitions", number>;

export function rubyDefinitionBreakdown(
  allRuby: readonly RubyEntity[],
  pkg: string,
  inMode: (m: MethodInfo) => boolean,
  conventions: Conventions = TRAILS_CONVENTIONS,
): DenominatorBreakdown {
  const byFile = new Map<string, { buckets: DenominatorBucket[]; seen: Set<string> }>();
  for (const entity of allRuby) {
    for (const { fqn, info } of splitOverriddenFileBuckets(entity)) {
      const file = info.file || "unknown.rb";
      const tally = byFile.get(file) ?? { buckets: [], seen: new Set<string>() };
      byFile.set(file, tally);
      for (const [methods, klass] of [
        [info.instanceMethods, false],
        [info.classMethods, true],
      ] as const) {
        for (const rm of methods.filter(inMode)) {
          tally.buckets.push(
            rubyDefinitionBucket(rm.name, fqn, file, klass, tally.seen, pkg, conventions),
          );
        }
      }
    }
  }
  const breakdown = Object.fromEntries(
    ["definitions", ...DENOMINATOR_BUCKETS].map((b) => [b, 0]),
  ) as DenominatorBreakdown;
  for (const [file, { buckets }] of byFile) {
    const excluded = isSourceUnported(file, pkg);
    const rowless = !buckets.includes("ownRow");
    for (const bucket of buckets) {
      breakdown.definitions++;
      breakdown[excluded ? "excludedFile" : rowless ? "rowlessFile" : bucket]++;
    }
  }
  return breakdown;
}

function rubyDefinitionBucket(
  name: string,
  fqn: string,
  file: string,
  klass: boolean,
  seen: Set<string>,
  pkg: string,
  conventions: Conventions,
): DenominatorBucket {
  const tsMirrorNames = scopedSkipMirrorName(name, file, pkg, conventions);
  if (
    tsMirrorNames === null &&
    rubyMethodToTsForFqn(fqn, name, undefined, pkg, conventions) === null
  ) {
    return OPERATORS.has(name) ? "operator" : "globalSkip";
  }
  if (isRubyOnlyClass(fqn, conventions)) return "rowlessFile";
  if (tsMirrorNames === null && isScopedSkip(name, file, pkg, conventions)) return "scopedSkip";
  const key = rubyLevelKey(rubyOwnerSeat(fqn, klass), name);
  if (seen.has(key)) return "sameNameCollapse";
  seen.add(key);
  return "ownRow";
}

/**
 * How `tsFile` declares `tsName` for a Ruby method at `level`: `"seat"` when
 * some owner states that seat (a static is the class seat, an instance member
 * the instance seat — see `tsOwnerSeat`), `"neutral"` when the only fitting
 * declaration states no seat (a top-level `this`-typed function, or an owner
 * whose seat cannot be told), `undefined` when every owner is on the other
 * seat. A name with no recorded owner is not second-guessed.
 *
 * Consulted only where a file expects the name at BOTH levels. A neutral
 * declaration is one TS member, so it answers the first-sighted row only:
 * `attribute_methods.rb` defines `attribute_method?` on the instance (:499)
 * and in `ClassMethods` (:224), and one top-level `isAttributeMethod` cannot
 * port both. Once the other row holds it, neither a later candidate spelling
 * nor an includer re-exposing it (base.ts) counts unless it is on this seat.
 */
export function tsDeclaresOnLevel(
  level: OwnerSeat,
  tsOwners: ReadonlySet<string> | undefined,
  staticOwners: ReadonlySet<string> | undefined,
  instanceOwners: ReadonlySet<string> | undefined,
): "seat" | "neutral" | undefined {
  if (tsOwners === undefined || tsOwners.size === 0) return "neutral";
  let neutral = false;
  for (const owner of tsOwners) {
    if (tsOwnerOnBothSeats(owner, staticOwners, instanceOwners)) return "seat";
    const seat = owner === "" ? undefined : tsOwnerSeat(owner, staticOwners, instanceOwners);
    if (seat === level) return "seat";
    if (seat === undefined) neutral = true;
  }
  return neutral ? "neutral" : undefined;
}

/**
 * Whether one TS owner declares `tsName` as a static AND as an instance member:
 * the faithful `class_attribute` / `cattr_accessor` port, `static x` beside the
 * prototype reader `classAttribute()` installs (`class-attribute.ts`), which is
 * the pair Ruby defines (`core_ext/class/attribute.rb:80-84`). `tsOwnerSeat`
 * answers `undefined` for it, since no ONE seat is stated, but it states both,
 * so each level's row is on its seat. A top-level function (`""`) and an owner
 * recorded on neither seat stay neutral.
 */
export function tsOwnerOnBothSeats(
  tsOwner: string,
  staticOwners: ReadonlySet<string> | undefined,
  instanceOwners: ReadonlySet<string> | undefined,
): boolean {
  return (
    tsOwner !== "" &&
    tsOwner !== "ClassMethods" &&
    tsOwner !== "InstanceMethods" &&
    (staticOwners?.has(tsOwner) ?? false) &&
    (instanceOwners?.has(tsOwner) ?? false)
  );
}

/**
 * Whether an includer's declaration can credit a row whose name the Ruby file
 * expects at BOTH levels: a declaration on the row's seat can, one on the
 * opposite seat cannot, and a seat-neutral one can only while the file's own
 * seat-neutral port has not already answered the other row (base.ts's
 * `isAttributeMethod: _isAttributeMethod` re-exposes attribute-methods.ts's).
 */
export function includerAdmitsOnLevel(
  declared: "seat" | "neutral" | undefined,
  neutralTaken: boolean,
): boolean {
  if (declared === "seat") return true;
  return declared === "neutral" && !neutralTaken;
}

/**
 * The key a Ruby body is looked up by when one Ruby file defines a name more
 * than once: its declaring owner AND its level. The `ClassMethods` fold puts
 * `attribute_methods.rb`'s class `attribute_method?` (:224) and instance one
 * (:499) on the same owner, so the owner alone would hand both matched pairs
 * the first body.
 */
export function rubyBodyKey(owner: string, level: OwnerSeat, name: string): string {
  return `${owner}\u0000${rubyLevelKey(level, name)}`;
}

/**
 * Whether trails lacks `tsNames` on that seat of `owner` though a sibling owner in the same Ruby file has it: the
 * TS file holds a plain class of the owner's short name, no declaration of that class or of an
 * ancestor has the member, and no function or mixin object there has it. The rest reads as ported.
 * `resolve` gives an ancestor's declarations in the file that holds them; one it cannot follow
 * reads as ported. A mixin edge does not say whether it was `include()` or `extend()`, so a member
 * on either seat of a mixin counts, and an `implements` clause (`includes`) gives no body.
 */
export function ownerLacksPort(
  owner: string,
  level: OwnerSeat,
  tsNames: readonly string[],
  entities: readonly ClassInfo[],
  functions: readonly MethodInfo[] = [],
  resolve: (name: string, child: ClassInfo, declFile?: string) => readonly ClassInfo[] = () => [],
): boolean {
  const isNamed = (list: readonly MethodInfo[]) => list.some((m) => tsNames.includes(m.name));
  const mixins = entities
    .filter((e) => e.synthesizedMixin || e.objectLiteral)
    .flatMap((e) => [...e.instanceMethods, ...e.classMethods]);
  if (tsNames.includes("constructor") || isNamed([...functions, ...mixins])) return false;
  const seen = new Set<ClassInfo>();
  const lacks = (own: readonly ClassInfo[], isMixin: boolean): boolean => {
    if (own.length === 0 || own.some((e) => e.declaredAsNamespace)) return false;
    return own.every((e) => {
      if (seen.has(e)) return true;
      seen.add(e);
      if ((isMixin || level === "class") && isNamed(e.classMethods)) return false;
      if ((isMixin || level === "instance") && isNamed(e.instanceMethods)) return false;
      const isStruct = e.superclass?.startsWith("Struct.new(");
      const parent = isStruct ? undefined : e.superclass;
      return (
        (!parent || lacks(resolve(shortName(parent)!, e, e.superclassFile), isMixin)) &&
        e.extends.every((name) => lacks(resolve(name, e, e.extendsFiles?.[name]), true))
      );
    });
  };
  const own = entities.filter((e) => e.name === owner.split("::").at(-1));
  if (own.every((e) => e.isInterface || e.declaredAsNamespace || e.objectLiteral)) return false;
  return lacks(own, false);
}

/** One deduped Ruby method expected from a Ruby file (see `dedupeRubyMethodInto`). */
export interface SeenRubyMethod {
  /** The seat Ruby defines it on — the other half of the dedup key. */
  level?: OwnerSeat;
  rubyName: string;
  rubyModule: string;
  /** The Ruby extractor's classification — `"class_attribute"` for an `mattr_accessor`/`class_attribute`-generated reader. */
  notes?: string;
  /** Set when the first sighting came in through `include`/`extend` — see `mixinMethodCreditedToOwnFile`. */
  mixinFile?: string;
  /** The Ruby file that actually defines it — see `reopeningMethodCreditedToOwnFile`. */
  definedInFile?: string;
  /** See {@link isGeneratedEntry}. */
  generated?: boolean;
  /** A scoped skip's `tsMirrorName` spellings, which replace the mapped candidates. */
  tsMirrorNames?: string[];
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/**
 * Pick the best candidate sibling TS file for a Ruby file whose
 * expected TS path doesn't exist. Returns the path, or null if no
 * cluster meets all three thresholds:
 *
 * 1. Absolute floor (`MISPLACED_MIN_HITS`, currently 3) — at least
 *    this many of the Ruby file's candidate method names appear.
 *    Filters out 1- or 2-method noise hits.
 * 2. Coverage floor (`bestCount * 2 >= rubyMethodCount`) — the
 *    cluster covers at least 50% of the Ruby file's expected methods.
 * 3. Separation (`bestCount >= secondCount * 2`) — the leader has at
 *    least 2× the runner-up's hits. Without this, a Ruby file whose
 *    methods are evenly scattered across many TS files (generic names
 *    like `name`/`value`/`run`) would arbitrarily latch onto whichever
 *    file iterated first.
 *
 * All three together rule out the `deprecator.rb ↦ migration.ts`
 * pattern observed during development: 3 hits but only 43% coverage
 * and no separation from the noise floor.
 *
 * The package barrel (`index.ts`) is dropped from the vote before any of the
 * three run. It re-exports the whole package, so it contains a candidate for
 * essentially every name and clears all three thresholds whenever a real file
 * would — and then the bucket's methods are compared against whichever
 * same-named symbol the barrel happens to re-export, which is unrelated to the
 * port (PR #6225: `core_ext/object/acts_like.rb` landed on
 * `activesupport/lib/index.ts`, so Ruby `Object#as_json` was compared against
 * `TimeWithZone#asJson`). A barrel is a re-export site, never a port location;
 * a bucket that genuinely lives there is spelled out in
 * `RUBY_FILE_TS_OVERRIDES`, which is the direct-match path and does not come
 * through here.
 *
 * A bucket registered in `NAME_COLLISION_CLUSTERS` is dropped before the vote
 * for the same reason the barrel is: its hits are a coincidence of method
 * names, not a port.
 */
export const MISPLACED_MIN_HITS = 3;

/**
 * True for the package barrel — `index.ts` at the package `src` root. Paths in
 * `fileHits` are package-src relative, so the barrel is exactly `"index.ts"`;
 * directory barrels keep their vote, since some of them (`encryption/index.ts`)
 * carry ported bodies rather than only re-exports.
 */
function isPackageBarrel(file: string): boolean {
  return file === "index.ts";
}

/**
 * Buckets whose cluster is a pure name collision: every hit is a TS method that
 * belongs to an unrelated entity and happens to share a Ruby name, so the
 * bucket has no port at all and must read as missing rather than partly ported.
 * Keyed `<package>:<ruby file>`. Only-shrink: a row leaves when the file is
 * ported, never when a better justification is found for keeping it.
 */
export const NAME_COLLISION_CLUSTERS: ReadonlySet<string> = new Set<string>();

/**
 * Whether a Ruby file has SOME real TS counterpart the compare can point at:
 * either its mirrored `expectedTsFile` exists, or the misplaced-cluster vote
 * found the sibling file its port actually landed in.
 *
 * Cross-file credit — the include chain and the mixin/reopening arms — is gated
 * on this. Those arms all say "the member is ported, just in another file", which is only meaningful when this Ruby file is ported at
 * all. Without the gate a Ruby file with a 0-line port accumulates `matched`
 * from unrelated files that happen to define a TS name equal to one of its Ruby
 * member names — `active_support/execution_wrapper.rb` read as `matched: 2`
 * with no `ExecutionWrapper` anywhere in the tree, and every `helpers/tags/*.rb`
 * bucket read as ~36 matched off the ActionView helper modules. `matched` must
 * mean "a TS member the compare can point at in a file that maps to this Ruby
 * file"; an unmapped file's members are missing, and read as missing.
 *
 * Every credit arm after the same-file direct match is cross-file — the include
 * chain, the mixin/reopening arms and the misplaced-cluster fallback — so `main`
 * short-circuits all of them to `missing` when this returns false.
 */
export function rubyFileHasTsCounterpart(
  tsFileExists: boolean,
  misplacedActualFile: string | null,
): boolean {
  return tsFileExists || misplacedActualFile !== null;
}

export function selectMisplacedFile(
  fileHits: Map<string, number>,
  rubyMethodCount: number,
  bucketKey?: string,
): string | null {
  if (bucketKey !== undefined && NAME_COLLISION_CLUSTERS.has(bucketKey)) return null;
  let bestFile: string | null = null;
  let bestCount = 0;
  let secondCount = 0;
  for (const [f, c] of fileHits) {
    if (isPackageBarrel(f)) continue;
    if (c > bestCount) {
      secondCount = bestCount;
      bestFile = f;
      bestCount = c;
    } else if (c > secondCount) {
      secondCount = c;
    }
  }
  if (!bestFile) return null;
  if (bestCount < MISPLACED_MIN_HITS) return null;
  if (bestCount * 2 < rubyMethodCount) return null;
  if (bestCount < secondCount * 2) return null;
  return bestFile;
}

/**
 * Build a name → ClassInfo[] map for `pkg`, unioning in entities from every
 * @blazetrails/* dependency so the inheritance walker can cross package
 * boundaries (e.g. AR Base extends AM Model).
 */
/**
 * api-compare keys of a package's `@blazetrails/*` deps (incl. peer deps), from
 * its package.json. Inheritance/mixin walks cross these boundaries (AR `Base
 * extends` AM `Model`), so the entity index and the arity candidate pool both
 * key on this set. Returns [] if package.json can't be read.
 */
export function blazetrailsDepKeys(
  pkg: string,
  pkgJsonPath: string = path.join(packageRootDir(pkg), "package.json"),
): string[] {
  if (!fs.existsSync(pkgJsonPath)) return [];
  try {
    const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8")) as Record<
      string,
      Record<string, string>
    >;
    const allDeps = {
      ...(pkgJson["dependencies"] ?? {}),
      ...(pkgJson["peerDependencies"] ?? {}),
    };
    const keys: string[] = [];
    for (const dep of Object.keys(allDeps)) {
      if (!dep.startsWith("@blazetrails/")) continue;
      const depDir = dep.replace("@blazetrails/", "");
      // A single npm package may map to multiple api-compare keys
      // (e.g. actionpack → actiondispatch + actioncontroller).
      for (const depKey of DIR_TO_PACKAGES[depDir] ?? [depDir]) {
        if (depKey !== pkg && !TEST_SUPPORT_PACKAGES.has(depKey)) keys.push(depKey);
      }
    }
    // A test-support package shares its container's npm package, so the
    // container never shows up as a dependency — add it explicitly, or helpers
    // that extend a Rails class (FakeAdapter → AbstractAdapter) resolve
    // against nothing.
    const dirName = PACKAGE_DIR_OVERRIDES[pkg] ?? pkg;
    if (TEST_SUPPORT_PACKAGES.has(pkg) && dirName !== pkg) keys.push(dirName);
    return keys;
  } catch {
    return []; // Non-fatal: fall back to same-package only.
  }
}

/**
 * Index the package's TS entities by short name, then its blazetrails deps',
 * so a superclass / include-edge walk can cross a package boundary.
 *
 * `foreign` is filled with every entity a DEP package contributed — the
 * candidates {@link resolveEntityByDeclaringFile} must not rank by path.
 */
export const isFixture = (e: ClassInfo) =>
  (e.file ?? "").includes("__fixtures__") || (e.file ?? "").startsWith("tsc-wrapper/");

/** A dependency's package: unscoped in `packages`, scoped under `depPackages`. */
export function depPackageOf(ts: ApiManifest, depKey: string): PackageInfo | undefined {
  return ts.packages[depKey] ?? ts.depPackages?.[depKey];
}

/** What one package's members record under their names, for itself and each dependent (RFC 0126). */
export interface MemberNames {
  params: Map<string, ParamInfo[][]>;
  /** The calls of every body of a name, by {@link tsBodyName}, and those its bodies negate, unmarked. */
  calls: Map<string, Set<string>>;
  negatedCalls: Map<string, Set<string>>;
}

export function memberNamesOf(
  info: PackageInfo,
  includes: (m: MethodInfo) => boolean,
): MemberNames {
  const names: MemberNames = { params: new Map(), calls: new Map(), negatedCalls: new Map() };
  const entities = [...Object.values(info.classes), ...Object.values(info.modules)];
  for (const m of [
    ...entities.flatMap((entity) => [...entity.instanceMethods, ...entity.classMethods]),
    ...Object.values(info.fileFunctions ?? {}).flat(),
  ]) {
    if (!includes(m)) continue;
    if (!isTestHelperFile(m.file ?? "")) {
      const params = names.params.get(m.name) ?? [];
      params.push(m.params, ...(m.aliasParams ? [m.aliasParams] : []));
      names.params.set(m.name, params);
    }
    if (m.calls === undefined) continue;
    const bodyName = tsBodyName(m.name, m.writer === true);
    const { calls, negated } = partitionNegatedCalls(m.calls);
    const union = names.calls.get(bodyName) ?? new Set<string>();
    for (const c of calls) union.add(c);
    names.calls.set(bodyName, union);
    const negatedUnion = names.negatedCalls.get(bodyName) ?? new Set<string>();
    for (const c of negated) negatedUnion.add(c);
    names.negatedCalls.set(bodyName, negatedUnion);
  }
  return names;
}

export function buildEntitiesByName(
  pkg: string,
  ts: ApiManifest,
  foreign?: Set<ClassInfo>,
  pkgOf?: Map<ClassInfo, string>,
  depKeys: readonly string[] = blazetrailsDepKeys(pkg),
): Map<string, ClassInfo[]> {
  const map = new Map<string, ClassInfo[]>();

  const addPkg = (pkgKey: string) => {
    const p = pkgKey === pkg ? ts.packages[pkgKey] : depPackageOf(ts, pkgKey);
    if (!p) return;
    for (const entity of [...Object.values(p.classes), ...Object.values(p.modules)]) {
      if (isFixture(entity)) continue;
      pkgOf?.set(entity, pkgKey);
      if (pkgKey !== pkg) foreign?.add(entity);
      const list = map.get(entity.name) ?? [];
      list.push(entity);
      map.set(entity.name, list);
    }
  };

  // Always include the current package first so same-package candidates beat
  // cross-package ones in the proximity tie-breaker.
  addPkg(pkg);
  for (const depKey of depKeys) addPkg(depKey);

  return map;
}

/**
 * Pick the entity a superclass / include-edge short name refers to.
 *
 * TS records both by their BARE short name, and sibling adapter directories
 * declare same-named entities (`SchemaStatements` lives under
 * `connection-adapters/abstract/`, `postgresql/` and `sqlite3/`). The extractor
 * therefore also records the file the name resolved to — `superclassFile` for
 * an `extends` clause, `extendsFiles[name]` for an `include()`/`extend()` edge
 * — and an exact match on it wins outright. `declFile` is absent only when the
 * symbol resolved outside the package's `src` (a dep package, a mixin-factory
 * call), and then we fall back to file-path proximity: most shared leading
 * directory segments with the child, self excluded.
 *
 * Proximity only decides when it actually separates the candidates. Several
 * candidates sharing ZERO leading segments with the child are not ranked at
 * all, and the old `candidates[0]` fallback bound whichever one the extractor
 * happened to enumerate first — order-dependent, silent, and wrong: naming the
 * CSP mixin `Request` (its Rails name) in `http/content-security-policy.ts`
 * flipped `testing/test-request.ts`'s parent off `http/request.ts` and dropped
 * `test_request.rb` from 13 matched methods to 9 with no warning (PR #5405).
 * So an unseparated tie resolves to nothing, the way `includeGraphEntities`
 * drops an edge name that resolves to more than one entity, and `onAmbiguous`
 * reports it (RFC 0126). A tie at a POSITIVE score keeps its winner: those
 * candidates do share a directory prefix with the child, which is the signal
 * this heuristic exists to read; only a tie at zero is pure enumeration order.
 *
 * `declFile` also arrives in two RESOLVED-but-not-here spellings, which the
 * heuristic must not confuse with an absent one (RFC 0126). `external:` says
 * the name bound a TypeScript lib global or a node_modules type, so no package
 * entity is it and the walk follows nothing — silently, because a
 * `class X extends Error` in an ambiguity warning is noise nobody can act on.
 * `pkg:<package>:<path>` says it bound another workspace package, and
 * `packageOf` is what separates that package's `model.ts` from this one's.
 *
 * `isForeign` marks a candidate a DEP package contributed. A dep's path is
 * relative to ITS OWN src dir, so a shared prefix with the child is a
 * coincidence: activemodel and activerecord both port `attribute_methods.rb`
 * to `attribute-methods.ts`, and so with `validations.ts`, `callbacks.ts`,
 * `serialization.ts`, `attributes.ts` and every other file the two gems both
 * carry. Ranking that coincidence lets a dep's same-named entity take the
 * child's parent slot, and the inheritance walk then pools the DEP's method
 * names under the package's identically-named key — where `directMatch` reads
 * them, so a Ruby method this gem does not port reads as matched because the
 * other gem ports a same-named one. A foreign candidate therefore scores zero
 * and wins only when nothing else is in the running, which is the arm the
 * cross-package walk exists for (`AR::Base extends AM::Model`, AR
 * `type/text.ts` extends AM `type/string.ts`).
 */
/**
 * The constructor signature a `new className(…)` reaches: the class's own
 * `constructor`, else the nearest one up its `superclass` chain, across
 * packages (`MoneyDecoder` → `PG.SimpleDecoder` → `PG.Coder`). A root class
 * with no `constructor` has JS's implicit zero-parameter one. Undefined when
 * the class or a link of the chain does not resolve to one entity, or a link is
 * a call expression (`DelegateClass(ValueType)`, `Struct.new(…)`); the
 * extractor records an `extends` expression without its type arguments.
 */
export function constructorSigsThroughSuperclass(
  entitiesByName: Map<string, ClassInfo[]>,
  className: string,
  childFile: string,
  isForeign?: (candidate: ClassInfo) => boolean,
  packageOf?: (candidate: ClassInfo) => string | undefined,
): ParamInfo[][] | undefined {
  let entity = resolveEntityByDeclaringFile(
    entitiesByName.get(className) ?? [],
    childFile,
    undefined,
    undefined,
    isForeign,
    packageOf,
  );
  const seen = new Set<ClassInfo>();
  while (entity !== null && !seen.has(entity)) {
    seen.add(entity);
    const ctors = entity.instanceMethods.filter((m) => m.name === "constructor");
    if (ctors.length > 0) return ctors.map(arityParams);
    if (entity.superclass === undefined) return [[]];
    if (!/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(entity.superclass)) return undefined;
    entity = resolveEntityByDeclaringFile(
      entitiesByName.get(entity.superclass.split(".").at(-1)!) ?? [],
      entity.file ?? childFile,
      entity.superclassFile,
      undefined,
      isForeign,
      packageOf,
    );
  }
  return undefined;
}

export function resolveEntityByDeclaringFile(
  candidates: ClassInfo[],
  childFile: string,
  declFile?: string,
  onAmbiguous?: (candidates: ClassInfo[]) => void,
  isForeign?: (candidate: ClassInfo) => boolean,
  packageOf?: (candidate: ClassInfo) => string | undefined,
): ClassInfo | null {
  if (candidates.length === 0) return null;
  if (declFile === EXTERNAL_DECL_FILE) return null;
  if (declFile?.startsWith(PKG_DECL_PREFIX)) {
    const [depPkg, ...rest] = declFile.slice(PKG_DECL_PREFIX.length).split(":");
    const depFile = rest.join(":");
    return (
      candidates.find((c) => packageOf?.(c) === depPkg && c.file === depFile) ??
      candidates.find((c) => packageOf?.(c) === depPkg) ??
      null
    );
  }
  if (candidates.length === 1) return candidates[0];
  if (declFile) {
    const exact = candidates.find((c) => c.file === declFile);
    if (exact) return exact;
  }
  const childParts = (childFile || "").split("/");
  let best: ClassInfo | null = null;
  let bestScore = -1;
  let bestCount = 0;
  for (const c of candidates) {
    if (c.file === childFile) continue; // skip self
    const parts = (c.file || "").split("/");
    let shared = 0;
    if (isForeign?.(c) !== true) {
      for (let i = 0; i < Math.min(childParts.length, parts.length); i++) {
        if (childParts[i] === parts[i]) shared++;
        else break;
      }
    }
    if (shared > bestScore) {
      bestScore = shared;
      best = c;
      bestCount = 1;
    } else if (shared === bestScore) {
      bestCount++;
    }
  }
  if (bestScore === 0 && bestCount > 1) {
    onAmbiguous?.(candidates.filter((c) => c.file !== childFile));
    return null;
  }
  return best;
}

/** Where {@link main} compares: a loaded config's output directory, root, packages and conventions. */
interface CompareOptions {
  outputDir?: string;
  root?: string;
  packages?: readonly ParityPackage[];
  conventions?: Conventions;
}

/**
 * `parity api`'s comparison. `options` points it at a loaded config: the
 * directory holding `rails-api.json` / `ts-api.json`, the config's root, its
 * package table and its conventions. Omitted, it compares this checkout.
 */
export function main(args: string[] = process.argv.slice(2), options: CompareOptions = {}) {
  return compareUnder(args, options);
}

function compareUnder(
  args: string[],
  { outputDir = OUTPUT_DIR, root, packages, conventions = TRAILS_CONVENTIONS }: CompareOptions,
) {
  const rowOf = (pkg: string): ParityPackage => {
    const row = packages?.find((candidate) => candidate.name === pkg);
    if (row === undefined) throw new Error(`parity.config.ts in ${root} has no package ${pkg}`);
    return row;
  };
  const srcDirOf = (pkg: string): string =>
    root === undefined ? packageSrcDir(pkg) : path.join(root, rowOf(pkg).tsRoot);
  const depKeysOf = (pkg: string): string[] =>
    root === undefined
      ? blazetrailsDepKeys(pkg)
      : blazetrailsDepKeys(pkg, path.join(root, packageDir(rowOf(pkg)), "package.json"));
  const pkgIndex = args.indexOf("--package");
  let filterPkg: string | null = null;
  if (pkgIndex !== -1) {
    const value = args[pkgIndex + 1];
    if (!value || value.startsWith("--")) {
      console.error("--package requires a package name (e.g. --package activerecord)");
      process.exit(1);
    }
    const known = packages?.map((pkg) => pkg.name) ?? PACKAGES;
    if (!known.includes(value)) {
      const suggestions = new SpellChecker({ dictionary: [...known] }).correct(value);
      const hint = suggestions.length ? ` Did you mean: ${suggestions.join(", ")}?` : "";
      console.error(`--package: unknown package "${value}".${hint}`);
      console.error(`Available: ${known.join(", ")}`);
      process.exit(1);
    }
    filterPkg = value;
  }
  const showMissing = args.includes("--missing");
  const showFiles = args.includes("--files");
  const showIncomplete = args.includes("--incomplete");
  const showClosureOnly = args.includes("--closure");
  const showInheritance = args.includes("--inheritance");
  // Arity is always computed (summary + artifact); --arity adds the breakdown.
  const showArity = args.includes("--arity");
  const showParams = args.includes("--params");
  // Comparison bucket:
  //   default        → public + private combined (full surface)
  //   --public-only  → public API only (historical default; matches
  //                    older coverage numbers and external API contracts)
  //   --privates-only→ private/protected only (Ruby `private`/`protected`,
  //                    TS `private`/`protected`, `#`-prefixed fields)
  //   --privates     → no-op alias for the new default; pre-flip CI
  //                    invocations and docs continue to work without
  //                    edits. Combining --privates with --public-only or
  //                    --privates-only is rejected as ambiguous.
  const privatesOnly = args.includes("--privates-only");
  const publicOnly = args.includes("--public-only");
  const privatesAlias = args.includes("--privates");
  if (privatesOnly && publicOnly) {
    console.error("Error: --public-only and --privates-only are mutually exclusive — pick one.");
    process.exit(1);
  }
  if (privatesAlias && (privatesOnly || publicOnly)) {
    console.error(
      "Error: --privates (alias for the default full-surface mode) cannot be combined with --public-only or --privates-only.",
    );
    process.exit(1);
  }
  const mode: CompareMode = privatesOnly ? "private" : publicOnly ? "public" : "all";
  const methodMatchesMode = (m: MethodInfo): boolean => methodInMode(m, mode);

  // Opt-in calls knob (RFC 0047): widen the calls-check `significant` set to
  // all ported names except `super`, writing the separate call-mismatches
  // artifact gated by lint-call-mismatches.ts.
  const callsGate = args.includes("--calls") || process.env.API_COMPARE_CALLS === "1";
  const callsSignificant = SIGNIFICANT_CALLS;

  const rubyPath = path.join(outputDir, "rails-api.json");
  const tsPath = path.join(outputDir, "ts-api.json");

  if (!fs.existsSync(rubyPath)) {
    console.error("Missing rails-api.json — run extract-ruby-api.rb first");
    process.exit(1);
  }
  if (!fs.existsSync(tsPath)) {
    console.error("Missing ts-api.json — run extract-ts-api.ts first");
    process.exit(1);
  }

  const ruby: ApiManifest = JSON.parse(fs.readFileSync(rubyPath, "utf-8"));
  const ts: ApiManifest = JSON.parse(fs.readFileSync(tsPath, "utf-8"));

  const results: PackageResult[] = [];
  const inlinedFromPairs: InlinedFromPair[] = [];
  const tsInlinedHookTags = inlinedHookTags(ts, ruby);
  // See tsShouldIncludeInIndex for the inclusion semantics.
  const tsShouldInclude = (m: MethodInfo) => tsShouldIncludeInIndex(m, mode);
  const memberNames = new Map<string, MemberNames>();
  const memberNamesFor = (key: string): MemberNames[] => {
    const info = depPackageOf(ts, key);
    if (!info) return [];
    const names = memberNames.get(key) ?? memberNamesOf(info, tsShouldInclude);
    memberNames.set(key, names);
    return [names];
  };

  for (const [pkg, rubyPkg] of Object.entries(ruby.packages)) {
    if (filterPkg && pkg !== filterPkg) continue;

    const tsPkg = ts.packages[pkg];

    // Build per-file method index from TS: file → Set<methodName>.
    const tsMethodsByFile = new Map<string, Set<string>>();

    // Param side-map for the advisory arity check (tsMethodsByFile carries only
    // names): every signature this package has for a TS name, by design. The
    // mixin convention (docs/porting/modules.md `static x = x`) puts a method's real signature
    // in its source file while the aggregator class Ruby maps to holds only a
    // 0-arg re-export binding (`_writeAttribute: ReadonlyAttributes._write…`);
    // pooling all signatures and matching ANY (see matchArityAgainst) finds the
    // true arity and keeps those bindings/overloads from false-positiving.
    const tsParamsByName = new Map<string, ParamInfo[][]>();
    const tsInheritedDepParams = new Map<string, Map<string, ParamInfo[][]>>();
    const tsBlockSigsByFileName = new Map<string, Map<string, ParamInfo[][]>>();
    const tsBlockSigsByFileOwnerName = new Map<string, Map<string, ParamInfo[][]>>();
    // The package-only signature populations the calls-parity ported-with-args
    // gate reads — see TsPortedWithArgsMaps for what each one is scoped to.
    const portedWithArgsMaps = newTsPortedWithArgsMaps();
    const deps = depKeysOf(pkg).flatMap(memberNamesFor);
    const {
      paramsByNameInPkg: tsParamsByNameInPkg,
      paramsByFileNameInPkg: tsParamsByFileNameInPkg,
      paramsByFileOwnerNameInPkg: tsParamsByFileOwnerNameInPkg,
      writerSigs: tsWriterSigs,
    } = portedWithArgsMaps;
    // Body call-sets scoped per (file, name) for the advisory calls-parity check.
    const tsCallsByFileName = new Map<string, Map<string, string[][]>>();
    const tsCallSeqByFileName = new Map<string, Map<string, string[][]>>();
    const tsSkeletonByFileName = new Map<string, Map<string, string[][]>>();
    const tsSkeletonOwnersByFileName = new Map<string, Map<string, Set<string>>>();
    const tsSkeletonBodiesByFileName = new Map<string, Map<string, SkeletonBodies>>();
    const tsLocalSkeletonByFileName = new Map<string, Map<string, string[][]>>();
    const tsCallArgsByFileName = new Map<string, Map<string, CallSite[][]>>();
    // The same two populations narrowed by declaring class (file → name → owner
    // → sets), consulted when one file declares the name on SEVERAL owners and
    // `resolveTsOwner` names the one this Ruby entity ported to. Without it a
    // Ruby body pairs against whichever same-named member happens to carry a
    // call set — `query_cache.rb`'s `ConnectionPoolConfiguration#query_cache`
    // (:187) against the `attr_accessor` port (query-cache.ts:330) rather than
    // the getter (:305) that makes its calls.
    const tsCallsByFileNameOwner = new Map<string, Map<string, Map<string, string[][]>>>();
    const tsCallArgsByFileNameOwner = new Map<string, Map<string, Map<string, CallSite[][]>>>();
    // (file → name → declaring class → tagged calls), so a tag on one class
    // never speaks for a same-named sibling; a top-level function is `""`.
    const tsMissingCallTagsByFileName = new Map<
      string,
      Map<string, Map<string, Map<string, string>>>
    >();
    // The call-ARGUMENT twin (RFC 0099): the `@missingRailsArgs` tags, keyed
    // identically, read by `checkCallArgs`.
    const tsMissingArgTagsByFileName = new Map<
      string,
      Map<string, Map<string, Map<string, string>>>
    >();
    const tsMissingNameTagsByFileName = new Map<
      string,
      Map<string, Map<string, Map<string, string>>>
    >();
    const tsInventedArmTagsByFileName = new Map<
      string,
      Map<string, Map<string, Map<string, string>>>
    >();
    const tsMissingRaiseTagsByFileName = new Map<
      string,
      Map<string, Map<string, Map<string, string>>>
    >();
    const tsInlinedFromByFileOwner = new Map<string, Map<string, InlinedFrom[]>>();
    const tsAssignedIvarsByFileOwner = new Map<string, Map<string, string[]>>();
    const tsInlinedMethodTagsByFile = new Map<string, Map<string, InlinedFrom[]>>();
    const inlinedTagsCompared = new Set<string>();
    // (file → name → every class declaring it), `resolveTsOwner`'s population.
    const tsOwnersByFileName = new Map<string, Map<string, Set<string>>>();
    // (file → name → owner → the file the member is DECLARED in), recorded only
    // where it differs from the entity's own file — see `declFileFor`.
    const tsDeclFileByFileNameOwner = new Map<string, Map<string, Map<string, string>>>();
    const tsDeclSiteByTagKey = new Map<string, string>();
    const tsMixedInFromByFileNameOwner = new Map<string, Map<string, Map<string, string>>>();
    // The same population split by the SEAT each owner declares the name on
    // (file → name → owners), so `resolveTsOwner` can pair a Ruby
    // `X::ClassMethods` owner with the static declaration and the bare `X`
    // owner with the prototype one (RFC 0108).
    const tsStaticOwnersByFileName = new Map<string, Map<string, Set<string>>>();
    const tsInstanceOwnersByFileName = new Map<string, Map<string, Set<string>>>();
    // The owners that declare the name as a `set` accessor (file → name →
    // owners) — the port's spelling of Ruby's `name=` writer, so
    // `resolveTsOwner` can keep a Ruby reader off it (RFC 0108).
    const tsWriterOwnersByFileName = new Map<string, Map<string, Set<string>>>();
    const tsReaderOwnersByFileName = new Map<string, Map<string, Set<string>>>();
    // (file → name → owners) split by declaration shape — see `MethodInfo.bodyless`
    // and `ownersWithBodies`.
    const tsBodylessOwnersByFileName = new Map<string, Map<string, Set<string>>>();
    const tsBodiedOwnersByFileName = new Map<string, Map<string, Set<string>>>();
    const tsAliasNamesByFileName = new Map<string, Set<string>>();
    const tsDeclaredNamesByFileName = new Map<string, Set<string>>();
    const tsAdmitsBooleanByFileName = new Map<string, Map<string, (boolean | undefined)[]>>();
    const tsColumnReadersByFile = new Map<string, Set<string>>();
    // Same call-sets unioned by NAME across this package and its deps. Consulted ONLY by the delegation-transparency
    // gate (see effectiveTsCalls), never as the primary population — the
    // per-file scoping above is what keeps same-named methods on unrelated
    // classes from cross-satisfying.
    const pooled = [...(tsPkg ? memberNamesFor(pkg) : []), ...deps];
    const callsNamed = (name: string, kind: "calls" | "negatedCalls"): string[] =>
      pooled.flatMap((names) => [...(names[kind].get(name) ?? [])]);
    // Per-file name → partitioned call-set, memoized: the same-file closure
    // (see effectiveTsCalls) walks it once per matched pair.
    type PartitionedCalls = ReturnType<typeof partitionNegatedCalls>;
    const sameFilePartitions = new Map<string, Map<string, PartitionedCalls>>();
    const sameFilePartition = (file: string) => {
      const cached = sameFilePartitions.get(file);
      if (cached) return cached;
      const byName = new Map<string, PartitionedCalls>();
      for (const [name, sets] of tsCallsByFileName.get(file) ?? []) {
        byName.set(name, partitionNegatedCalls(sets.flat()));
      }
      sameFilePartitions.set(file, byName);
      return byName;
    };
    const rubyDefinedInPkg = new Set(
      [...Object.values(rubyPkg.classes), ...Object.values(rubyPkg.modules)].flatMap((entity) =>
        [...entity.instanceMethods, ...entity.classMethods].map((method) => method.name),
      ),
    );
    const isTsWriter = (tsFile: string, tsName: string): boolean =>
      tsWriterOwnersByFileName.get(tsFile)?.has(tsName) === true;
    const pairedBodyName = (rubyName: string, tsName: string, tsFile: string): string =>
      tsBodyName(tsName, RUBY_WRITER_NAME.test(rubyName) && isTsWriter(tsFile, tsName));
    const portedWithArgsSigs = (tsFile: string, name: string): ParamInfo[][] =>
      resolvePortedWithArgsSigs(
        tsParamsByFileNameInPkg,
        tsParamsByNameInPkg,
        tsFile,
        name,
        tsWriterSigs,
      );
    const includeGraph = buildIncludeGraph(
      tsPkg ? [...Object.values(tsPkg.classes), ...Object.values(tsPkg.modules)] : [],
      tsPkg?.fileFunctions ?? {},
    );
    const graphEntities = new Map<string, GraphEntity[]>();
    const includeGraphCalls = (tsFile: string, tsName: string): PartitionedCalls => {
      let entities = graphEntities.get(tsFile);
      if (!entities) {
        entities = includeGraphEntities(tsFile, includeGraph);
        graphEntities.set(tsFile, entities);
      }
      return includeGraphCallSets(entities, tsName, includeGraph);
    };
    // (file → Ruby module short name → the file's owners that mix it in),
    // memoized: `resolveTsOwner` asks once per matched pair.
    const graphHosts = new Map<string, Map<string, Set<string>>>();
    const ctorForeign = new Set<ClassInfo>();
    const ctorPkgOf = new Map<ClassInfo, string>();
    const ctorEntities = buildEntitiesByName(pkg, ts, ctorForeign, ctorPkgOf, depKeysOf(pkg));
    const inheritedConstructorSigs = (
      className: string,
      tsFile: string,
    ): ParamInfo[][] | undefined =>
      constructorSigsThroughSuperclass(
        ctorEntities,
        className,
        tsFile,
        (c) => ctorForeign.has(c),
        (c) => ctorPkgOf.get(c),
      );
    const includeHosts = (tsFile: string, rubyModule: string): ReadonlySet<string> => {
      const short = rubyModule.split("::").at(-1) ?? rubyModule;
      const byModule = graphHosts.get(tsFile) ?? new Map<string, Set<string>>();
      let hosts = byModule.get(short);
      if (!hosts) {
        hosts = includeGraphHosts(tsFile, short, includeGraph);
        byModule.set(short, hosts);
        graphHosts.set(tsFile, byModule);
      }
      return hosts;
    };
    const recordTsParams = (m: MethodInfo, file: string, owner = "") => {
      const owners = tsOwnersByFileName.get(file) ?? new Map<string, Set<string>>();
      owners.set(m.name, (owners.get(m.name) ?? new Set<string>()).add(owner));
      tsOwnersByFileName.set(file, owners);
      for (const [index, declFile] of [
        [tsDeclFileByFileNameOwner, m.file],
        [tsMixedInFromByFileNameOwner, m.declaredIn],
      ] as const) {
        if (declFile === undefined || declFile === file) continue;
        const byName = index.get(file) ?? new Map<string, Map<string, string>>();
        const byOwner = byName.get(m.name) ?? new Map<string, string>();
        byOwner.set(owner, declFile);
        byName.set(m.name, byOwner);
        index.set(file, byName);
      }
      if (m.aliasOf !== undefined) {
        const aliasNames = tsAliasNamesByFileName.get(file) ?? new Set<string>();
        aliasNames.add(m.name);
        tsAliasNamesByFileName.set(file, aliasNames);
      }
      if (m.declared === true) {
        const declaredNames = tsDeclaredNamesByFileName.get(file) ?? new Set<string>();
        tsDeclaredNamesByFileName.set(file, declaredNames.add(m.name));
      }
      const admits =
        tsAdmitsBooleanByFileName.get(file) ?? new Map<string, (boolean | undefined)[]>();
      admits.set(m.name, [...(admits.get(m.name) ?? []), m.admitsBoolean]);
      tsAdmitsBooleanByFileName.set(file, admits);
      if (overridesColumnReader(m)) {
        tsColumnReadersByFile.set(
          file,
          (tsColumnReadersByFile.get(file) ?? new Set<string>()).add(m.name),
        );
      }
      const byShape = m.bodyless === true ? tsBodylessOwnersByFileName : tsBodiedOwnersByFileName;
      const shapeOwners = byShape.get(file) ?? new Map<string, Set<string>>();
      shapeOwners.set(m.name, (shapeOwners.get(m.name) ?? new Set<string>()).add(owner));
      byShape.set(file, shapeOwners);
      if (m.writer === true) {
        const writerOwners = tsWriterOwnersByFileName.get(file) ?? new Map<string, Set<string>>();
        writerOwners.set(m.name, (writerOwners.get(m.name) ?? new Set<string>()).add(owner));
        tsWriterOwnersByFileName.set(file, writerOwners);
      } else {
        const readerOwners = tsReaderOwnersByFileName.get(file) ?? new Map<string, Set<string>>();
        readerOwners.set(m.name, (readerOwners.get(m.name) ?? new Set<string>()).add(owner));
        tsReaderOwnersByFileName.set(file, readerOwners);
      }
      const sigs = tsParamsByName.get(m.name) ?? [];
      sigs.push(arityParams(m));
      tsParamsByName.set(m.name, sigs);
      recordTsPortedWithArgs(portedWithArgsMaps, m, file, owner);
      const byName = tsBlockSigsByFileName.get(file) ?? new Map<string, ParamInfo[][]>();
      const blockSigs = byName.get(m.name) ?? [];
      blockSigs.push(m.params);
      if (m.aliasParams) blockSigs.push(m.aliasParams);
      if (isInternalGenerator(m)) blockSigs.push(GENERATOR_BLOCK);
      byName.set(m.name, blockSigs);
      tsBlockSigsByFileName.set(file, byName);
      const byOwner = tsBlockSigsByFileOwnerName.get(file) ?? new Map<string, ParamInfo[][]>();
      const ownerKey = `${owner}#${m.name}`;
      byOwner.set(ownerKey, [
        ...(byOwner.get(ownerKey) ?? []),
        m.params,
        ...(m.aliasParams ? [m.aliasParams] : []),
        ...(isInternalGenerator(m) ? [GENERATOR_BLOCK] : []),
      ]);
      tsBlockSigsByFileOwnerName.set(file, byOwner);
      const bodyName = tsBodyName(m.name, m.writer === true);
      if (m.line !== undefined && m.line > 0) {
        const declFile = m.declaredIn ?? m.file ?? file;
        tsDeclSiteByTagKey.set(callTagKey(file, owner, bodyName), `${declFile}:${m.line}`);
      }
      if (m.missingRailsCalls !== undefined) {
        recordTaggedCalls(
          tsMissingCallTagsByFileName,
          file,
          bodyName,
          owner,
          m.missingRailsCalls,
          m.missingRailsCallReasons,
        );
      }
      if (m.missingRailsArgs !== undefined) {
        recordTaggedCalls(
          tsMissingArgTagsByFileName,
          file,
          bodyName,
          owner,
          m.missingRailsArgs,
          m.missingRailsArgsReasons,
        );
      }
      if (m.missingRailsNames !== undefined) {
        recordTaggedCalls(
          tsMissingNameTagsByFileName,
          file,
          bodyName,
          owner,
          m.missingRailsNames,
          undefined,
        );
      }
      for (const [receipts, byFileName] of [
        [m.inventedArms, tsInventedArmTagsByFileName],
        [m.missingRailsRaises, tsMissingRaiseTagsByFileName],
      ] as const) {
        if (receipts === undefined) continue;
        recordTaggedCalls(
          byFileName,
          file,
          bodyName,
          owner,
          [...new Set(receipts)],
          Object.fromEntries([...receiptCounts(receipts)].map(([token, n]) => [token, String(n)])),
        );
      }
      const declaredHere = m.file === undefined || m.file === file;
      if (m.inlinedFrom !== undefined && m.name === "constructor" && declaredHere) {
        const byOwner = tsInlinedFromByFileOwner.get(file) ?? new Map<string, InlinedFrom[]>();
        byOwner.set(owner, m.inlinedFrom);
        tsInlinedFromByFileOwner.set(file, byOwner);
        const assigned = tsAssignedIvarsByFileOwner.get(file) ?? new Map<string, string[]>();
        assigned.set(owner, m.assignedIvars ?? []);
        tsAssignedIvarsByFileOwner.set(file, assigned);
      } else if (m.inlinedFrom !== undefined && declaredHere) {
        const byKey = tsInlinedMethodTagsByFile.get(file) ?? new Map<string, InlinedFrom[]>();
        byKey.set(`${owner}#${m.name}`, m.inlinedFrom);
        tsInlinedMethodTagsByFile.set(file, byKey);
      }
      if (m.callSeq !== undefined) {
        const byName = tsCallSeqByFileName.get(file) ?? new Map<string, string[][]>();
        byName.set(bodyName, [...(byName.get(bodyName) ?? []), m.callSeq]);
        tsCallSeqByFileName.set(file, byName);
      }
      if (m.callArgs !== undefined) {
        const byName = tsCallArgsByFileName.get(file) ?? new Map<string, CallSite[][]>();
        byName.set(bodyName, [...(byName.get(bodyName) ?? []), m.callArgs]);
        tsCallArgsByFileName.set(file, byName);
        const byOwner =
          tsCallArgsByFileNameOwner.get(file) ?? new Map<string, Map<string, CallSite[][]>>();
        const sets = byOwner.get(bodyName) ?? new Map<string, CallSite[][]>();
        sets.set(owner, [...(sets.get(owner) ?? []), m.callArgs]);
        byOwner.set(bodyName, sets);
        tsCallArgsByFileNameOwner.set(file, byOwner);
      }
      if (m.skeleton !== undefined) {
        const byName = tsSkeletonByFileName.get(file) ?? new Map<string, string[][]>();
        byName.set(bodyName, [...(byName.get(bodyName) ?? []), m.skeleton]);
        tsSkeletonByFileName.set(file, byName);
        const owners = tsSkeletonOwnersByFileName.get(file) ?? new Map<string, Set<string>>();
        owners.set(bodyName, (owners.get(bodyName) ?? new Set<string>()).add(owner));
        tsSkeletonOwnersByFileName.set(file, owners);
        const bodiesByName =
          tsSkeletonBodiesByFileName.get(file) ?? new Map<string, SkeletonBodies>();
        const bodies = bodiesByName.get(bodyName) ?? new Map();
        recordSkeletonBody(bodies, `${m.file ?? file}:${m.line}`, owner, m.skeleton);
        bodiesByName.set(bodyName, bodies);
        tsSkeletonBodiesByFileName.set(file, bodiesByName);
      }
      if (m.localSkeleton !== undefined) {
        const byName = tsLocalSkeletonByFileName.get(file) ?? new Map<string, string[][]>();
        byName.set(bodyName, [...(byName.get(bodyName) ?? []), m.localSkeleton]);
        tsLocalSkeletonByFileName.set(file, byName);
      }
      const calls =
        m.calls ??
        (m.inlinedFrom !== undefined && m.name === "constructor" && declaredHere ? [] : undefined);
      if (calls !== undefined) {
        const byName = tsCallsByFileName.get(file) ?? new Map<string, string[][]>();
        byName.set(bodyName, [...(byName.get(bodyName) ?? []), calls]);
        tsCallsByFileName.set(file, byName);
        const byOwner =
          tsCallsByFileNameOwner.get(file) ?? new Map<string, Map<string, string[][]>>();
        const sets = byOwner.get(bodyName) ?? new Map<string, string[][]>();
        sets.set(owner, [...(sets.get(owner) ?? []), calls]);
        byOwner.set(bodyName, sets);
        tsCallsByFileNameOwner.set(file, byOwner);
      }
    };

    if (tsPkg) {
      const addMethods = (cls: ClassInfo) => {
        const file = cls.file || "";
        const methods = tsMethodsByFile.get(file) || new Set();
        for (const m of [...cls.instanceMethods, ...cls.classMethods]) {
          if (tsShouldInclude(m)) {
            methods.add(m.name);
            recordTsParams(m, file, cls.name);
          }
        }
        tsMethodsByFile.set(file, methods);
      };

      for (const cls of Object.values(tsPkg.classes)) addMethods(cls);
      for (const mod of Object.values(tsPkg.modules)) addMethods(mod);
      recordTsSeatOwners(
        tsStaticOwnersByFileName,
        tsInstanceOwnersByFileName,
        [...Object.values(tsPkg.classes), ...Object.values(tsPkg.modules)],
        tsShouldInclude,
        rubyModuleInstanceNamesByTsFile(rubyPkg.modules, pkg, conventions),
      );

      // Include file-level functions (top-level exports not in any class/interface)
      if (tsPkg.fileFunctions) {
        for (const [file, fns] of Object.entries(tsPkg.fileFunctions)) {
          const methods = tsMethodsByFile.get(file) || new Set();
          for (const fn of fns) {
            if (tsShouldInclude(fn)) {
              methods.add(fn.name);
              recordTsParams(fn, file);
            }
          }
          tsMethodsByFile.set(file, methods);
        }
      }
    }

    // Propagate inherited methods transitively: follows both class `superclass`
    // and interface/module `extends` chains.
    let ambiguousParentCount = 0;
    // Key by short name → entity for superclass/extends resolution.
    // Includes dep-package entities so walks can cross package boundaries
    // (e.g. AR Base extends AM Model).
    const foreignEntities = new Set<ClassInfo>();
    const entityPackages = new Map<ClassInfo, string>();
    const entitiesByName = buildEntitiesByName(
      pkg,
      ts,
      foreignEntities,
      entityPackages,
      depKeysOf(pkg),
    );
    if (tsPkg) {
      const entityKey = (e: ClassInfo) => `${e.file}:${e.name}`;

      const ambiguousParents = new Map<string, number>();

      const resolveParent = (name: string, childFile: string, declFile?: string) =>
        resolveEntityByDeclaringFile(
          entitiesByName.get(name) || [],
          childFile,
          declFile,
          (cands) => ambiguousParents.set(name, cands.length),
          (c) => foreignEntities.has(c),
          (c) => entityPackages.get(c),
        );

      const inheritedCache = new Map<string, Map<string, ParamInfo[][]>>();
      const getInherited = (
        entity: ClassInfo,
        visited: Set<string>,
      ): Map<string, ParamInfo[][]> => {
        const key = entityKey(entity);
        const cached = inheritedCache.get(key);
        if (cached) return cached;
        if (visited.has(key)) return new Map();
        visited.add(key);

        const methods = new Map<string, ParamInfo[][]>();
        const foreign = foreignEntities.has(entity);
        for (const m of [...entity.instanceMethods, ...entity.classMethods]) {
          if (!tsShouldInclude(m)) continue;
          methods.set(m.name, [
            ...(methods.get(m.name) ?? []),
            ...(foreign ? [arityParams(m)] : []),
          ]);
        }
        const inherit = (parent: ClassInfo): void => {
          for (const [name, sigs] of getInherited(parent, visited)) {
            methods.set(name, [...(methods.get(name) ?? []), ...sigs]);
          }
        };

        if (entity.superclass) {
          const parent = resolveParent(entity.superclass, entity.file || "", entity.superclassFile);
          if (parent) inherit(parent);
        }

        for (const ext of entity.extends || []) {
          const parent = resolveParent(ext, entity.file || "", entity.extendsFiles?.[ext]);
          if (parent) inherit(parent);
        }

        inheritedCache.set(key, methods);
        return methods;
      };

      for (const entity of [...Object.values(tsPkg.classes), ...Object.values(tsPkg.modules)]) {
        if (!entity.file || isFixture(entity)) continue;
        const allMethods = getInherited(entity, new Set());
        const fileMethods = tsMethodsByFile.get(entity.file) || new Set();
        const inherited = tsInheritedDepParams.get(entity.file) ?? new Map<string, ParamInfo[][]>();
        for (const [name, sigs] of allMethods) {
          fileMethods.add(name);
          inherited.set(name, [...(inherited.get(name) ?? []), ...sigs]);
        }
        tsMethodsByFile.set(entity.file, fileMethods);
        tsInheritedDepParams.set(entity.file, inherited);
      }

      ambiguousParentCount = ambiguousParents.size;
      if (ambiguousParents.size > 0) {
        const names = [...ambiguousParents.keys()].sort((a, b) => a.localeCompare(b));
        console.warn(
          `[parity:api] ${pkg}: ${names.length} ambiguous parent name(s) — every candidate ` +
            `shares zero leading path segments with the child, so the inheritance walk ` +
            `followed none: ${names.join(", ")}`,
        );
      }
    }

    // Collect all Ruby classes and modules with their methods
    const allRuby = collectRubyEntities(rubyPkg);
    const denominator = rubyDefinitionBreakdown(allRuby, pkg, methodMatchesMode, conventions);

    const inheritanceClassPerFile = primaryClassesPerFile(rubyPkg.classes, conventions);

    // Build module FQN → short name mapping for include resolution.
    // Ruby `include Predications` uses the short name, but the module FQN
    // might be `Arel::Predications`. Build both short and full lookups.
    const moduleFqnByShort = new Map<string, string[]>();
    for (const [fqn] of Object.entries(rubyPkg.modules)) {
      const short = fqn.split("::").pop()!;
      const list = moduleFqnByShort.get(short) || [];
      list.push(fqn);
      moduleFqnByShort.set(short, list);
    }

    // For each Ruby module, find the TS files of classes/modules that include it.
    // Resolved transitively: if Base includes Scoping and Scoping includes Named,
    // Named's methods should also be checked against base.ts.

    // Step 1: build direct include/extend graph (module FQN → includer FQNs)
    const allClassesAndModules = [
      ...Object.entries(rubyPkg.classes).map(([fqn, info]) => ({
        fqn,
        info: info,
      })),
      ...Object.entries(rubyPkg.modules).map(([fqn, info]) => ({
        fqn,
        info: info,
      })),
    ];
    const fqnToFile = new Map<string, string>();
    for (const { fqn, info } of allClassesAndModules) {
      if (info.file) fqnToFile.set(fqn, info.file);
    }
    const moduleIncluderFqns = buildModuleIncluderFqns(allClassesAndModules, moduleFqnByShort);

    const rubyNamesByMirrorTs = new Map<string, Set<string>>();
    for (const { info } of allClassesAndModules) {
      if (!info.file) continue;
      const mirror = rubyFileToTs(info.file, pkg, true, conventions);
      const names = rubyNamesByMirrorTs.get(mirror) ?? new Set<string>();
      for (const m of [...(info.instanceMethods ?? []), ...(info.classMethods ?? [])]) {
        names.add(m.name);
      }
      rubyNamesByMirrorTs.set(mirror, names);
    }

    // Step 2: transitively resolve includer files (DFS with memoization)
    const moduleIncluderFiles = new Map<string, Set<string>>();
    const resolveIncluderFiles = (modFqn: string, visited: Set<string>): Set<string> => {
      const cached = moduleIncluderFiles.get(modFqn);
      if (cached) return cached;
      if (visited.has(modFqn)) return new Set();
      visited.add(modFqn);

      const files = new Set<string>();
      const includers = moduleIncluderFqns.get(modFqn);
      if (includers) {
        for (const incFqn of includers) {
          const file = fqnToFile.get(incFqn);
          if (file) files.add(rubyFileToTs(file, pkg, true, conventions));
          // Transitively: if incFqn is also a module, its includers count too
          for (const f of resolveIncluderFiles(incFqn, visited)) {
            files.add(f);
          }
        }
      }

      moduleIncluderFiles.set(modFqn, files);
      return files;
    };

    for (const [fqn] of Object.entries(rubyPkg.modules)) {
      resolveIncluderFiles(fqn, new Set());
    }

    // Group by Ruby file
    const byFile = new Map<string, typeof allRuby>();
    const excludedFiles = new Set<string>();
    for (const entity of allRuby) {
      for (const item of splitOverriddenFileBuckets(entity)) {
        const file = item.info.file || "unknown.rb";
        if (isSourceUnported(file, pkg)) {
          excludedFiles.add(file);
          continue;
        }
        const list = byFile.get(file) || [];
        list.push(item);
        byFile.set(file, list);
      }
    }

    const declarationsOf = (name: string, child: ClassInfo, declFile?: string): ClassInfo[] => {
      const candidates = entitiesByName.get(name) ?? [];
      const isLocal =
        !foreignEntities.has(child) || /^(external|pkg):/.test(declFile ?? "external:");
      const found = resolveEntityByDeclaringFile(
        candidates,
        child.file ?? "",
        isLocal ? declFile : `${PKG_DECL_PREFIX}${entityPackages.get(child)}:${declFile}`,
        undefined,
        (c) => foreignEntities.has(c),
        (c) => entityPackages.get(c),
      );
      const packageOf = found && entityPackages.get(found);
      return candidates.filter(
        (c) => found && c.file === found.file && entityPackages.get(c) === packageOf,
      );
    };

    const tsEntities = [tsPkg?.classes, tsPkg?.modules].flatMap((e) => Object.values(e ?? {}));

    // Resolve package src directory for file existence checks
    const pkgSrcDir = srcDirOf(pkg);

    // Reverse index: TS method name → list of TS files defining it.
    // Used as a last-resort fallback when a Ruby file's expected TS path
    // doesn't exist but a sibling file in the same package implements
    // most of its methods (e.g. trailties' `commands/server/server_command.rb`
    // is implemented at `commands/server.ts`). Surfaces as a "misplaced"
    // file in the summary, mirroring how parity:test flags misplaced tests.
    const tsFilesByMethod = new Map<string, Set<string>>();
    for (const [tsFile, methods] of tsMethodsByFile) {
      for (const m of methods) {
        let set = tsFilesByMethod.get(m);
        if (!set) {
          set = new Set();
          tsFilesByMethod.set(m, set);
        }
        set.add(tsFile);
      }
    }

    // Compare methods per file
    let totalMatched = 0;
    let totalMissing = 0;
    let totalFiles = 0;
    let filesExist = 0;
    let totalMisplaced = 0;
    let paramNamesCompared = 0;
    const paramNameMismatches: ParamNameMismatch[] = [];
    let blockParamsCompared = 0;
    const blockParamMismatches: BlockParamMismatch[] = [];
    let arityCompared = 0;
    let arityForwardingSkipped = 0;
    const arityMismatches: ArityMismatch[] = [];
    let optionKeysCompared = 0;
    const optionKeyMismatches: OptionKeyMismatch[] = [];
    const predicateKindMismatches: PredicateKindMismatch[] = [];
    let predicatesCompared = 0;
    let literalsCompared = 0;
    let literalsSkipped = 0;
    const literalMismatches: LiteralMismatch[] = [];
    let callsCompared = 0;
    const callMismatches: CallMismatch[] = [];
    const callTagsUsed = new Map<string, Set<string>>();
    // The same, for the call-ARGUMENT tags: a tag that never suppressed a
    // mismatch is STALE, the only-shrink half `@missingRailsCall` already has.
    const argTagsUsed = new Map<string, Set<string>>();
    const nameTagsUsed = new Map<string, Set<string>>();
    const armTagsUsed = new Map<string, Set<string>>();
    const raiseTagsUsed = new Map<string, Set<string>>();
    const suppressedCalls: SuppressedCall[] = [];
    // The call-ARGUMENT twin, reported in that artifact for the same reason:
    // its receipts carry a permanence claim and are a population of their own.
    const suppressedArgCalls: SuppressedCall[] = [];
    const callSkeletons: CallSkeleton[] = [];
    const refusedWriters: UnpairedWriter[] = [];
    let callArgsCompared = 0;
    const callArgsSkipped = emptySkipTally();
    const callArgMismatches: CallArgMismatch[] = [];
    const optionalCalls: OptionalCall[] = [];
    const bodyHashRecords: BodyHashRecord[] = [];
    const fileResults: FileResult[] = [];

    /**
     * The Ruby member that has already claimed a given TS member, keyed
     * `${tsFile}#${tsName}#${reader|writer}`.
     *
     * A TS member is ONE port, so it answers for ONE Ruby member. Two Ruby
     * names resolving to the same TS name — `content_for?` onto its bare
     * sibling's port (`capture_helper.rb:172,215`), `delete` defined in both
     * `base.rb` and `persistence.rb` — otherwise both get scored against that
     * single body. The better match wins (`betterClaim`), which is known only
     * once every Ruby file has been paired, so the loop below pairs and claims
     * and the checks run after it (`scoring`). The loser keeps its name-match
     * credit (the name IS ported, once) but is held out of the CALL gates
     * through `checkArity`'s `skipCalls`.
     *
     * The reader/writer flag keeps `name` and `name=` apart: both spell the
     * same TS name, and a get/set pair really is two ports under one name.
     */
    const tsMemberClaims = new TsMemberClaims();
    const scoring: (() => void)[] = [];

    for (const [rubyFile, items] of [...byFile.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const expectedTs = rubyFileToTs(rubyFile, pkg, true, conventions);
      const tsMethods = tsMethodsByFile.get(expectedTs) || new Set<string>();
      const tsFileExists = fs.existsSync(path.join(pkgSrcDir, expectedTs));
      const missingMethods: MethodResult[] = [];
      const moves: MoveResult[] = [];
      let fileMatched = 0;
      let fileMissing = 0;
      const declarationOnly: MethodResult[] = [];

      // Includer method sets per OWNING entity, tracking which file each set
      // came from (for move detection). Keyed by owner rather than pooled per
      // file: a Ruby file often holds several entities, and a method of one
      // must not be credited to a TS file that includes a SIBLING. Rails'
      // http/content_security_policy.rb holds both a `Request` module that
      // ActionDispatch::Request includes and a `Middleware` class that nothing
      // includes; pooled, `Middleware#call` was credited to http/request.ts,
      // whose only `call` is `PASS_NOT_FOUND`'s (request.rb:82) — an unrelated
      // body the call gates then compared against.
      const includerMethodSetsByOwner = new Map<string, { file: string; methods: Set<string> }[]>();
      for (const item of items) {
        const sets: { file: string; methods: Set<string> }[] = [];
        for (const f of moduleIncluderFiles.get(item.fqn) ?? []) {
          const methods = tsMethodsByFile.get(f);
          if (methods) sets.push({ file: f, methods });
        }
        if (sets.length > 0) includerMethodSetsByOwner.set(item.fqn, sets);
      }

      // Deduplicate: collect all unique Ruby methods expected from this
      // file (keyed by Ruby method name, not first TS candidate, so two
      // distinct Ruby methods that camelize to the same first candidate
      // — e.g. `is_number?` and `number?` both → "isNumber" — both
      // survive). Multiple Ruby classes in the same file often define
      // the same method (e.g., 8 subclasses in binary.rb each override
      // `invert`). Count once.
      const seen = new Map<string, SeenRubyMethod>();
      // First-sighting Ruby params per name (mirrors `seen`'s dedup) for arity.
      const rubyParamsByName = new Map<string, ParamInfo[]>();
      // Every same-file definition's params per name, for the param-NAME
      // check only: `Mapper::Base#match(path, options = nil)` is a doc stub
      // (mapper.rb:592) that `Resources#match(path, *rest)` (:1689) overrides,
      // and the first sighting is the stub.
      const rubyParamListsByName = new Map<string, ParamInfo[][]>();
      // Names whose first-sighting Ruby entry is a forwarding-macro placeholder
      // (see arity.ts). Recorded in lockstep with rubyParamsByName so the verdict
      // always describes the very params the arity check would compare.
      const rubyForwardingNames = new Set<string>();
      const rubyClassAttributeNames = new Set<string>();
      const rubyBlockOwners = new Map<string, string[]>();
      const rubyOptionKeys = {
        byName: new Map<string, RubyOptionKeys>(),
        byOwnerName: new Map<string, RubyOptionKeys>(),
      };
      // First-sighting Ruby body call-set per name (advisory calls-parity check).
      const rubyCallsByName = new Map<string, string[]>();
      // Same first-sighting keying: the inert-receiver subset of that call-set
      // (RFC 0083), subtracted in calls runs only.
      const rubyWeakCallsByName = new Map<string, string[]>();
      // Same first-sighting keying: the receiver kinds each call name's sites
      // had (RFC 0129), which the ruby-compat half of `jsEnumerableAliases`
      // needs to tell `options.fetch` from `cache.fetch`.
      const rubyCallReceiversByName = new Map<string, Record<string, string[]>>();
      const rubyCallReceiverNamesByName = new Map<string, Record<string, string[]>>();
      const rubyStringEvalCallsByName = new Map<string, string[]>();
      // First-sighting Ruby body digest per name (source-hash pinning, RFC 0025).
      const rubyBodyDigestByName = new Map<string, string>();
      const rubySkeletonByName = new Map<string, string[]>();
      const rubySkeletonByOwnerName = new Map<string, string[]>();
      const rubyCallArgsByName = new Map<string, CallSite[]>();
      // The same two populations keyed by (declaring class, name): one Ruby FILE
      // can declare a name twice, and first-sighting keying then hands the first
      // one's body to BOTH matched pairs.
      const rubyOwnersByName = new Map<string, Set<string>>();
      const rubyCallsByOwnerName = new Map<
        string,
        {
          calls: string[];
          weak: string[];
          receivers: Record<string, string[]>;
          receiverNames: Record<string, string[]>;
          stringEvals: string[];
        }
      >();
      const rubyCallArgsByOwnerName = new Map<string, CallSite[]>();
      const rubyReaderNames = new Set<string>();
      const rubyOwnerShortNames = new Set<string>();
      const rubyOwnersDefiningInitialize = new Set<string>();
      const rubyFqnsDefiningInitialize = new Set<string>();
      // See rubyCallToTsForReceivers.
      let rubyFileDefinesInstanceNew = false;
      // (owner, name) pairs the extractor bucketed as CLASS methods — the
      // singleton seat wherever the owner FQN does not already say so (see
      // rubyOwnerSeat).
      const rubyKlassOwnerNames = new Set<string>();
      const ownerKey = (owner: string, name: string) => `${owner}\u0000${name}`;
      const ownsBody = (name: string) =>
        (rubyOwnersByName.get(name)?.size ?? 0) > 1 ||
        (seen.has(rubyLevelKey("class", name)) && seen.has(rubyLevelKey("instance", name)));
      for (const item of items) {
        const f = flattenIncludedMethodInfos(item.info, item.fqn, rubyPkg, moduleFqnByShort, pkg);
        const rubyMethods = [...f.instance, ...f.klass];
        const klassNames = new Set(f.klass.map((rm) => rm.name));
        const klassMethods = new Set(f.klass);
        const itemShort = item.fqn.split("::").at(-1) ?? item.fqn;
        rubyOwnerShortNames.add(itemShort);
        if (rubyMethods.some((rm) => rm.name === "initialize")) {
          rubyOwnersDefiningInitialize.add(itemShort);
        }
        if (item.info.instanceMethods.some((rm) => rm.name === "initialize")) {
          rubyFqnsDefiningInitialize.add(item.fqn);
        }
        for (const params of ownNewParamLists(item.info)) {
          rubyParamListsByName.set("initialize", [
            ...(rubyParamListsByName.get("initialize") ?? []),
            params,
          ]);
        }
        if (f.instance.some((rm) => rm.name === "new")) rubyFileDefinesInstanceNew = true;
        for (const rm of rubyMethods) {
          // Collected ahead of the mode filter: a Rails `attr_reader` is
          // usually private while the bodies reading it are public, so a
          // public-mode run would otherwise never see the declaration.
          if (rm.reader) rubyReaderNames.add(ownerKey(item.fqn, rm.name));
          if (!methodMatchesMode(rm)) continue;
          dedupeRubyMethodInto(
            seen,
            rm,
            item.fqn,
            rubyFile,
            klassMethods.has(rm),
            pkg,
            conventions,
          );
          const rmLevel = rubyOwnerSeat(item.fqn, klassMethods.has(rm));
          if (!rubyParamsByName.has(rm.name)) {
            rubyParamsByName.set(rm.name, rm.params);
            if (isForwardingRubyEntry(rm)) rubyForwardingNames.add(rm.name);
            if (rm.notes === "class_attribute") rubyClassAttributeNames.add(rm.name);
          }
          rubyParamListsByName.set(rm.name, [
            ...(rubyParamListsByName.get(rm.name) ?? []),
            rm.params,
          ]);
          if (
            rm.takesBlock &&
            !(rm.name === "new" && klassMethods.has(rm) && blockRidesZsuper(rm))
          ) {
            const blockKey = `${rmLevel}|${rm.name}`;
            rubyBlockOwners.set(blockKey, [...(rubyBlockOwners.get(blockKey) ?? []), item.fqn]);
          }
          if (rm.option_keys) {
            const union = rubyOptionKeys.byName.get(rm.name);
            rubyOptionKeys.byName.set(rm.name, {
              keys: [...(union?.keys ?? []), ...rm.option_keys],
              params: union?.params ?? rubyParamsByName.get(rm.name)!,
            });
            const ownedKey = rubyBodyKey(item.fqn, rmLevel, rm.name);
            const owned = rubyOptionKeys.byOwnerName.get(ownedKey);
            rubyOptionKeys.byOwnerName.set(ownedKey, {
              keys: [...(owned?.keys ?? []), ...rm.option_keys],
              params: [...(owned?.params ?? []), ...rm.params],
            });
          }
          if (countsAsRubyOwner(rm, rubyFile)) {
            rubyOwnersByName.set(
              rm.name,
              (rubyOwnersByName.get(rm.name) ?? new Set<string>()).add(item.fqn),
            );
          }
          if (klassNames.has(rm.name)) rubyKlassOwnerNames.add(ownerKey(item.fqn, rm.name));
          if (rm.calls && !rubyCallsByName.has(rm.name)) {
            rubyCallsByName.set(rm.name, rm.calls);
            rubyWeakCallsByName.set(rm.name, rm.weakCalls ?? []);
            rubyCallReceiversByName.set(rm.name, rm.callReceivers ?? {});
            rubyCallReceiverNamesByName.set(rm.name, rm.callReceiverNames ?? {});
            rubyStringEvalCallsByName.set(rm.name, rm.stringEvalCalls ?? []);
          }
          if (rm.calls && !rubyCallsByOwnerName.has(rubyBodyKey(item.fqn, rmLevel, rm.name))) {
            rubyCallsByOwnerName.set(rubyBodyKey(item.fqn, rmLevel, rm.name), {
              calls: rm.calls,
              weak: rm.weakCalls ?? [],
              receivers: rm.callReceivers ?? {},
              receiverNames: rm.callReceiverNames ?? {},
              stringEvals: rm.stringEvalCalls ?? [],
            });
          }
          if (
            rm.callArgs &&
            !rubyCallArgsByOwnerName.has(rubyBodyKey(item.fqn, rmLevel, rm.name))
          ) {
            rubyCallArgsByOwnerName.set(rubyBodyKey(item.fqn, rmLevel, rm.name), rm.callArgs);
          }
          const skeleton =
            rm.skeleton ??
            (rm.bodyDigest !== undefined && RUBY_WRITER_NAME.test(rm.name) ? [] : undefined);
          if (skeleton && !rubySkeletonByOwnerName.has(rubyBodyKey(item.fqn, rmLevel, rm.name))) {
            rubySkeletonByOwnerName.set(rubyBodyKey(item.fqn, rmLevel, rm.name), skeleton);
          }
          if (skeleton && !rubySkeletonByName.has(rm.name)) {
            rubySkeletonByName.set(rm.name, skeleton);
          }
          if (rm.callArgs && !rubyCallArgsByName.has(rm.name)) {
            rubyCallArgsByName.set(rm.name, rm.callArgs);
          }
          if (rm.bodyDigest && !rubyBodyDigestByName.has(rm.name)) {
            rubyBodyDigestByName.set(rm.name, rm.bodyDigest);
          }
        }
      }

      // Advisory option-key check: diff the Ruby method's consumed option
      // symbols against the TS options-object keys (see options-keys.ts).
      const checkOptionKeys = (
        rubyName: string,
        tsName: string,
        tsFile: string,
        rubyModule: string,
        level: OwnerSeat,
      ) => {
        const pair = optionKeyPair(
          rubyName,
          tsName,
          tsFile,
          rubyModule,
          level,
          rubyOptionKeys,
          portedWithArgsMaps,
        );
        if (!pair || pair.candidates.length === 0) return;
        const positionalParams = pair.ruby.params
          .filter((p) => p.kind === "required" || p.kind === "optional")
          .map((p) => p.name);
        const keywordParams = (
          pair.owned ? pair.ruby.params : (rubyParamListsByName.get(rubyName) ?? []).flat()
        )
          .filter((p) => p.kind === "keyword")
          .map((p) => p.name);
        const verdict = matchOptionKeysAgainst(
          pair.ruby.keys,
          pair.candidates,
          positionalParams,
          pair.reads,
          keywordParams,
        );
        if (!verdict.comparable) return;
        optionKeysCompared++;
        if (verdict.missingInTs.length === 0 && verdict.extraInTs.length === 0) return;
        optionKeyMismatches.push({
          rubyFile,
          tsFile,
          rubyModule,
          rubyName,
          tsName,
          missingInTs: verdict.missingInTs,
          extraInTs: verdict.extraInTs,
        });
      };

      // Advisory literal-default check (literals.ts); shares matched pairs with arity.
      const checkLiterals = (rubyName: string, tsName: string, tsFile: string) => {
        const rubyParams = rubyParamsByName.get(rubyName);
        if (!rubyParams) return;
        const candidates = tsParamsByFileNameInPkg.get(tsFile)?.get(tsName) ?? [];
        if (candidates.length === 0) return;
        const res = compareDefaults(rubyParams, candidates, conventions);
        literalsCompared += res.compared;
        literalsSkipped += res.skipped;
        for (const m of res.mismatches) {
          literalMismatches.push({ rubyFile, tsFile, ...m, kind: "default" });
        }
      };

      // The one TS member a matched pair is held to (see resolveTsOwner), and
      // whether the pairing stayed ambiguous — in which case the gates record
      // nothing rather than compare against a member this Ruby body did not
      // port to.
      // Resolved twice where the full population leaves it ambiguous — see
      // `ownersWithBodies` for why the retry runs second.
      const resolveOwner = (
        rubyName: string,
        tsName: string,
        tsFile: string,
        rubyModule: string,
        level: OwnerSeat,
      ): {
        tsClass: string | undefined;
        ambiguous: boolean;
        tsOwners: ReadonlySet<string> | undefined;
      } => {
        const declared = tsOwnersByFileName.get(tsFile)?.get(tsName);
        const seated =
          tsName === "constructor" && rubyName === "initialize"
            ? includerConstructors.get(rubyModule)
            : undefined;
        if (seated !== undefined) return { tsClass: seated, ambiguous: false, tsOwners: declared };
        const bodied = ownersWithBodies(
          declared,
          tsBodylessOwnersByFileName.get(tsFile)?.get(tsName),
          tsBodiedOwnersByFileName.get(tsFile)?.get(tsName),
        );
        const first = resolveOwnerIn(declared, rubyName, tsName, tsFile, rubyModule, level);
        if (!first.ambiguous || bodied === declared) return { ...first, tsOwners: declared };
        const retry = resolveOwnerIn(bodied, rubyName, tsName, tsFile, rubyModule, level);
        return retry.ambiguous ? { ...first, tsOwners: declared } : { ...retry, tsOwners: bodied };
      };

      const resolveOwnerIn = (
        tsOwners: ReadonlySet<string> | undefined,
        rubyName: string,
        tsName: string,
        tsFile: string,
        rubyModule: string,
        level: OwnerSeat,
      ): { tsClass: string | undefined; ambiguous: boolean } => {
        const rubySeatOf = (rubyOwner: string) =>
          rubyOwnerSeat(rubyOwner, rubyKlassOwnerNames.has(ownerKey(rubyOwner, rubyName)));
        const rubySeat = ownsBody(rubyName) ? level : rubySeatOf(rubyModule);
        const seatOf = (tsOwner: string) =>
          tsOwnerSeat(
            tsOwner,
            tsStaticOwnersByFileName.get(tsFile)?.get(tsName),
            tsInstanceOwnersByFileName.get(tsFile)?.get(tsName),
          );
        const rubyIsWriter = RUBY_WRITER_NAME.test(rubyName);
        const rubyOwners = rubyOwnersByName.get(rubyName);
        const rubySeats = new Set([...(rubyOwners ?? [])].map(rubySeatOf));
        const bothLevels =
          seen.has(rubyLevelKey("class", rubyName)) && seen.has(rubyLevelKey("instance", rubyName));
        const exactSeat = [...(tsOwners ?? [])].filter(
          (o) =>
            seatOf(o) === level ||
            tsOwnerOnBothSeats(
              o,
              tsStaticOwnersByFileName.get(tsFile)?.get(tsName),
              tsInstanceOwnersByFileName.get(tsFile)?.get(tsName),
            ),
        );
        const onSeat = !bothLevels
          ? tsOwners
          : new Set(
              exactSeat.length > 0
                ? exactSeat
                : [...(tsOwners ?? [])].filter((o) => seatOf(o) === undefined),
            );
        const tsClass = resolveTsOwner(onSeat, rubyModule, {
          hosts: includeHosts(tsFile, rubyModule),
          seatOf,
          rubySeat,
          rubySeats,
          callSetOf: (tsOwner) =>
            tsCallsByFileNameOwner
              .get(tsFile)
              ?.get(pairedBodyName(rubyName, tsName, tsFile))
              ?.get(tsOwner),
          writerOf: (tsOwner) =>
            tsWriterOwnersByFileName.get(tsFile)?.get(tsName)?.has(tsOwner) === true &&
            (rubyIsWriter ||
              tsReaderOwnersByFileName.get(tsFile)?.get(tsName)?.has(tsOwner) !== true),
          rubyIsWriter,
        });
        const tsSeat = tsClass === undefined ? undefined : seatOf(tsClass);
        const ambiguous =
          ambiguousTsOwner(onSeat, tsClass) ||
          (!(rubyIsWriter && soleNamesake(rubyOwners, tsClass) === rubyModule) &&
            ambiguousRubyOwner(rubyOwners, onSeat, {
              rubySeat,
              tsSeat,
              rubyOwnersOnTsSeat: [...(rubyOwners ?? [])].filter((o) => rubySeatOf(o) === tsSeat)
                .length,
            }));
        return { tsClass, ambiguous };
      };

      const guardedOnly = new Map<string, { owner: string; tags: InlinedFrom[] }>();
      const includerConstructors = new Map<string, string>();
      const taggedOwnerOf = (fqn: string, tsFile: string): string | undefined => {
        const owner = resolveOwner("initialize", "constructor", tsFile, fqn, "instance").tsClass;
        const tags = owner && tsInlinedFromByFileOwner.get(tsFile)?.get(owner);
        if (!owner || !tags || !Object.hasOwn(rubyPkg.classes, fqn)) return owner;
        return rubyClassClaims(fqn, owner, tags, rubyPkg, moduleFqnByShort) ? owner : undefined;
      };
      const inlinedSegmentsFor = (
        rubyName: string,
        tsName: string,
        tsFile: string,
        rubyModule: string,
        level: OwnerSeat,
      ): MethodInfo[] => {
        if (tsName !== "constructor") {
          const byKey = tsInlinedMethodTagsByFile.get(tsFile);
          if (byKey === undefined) return [];
          const tsClass = resolveOwner(rubyName, tsName, tsFile, rubyModule, level).tsClass;
          const key = `${tsClass}#${tsName}`;
          const tags = byKey.get(key);
          const includer = (rubyPkg.classes[rubyModule] ??
            rubyPkg.modules[rubyModule]) as unknown as ClassInfo | undefined;
          if (tags === undefined || includer === undefined) return [];
          inlinedTagsCompared.add(`${tsFile} ${key}`);
          const ancestors = moduleAncestors(includer, rubyModule, rubyPkg.modules, (incName, ctx) =>
            resolveModuleName(incName, ctx, moduleFqnByShort),
          );
          return inlinedMethodSegments(
            includer.instanceMethods.find((m) => m.name === rubyName),
            taggedBodies(
              ruby,
              tags,
              sameFileInitializeModules(includer, ancestors, rubyPkg.modules, rubyName),
              `${pkg}/${tsFile} ${key}`,
            ),
          );
        }
        if (rubyName !== "initialize") return [];
        const guardedTags = guardedOnly.get(`${tsFile} ${rubyModule}`);
        if (guardedTags !== undefined) {
          inlinedTagsCompared.add(`${tsFile} ${guardedTags.owner}`);
          return taggedBodies(
            ruby,
            guardedTags.tags,
            [],
            `${pkg}/${tsFile} ${guardedTags.owner}#constructor`,
          ).map((m) => m.body);
        }
        const klass =
          (rubyPkg.classes[rubyModule] as unknown as ClassInfo | undefined) ??
          (includerConstructors.has(rubyModule)
            ? includerOf(rubyPkg.modules[rubyModule], rubyModule)
            : undefined);
        if (!klass) return [];
        const initializeOf = (fqn: string) =>
          (rubyPkg.modules[fqn] as unknown as ClassInfo | undefined)?.instanceMethods.find(
            (m) => m.name === "initialize",
          );
        const { ancestors } = ancestryOf(klass, rubyModule, rubyPkg, moduleFqnByShort);
        const sameFile = sameFileInitializeModules(klass, ancestors, rubyPkg.modules);
        const byOwner = tsInlinedFromByFileOwner.get(tsFile);
        const resolved = byOwner === undefined ? undefined : taggedOwnerOf(rubyModule, tsFile);
        const tsClass =
          resolved !== undefined && portsSiblingClass(resolved, rubyModule, rubyPkg.classes)
            ? undefined
            : resolved;
        if (tsClass !== undefined && byOwner?.has(tsClass)) {
          inlinedTagsCompared.add(`${tsFile} ${tsClass}`);
          const pair = { package: pkg, tsFile, owner: tsClass, rubyModule };
          if (!inlinedFromPairs.some((p) => JSON.stringify(p) === JSON.stringify(pair)))
            inlinedFromPairs.push(pair);
        }
        return inlinedSegments(
          klass.instanceMethods.find((m) => m.name === "initialize"),
          ancestors,
          sameFile.flatMap((module) => {
            const body = initializeOf(module);
            return body === undefined ? [] : [{ module, body }];
          }),
          taggedBodies(
            ruby,
            byOwner?.get(tsClass ?? "") ?? [],
            sameFile,
            `${pkg}/${tsFile} ${tsClass}#constructor`,
          ),
          klass.classMethods.find((m) => m.name === "new"),
        );
      };

      // Advisory calls-parity check: for a name-matched pair, flag Ruby body
      // calls that (a) map by naming convention to a method we ported and
      // (b) are absent from the TS body's call-set. A coarse body-fidelity
      // signal — never affects the parity %. Lossy: legitimate restructuring
      // (extracted helper, inlined call) shows up here, so it's advisory.
      const rubyCallToTsForBody = (
        rc: string,
        receivers: Record<string, string[]> | undefined,
      ): string[] | null =>
        ((receivers?.[rc] ?? ["self"]).includes("self")
          ? scopedSkipMirrorName(rc, rubyFile, pkg, conventions)
          : null) ??
        rubyCallToTsForReceivers(rc, pkg, receivers, rubyFileDefinesInstanceNew, conventions);

      const refuseWriterPair = (
        rubyName: string,
        tsName: string,
        tsFile: string,
        rubyModule: string,
        reason: string,
      ): void => {
        if (!RUBY_WRITER_NAME.test(rubyName) || !isTsWriter(tsFile, tsName)) return;
        if (rubySkeletonByName.get(rubyName) === undefined) return;
        refusedWriters.push({ rubyFile, rubyName, rubyModule, tsFile, tsName, reason });
      };

      const checkCalls = (
        rubyName: string,
        tsName: string,
        tsFile: string,
        rubyModule: string,
        level: OwnerSeat,
      ) => {
        // The call set is computed only under `--calls`, the mode that
        // writes and gates the artifact (see the artifact write below).
        if (!callsGate) return;
        const segments = inlinedSegmentsFor(rubyName, tsName, tsFile, rubyModule, level);
        const rubyOwned =
          segments.length > 0
            ? inlinedRubyBody(segments)
            : ownsBody(rubyName)
              ? rubyCallsByOwnerName.get(rubyBodyKey(rubyModule, level, rubyName))
              : {
                  calls: rubyCallsByName.get(rubyName) ?? [],
                  weak: rubyWeakCallsByName.get(rubyName) ?? [],
                  receivers: rubyCallReceiversByName.get(rubyName) ?? {},
                  receiverNames: rubyCallReceiverNamesByName.get(rubyName) ?? {},
                  stringEvals: rubyStringEvalCallsByName.get(rubyName) ?? [],
                };
        // A body whose every Ruby call is weak still gets compared:
        // significantMissingCalls returns empty for an empty `rubyCalls`, so the
        // pair is counted and found clean rather than leaving the population.
        // Returning early here keyed the denominator on the RUBY side alone, so
        // converging a false-positive class read as LOST coverage (RFC 0108).
        const rubyCalls = dropWeakCalls(rubyOwned?.calls, rubyOwned?.weak);
        const bodyName = pairedBodyName(rubyName, tsName, tsFile);
        const { tsClass, ambiguous, tsOwners } = resolveOwner(
          rubyName,
          tsName,
          tsFile,
          rubyModule,
          level,
        );
        const refuse = (reason: string): void =>
          refuseWriterPair(rubyName, tsName, tsFile, rubyModule, reason);
        if (ambiguous && segments.length < 2) {
          const owners = [...(rubyOwnersByName.get(rubyName) ?? []), ...(tsOwners ?? [])];
          return refuse(`several owners declare the accessor: ${owners.join(", ")}`);
        }
        if (
          ownerRecordsNothing(
            tsCallsByFileNameOwner,
            tsFile,
            bodyName,
            tsClass,
            tsOwners,
            tsBodylessOwnersByFileName.get(tsFile)?.get(tsName),
          )
        ) {
          return refuse("the owner the pair resolves to declares no such accessor");
        }
        const tsCandidateSets = tsCallsByFileName.get(tsFile)?.get(bodyName);
        if (!tsCandidateSets || tsCandidateSets.length === 0)
          return refuse("the accessor has no body");
        // Helper extraction / delegation transparency: the body is compared
        // against the calls of the same-file helpers it reaches, and a one-line
        // forwarder against the method it forwards to (see effectiveTsCalls).
        const own = partitionNegatedCalls(tsCandidateSets.flat());
        const sameFile = sameFilePartition(tsFile);
        const sameFileCalls = (n: string) => sameFile.get(n)?.calls;
        const reached = reachedSameFileMethods(
          bodyName,
          own.calls,
          sameFileCalls,
          SAME_FILE_CLOSURE_DEPTH,
          (n) => (n === bodyName ? own.foreignReads : sameFile.get(n)?.foreignReads),
        );
        const effective = effectiveTsCalls(
          bodyName,
          own.calls,
          (n) => callsNamed(n, "calls"),
          sameFileCalls,
          reached,
        );
        const graphCalls = includeGraphCalls(tsFile, bodyName);
        const tsCalls =
          graphCalls.calls.size === 0 ? effective : new Set([...effective, ...graphCalls.calls]);
        // A body compared against a helper's calls inherits its negated ones
        // too, or the helper's `!xs.includes(y)` would not count — same for a
        // wrapper and its delegate.
        const negatedTsCalls = new Set(own.negated);
        const tsNativeForms = new Set(own.nativeForms);
        for (const n of reached) {
          for (const c of sameFile.get(n)?.negated ?? []) negatedTsCalls.add(c);
          for (const c of sameFile.get(n)?.nativeForms ?? []) tsNativeForms.add(c);
        }
        if (isDelegatingWrapper(bodyName, own.calls)) {
          for (const c of callsNamed(bodyName, "negatedCalls")) negatedTsCalls.add(c);
        }
        for (const c of graphCalls.negated) negatedTsCalls.add(c);
        for (const c of graphCalls.nativeForms) tsNativeForms.add(c);
        for (const c of invokeForms(invokedNames(own.nativeForms))) tsNativeForms.add(c);
        callsCompared++;
        const significant = unreachableSingletonCallsDropped(
          significantCallsForReceivers(
            rubyOwned?.receivers,
            callsSignificant,
            tsNativeForms,
            rubyOwned?.receiverNames,
            conventions,
          ),
          level,
          rubyOwned?.receivers,
          (rc) => seen.has(rubyLevelKey("class", rc)) && !seen.has(rubyLevelKey("instance", rc)),
        );
        const mapCall = (rc: string) => rubyCallToTsForBody(rc, rubyOwned?.receivers);
        const missing = significantMissingCalls(
          rubyName,
          rubyCalls,
          tsCalls, // A `this:` receiver is not an argument — counting it would
          // promote zero-arg readers (`spawn`, `isReadonlyAttribute`) past the
          // gate the moment alias bindings started carrying real params.
          (c) => portedWithArgsSigs(tsFile, c).some((sig) => stripThis(sig).length > 0),
          mapCall,
          significant,
          (rc) => jsEnumerableAliases(rc, rubyOwned?.receivers?.[rc]),
          negatedTsCalls,
          rubyOwned?.calls ?? rubyCalls,
          conventions,
        );
        if (tsName === "constructor" && tsClass !== undefined) {
          missing.push(
            ...unassignedIvars(
              segments,
              tsAssignedIvarsByFileOwner.get(tsFile)?.get(tsClass),
              conventions,
            ),
          );
        }
        missing.push(
          ...missingSelfPredicates(
            rubyName,
            rubyCalls,
            tsCalls,
            rubyOwned?.receivers,
            (rc) => rubyDefinedInPkg.has(rc),
            (c) => portedWithArgsSigs(tsFile, c).length > 0,
            mapCall,
            significant,
            conventions,
          ).filter((row) => !missing.includes(row)),
        );
        const rubySkeleton =
          segments.length > 0
            ? inlinedRubySkeleton(segments)
            : ownsBody(rubyName)
              ? rubySkeletonByOwnerName.get(rubyBodyKey(rubyModule, level, rubyName))
              : rubySkeletonByName.get(rubyName);
        const mirrorFile = rubyFileToTs(rubyFile, pkg, false, conventions);
        const mirrored =
          mirrorFile === tsFile
            ? []
            : [
                ...new Set(
                  [
                    ...(skeletonsByOwner(
                      tsSkeletonBodiesByFileName.get(mirrorFile)?.get(bodyName),
                    )?.values() ?? []),
                  ].flat(),
                ),
              ];
        const skeletonFile = mirrored.length === 1 ? mirrorFile : tsFile;
        const tsSkeletonsByOwner = skeletonsByOwner(
          tsSkeletonBodiesByFileName.get(skeletonFile)?.get(bodyName),
        );
        const ownerSkeletons = skeletonsOfOwner(
          tsSkeletonByFileName.get(skeletonFile)?.get(bodyName),
          tsSkeletonsByOwner,
          tsClass,
        );
        const tsSkeletons =
          RUBY_WRITER_NAME.test(rubyName) &&
          new Set(ownerSkeletons?.map((s) => JSON.stringify(s))).size === 1
            ? ownerSkeletons?.slice(0, 1)
            : ownerSkeletons;
        if (
          rubySkeleton !== undefined &&
          tsSkeletons?.length === 1 &&
          !skeletonIsAnotherOwners(
            tsClass !== undefined &&
              tsCallsByFileNameOwner.get(skeletonFile)?.get(bodyName)?.get(tsClass) !== undefined,
            tsClass,
            tsSkeletonOwnersByFileName.get(skeletonFile)?.get(bodyName),
          )
        ) {
          const tsSkeletonOf = (name: string) => {
            const sets = tsSkeletonByFileName.get(skeletonFile)?.get(name);
            if (sets?.length === 1) return sets[0];
            const local = tsLocalSkeletonByFileName.get(skeletonFile)?.get(name);
            return local?.length === 1 ? local[0] : undefined;
          };
          const localSets = tsLocalSkeletonByFileName.get(skeletonFile)?.get(bodyName);
          const tsOwnNameDelegate = localSets?.length === 1 ? localSets[0] : undefined;
          const tsFolded = foldSkeletonTokens(tsSkeletons[0], "ts", rubySkeleton);
          const receiptsOf = (
            byFileName: typeof tsInventedArmTagsByFileName,
            used: typeof armTagsUsed,
          ): string[] | undefined => {
            const tags = tagsForOwner(
              byFileName.get(skeletonFile)?.get(bodyName),
              tsClass,
              tsBodylessOwnersByFileName.get(skeletonFile)?.get(tsName),
            );
            seedComparedTagKey(used, tags, callTagKey(skeletonFile, tsClass ?? "*", bodyName));
            return (
              tags &&
              [...tags].flatMap(([token, n]) => Array<string>(Number(n) || 1).fill(token)).sort()
            );
          };
          const inventedArms = receiptsOf(tsInventedArmTagsByFileName, armTagsUsed);
          const missingRailsRaises = receiptsOf(tsMissingRaiseTagsByFileName, raiseTagsUsed);
          const bodies = tsSkeletonBodiesByFileName.get(skeletonFile)?.get(bodyName);
          const receiptSite =
            (inventedArms || missingRailsRaises) &&
            [...(bodies ?? [])].find(([, body]) => body.skeleton === tsSkeletons[0])?.[0];
          callSkeletons.push({
            rubyFile,
            rubyName,
            rubyOwner: rubyModule,
            rubySeat: level,
            tsFile: skeletonFile,
            ...tsMemberOf(bodyName),
            ...(tsClass !== undefined ? { tsOwner: tsClass } : {}),
            ruby: foldSkeletonTokens(rubySkeleton, "ruby", tsFolded),
            ts: tsFolded,
            rubyHelpers: sameFileHelperSkeletons(
              rubyName,
              rubySkeleton,
              (n) => rubySkeletonByName.get(n),
              "ruby",
            ),
            tsHelpers: sameFileHelperSkeletons(
              bodyName,
              tsSkeletons[0],
              tsSkeletonOf,
              "ts",
              tsOwnNameDelegate,
            ),
            ...(inventedArms ? { inventedArms } : {}),
            ...(missingRailsRaises ? { missingRailsRaises } : {}),
            ...(receiptSite ? { receiptSite } : {}),
          });
        } else if (rubySkeleton !== undefined) {
          refuse(`${tsClass ?? tsFile} holds ${tsSkeletons?.length ?? 0} bodies for the accessor`);
        }
        const seqSets = tsCallSeqByFileName.get(tsFile)?.get(bodyName);
        const ordered: string[] = [];
        if (seqSets?.length === 1 && !isDelegatingWrapper(bodyName, own.calls)) {
          ordered.push(
            ...reorderedCalls(
              rubyName,
              rubyCalls,
              seqSets[0].filter(
                (c) => c === NATIVE_SPREAD || partitionNegatedCalls([c]).calls.size > 0,
              ),
              (c) => portedWithArgsSigs(tsFile, c).some((sig) => stripThis(sig).length > 0),
              (rc) => rubyCallToTsForBody(rc, rubyOwned?.receivers),
              callsSignificant,
              rubyOwned?.calls ?? rubyCalls,
              undefined,
              (rubyOwned?.stringEvals.length ?? 0) > 0,
              conventions,
            ),
          );
        }
        const tags = tagsForOwner(
          tsMissingCallTagsByFileName.get(tsFile)?.get(bodyName),
          tsClass,
          tsBodylessOwnersByFileName.get(tsFile)?.get(tsName),
        );
        const tsDeclFile = declFileFor(tsDeclFileByFileNameOwner, tsFile, tsName, tsClass);
        let flagged = [...missing, ...ordered];
        if (tags !== undefined && tags.size > 0) {
          const tagKey = callTagKey(tsFile, tsClass ?? "*", bodyName);
          const used = callTagsUsed.get(tagKey) ?? callTagsUsed.set(tagKey, new Set()).get(tagKey)!;
          const applied = applyCallTags(flagged, tags, used);
          flagged = applied.kept;
          for (const s of applied.suppressed) {
            suppressedCalls.push({
              tsFile,
              rubyName,
              tsClass,
              tsDeclFile,
              ...tsMemberOf(bodyName),
              ...s,
            });
          }
        }
        if (flagged.length === 0) return;
        const flaggedReceivers: Record<string, string[]> = {};
        for (const f of flagged) {
          const call = callOf(f);
          const kinds = rubyOwned?.receivers?.[call];
          if (kinds) flaggedReceivers[call] = kinds;
        }
        callMismatches.push({
          rubyFile,
          tsFile,
          rubyName,
          ...tsMemberOf(bodyName),
          tsClass,
          tsDeclFile,
          missing: flagged,
          ...(Object.keys(flaggedReceivers).length > 0 ? { receivers: flaggedReceivers } : {}),
        });
      };

      // Advisory call-argument check (RFC 0095), on the pair checkCalls
      // receives; computed only under `--calls`, the mode that writes it.
      const checkCallArgs = (
        rubyName: string,
        tsName: string,
        tsFile: string,
        rubyModule: string,
        level: OwnerSeat,
      ) => {
        if (!callsGate) return;
        // Near the exclusion checkCalls makes through `dropWeakCalls`: a call on
        // an inert receiver (`xs.map`, `opts.fetch`) collides by name with an
        // unrelated ported method and says nothing about the port. Decided per
        // SITE, on the flag extract-ruby-api.rb#record_call_site records from
        // `inert_receiver?` — the call-set gate has no per-site identity and can
        // only drop whole NAMES, but here a name that is weak at one site and a
        // genuine call at another would lose both sites to a name filter. See
        // {@link comparableRubySites} below for when a weak site is kept.
        const segments = inlinedSegmentsFor(rubyName, tsName, tsFile, rubyModule, level);
        const rubyOwnSites =
          segments.length > 0
            ? inlinedRubyCallArgs(segments)
            : ownsBody(rubyName)
              ? rubyCallArgsByOwnerName.get(rubyBodyKey(rubyModule, level, rubyName))
              : rubyCallArgsByName.get(rubyName);
        // Also dropped: a receiver-less zero-arg read of an `attr_reader` name.
        // Ruby spells such a read exactly like a call, so `if foreign_key`
        // (schema_definitions.rb:241) arrives as a second, zero-arg
        // `foreign_key` site beside the body's real `table.foreign_key(...)`
        // (:242) — and the port, carrying the reader as a FIELD, has only the
        // real one. Left in, the pairing hands the guard read the port's
        // genuine call and manufactures a shape row for a correct body.
        const rubyReadableSites = rubyOwnSites?.filter(
          (s) =>
            !(
              s.args.length === 0 &&
              s.recv === undefined &&
              rubyReaderNames.has(ownerKey(rubyModule, s.name))
            ),
        );
        if (!rubyReadableSites || rubyReadableSites.length === 0) return;
        // Two overloads/overrides under one (file, name) give no ground for
        // choosing whose call sites the Ruby ones pair against — as for a
        // skeleton record, only an unambiguous TS body compares.
        const bodyName = pairedBodyName(rubyName, tsName, tsFile);
        const { tsClass, ambiguous, tsOwners } = resolveOwner(
          rubyName,
          tsName,
          tsFile,
          rubyModule,
          level,
        );
        if (ambiguous && segments.length < 2) return;
        if (
          ownerRecordsNothing(
            tsCallArgsByFileNameOwner,
            tsFile,
            bodyName,
            tsClass,
            tsOwners,
            tsBodylessOwnersByFileName.get(tsFile)?.get(tsName),
          )
        ) {
          return;
        }
        const everyTsSite = ownerCallArgSites(
          tsCallArgsByFileNameOwner,
          tsCallArgsByFileName,
          tsFile,
          bodyName,
          tsClass,
        );
        if (everyTsSite === undefined) return;
        const everyRubySite = foldReaderProcCalls(rubyReadableSites, everyTsSite, conventions);
        const bodylessOwners = tsBodylessOwnersByFileName.get(tsFile)?.get(tsName);
        const argTags = tagsForOwner(
          tsMissingArgTagsByFileName.get(tsFile)?.get(bodyName),
          tsClass,
          bodylessOwners,
        );
        const nameTags = tagsForOwner(
          tsMissingNameTagsByFileName.get(tsFile)?.get(bodyName),
          tsClass,
          bodylessOwners,
        );
        const tagKey = callTagKey(tsFile, tsClass ?? "*", bodyName);
        for (const ruby of optionalCallsOf(everyRubySite, everyTsSite, conventions)) {
          seedComparedTagKey(argTagsUsed, argTags, tagKey);
          if (argTags?.has(ruby.name)) {
            argTagsUsed.get(tagKey)!.add(ruby.name);
            suppressedArgCalls.push({
              tsFile,
              rubyName,
              ...tsMemberOf(bodyName),
              tsClass,
              call: ruby.name,
              reason: argTags.get(ruby.name) ?? "",
            });
          } else {
            optionalCalls.push({
              rubyFile,
              rubyModule,
              tsFile,
              rubyName,
              ...tsMemberOf(bodyName),
              call: ruby.name,
            });
          }
        }
        const isGated = (site: CallSite): boolean => !site.flags.includes("underscored");
        const tsSites = everyTsSite.filter(isGated);
        // `rubyOwnersByName` is built per Ruby FILE, a few lines up: its keys are
        // the names THIS file (with its included modules flattened in) declares.
        const rubySites = comparableRubySites(
          everyRubySite.filter(isGated),
          tsSites,
          (name) => rubyOwnersByName.has(name),
          conventions,
        );
        if (rubySites.length === 0) return;
        for (const { ruby, ts } of pairCallSites(rubySites, tsSites, conventions)) {
          const result = compareCallArgs(
            ruby,
            ts,
            rubyName,
            (ts.installedParams !== undefined ? [ts.installedParams] : undefined) ??
              (ts.newOf !== undefined ? inheritedConstructorSigs(ts.newOf, tsFile) : undefined) ??
              resolveCalleeSigs(
                portedWithArgsSigs(tsFile, ts.name),
                deps.flatMap((names) => names.params.get(ts.name) ?? []),
                ts.recv === undefined && tsClass !== undefined
                  ? (tsParamsByFileOwnerNameInPkg.get(tsFile)?.get(`${tsClass}#${ts.name}`) ?? [])
                  : [],
              ),
            rubyParamsByName.get(ruby.name),
            conventions,
          );
          if (result.verdict === "skip") {
            callArgsSkipped[result.reason]++;
            continue;
          }
          callArgsCompared++;
          seedComparedTagKey(argTagsUsed, argTags, tagKey);
          seedComparedTagKey(nameTagsUsed, nameTags, tagKey);
          if (result.verdict !== "mismatch") continue;
          // A call-site receipt (`@missingRailsArgs <call> — <reason>`) takes
          // this deviation off the baseline: the reason is reviewed in the diff
          // where the code is, exactly as `@missingRailsCall` does for the
          // call-SET gate.
          if (argTags?.has(ruby.name)) {
            argTagsUsed.get(tagKey)!.add(ruby.name);
            suppressedArgCalls.push({
              tsFile,
              rubyName,
              ...tsMemberOf(bodyName),
              tsClass,
              call: ruby.name,
              reason: argTags.get(ruby.name) ?? "",
            });
            continue;
          }
          const receipts =
            result.class === "naming" && nameTags
              ? differingRefPairs(result.rubyArgs, result.tsArgs, conventions).flatMap(([r]) =>
                  nameTags.has(r) ? [r] : [],
                )
              : [];
          for (const r of receipts) nameTagsUsed.get(tagKey)!.add(r);
          callArgMismatches.push({
            rubyFile,
            rubyModule,
            tsFile,
            rubyName,
            ...tsMemberOf(bodyName),
            call: ruby.name,
            class: result.class,
            rubyArgs: result.rubyArgs,
            tsArgs: result.tsArgs,
            ...(receipts.length > 0 ? { receipts: [...new Set(receipts)] } : {}),
          });
        }
      };

      // Advisory arity check for one name-matched pair: flag when the Ruby and
      // TS positional-arg ranges don't overlap (see arity.ts). Also drives the
      // option-key check, which shares the same matched (ruby, ts) pairs.
      // Source-hash pinning (RFC 0025): record the current normalized Ruby body
      // digest for this matched pair, keyed by (rubyFile, rubyName). The pin
      // manifest (packages/<pkg>/parity/body-pins.json) opts specific pairs in; lint-body-pins.ts
      // diffs the pinned digests against this artifact to flag upstream drift.
      const checkBody = (rubyName: string, tsName: string, tsFile: string) => {
        const digest = rubyBodyDigestByName.get(rubyName);
        if (!digest) return;
        bodyHashRecords.push({ rubyFile, rubyName, tsFile, tsName, digest });
      };

      const checkArity = (
        rubyName: string,
        tsName: string,
        tsFile: string,
        rubyModule = "",
        // A pair whose TS side is not this Ruby method's counterpart at all —
        // an `include` seam forwarding to the file that mirrors the mixin, or
        // a Ruby writer that landed on the reader's body. Only the CALL gates
        // read a body, so only they are skipped; arity, option keys, literals
        // and the body pin all still compare the pair by signature.
        skipCalls = false,
        // The TS file was reached by the misplaced-cluster GUESS rather than the
        // conventional path, so the pairing is not evidence of a rename and no
        // rename can close a row it produces (`renderer/object_renderer.rb`
        // guessed onto `abstract-renderer.ts` reported two). Parameter NAMES are
        // skipped for it; every other check still compares the pair.
        guessedFile = false,
        level: OwnerSeat = rubyOwnerSeat(rubyModule, false),
        hostHomonym = false,
        heldBy?: string,
      ) => {
        checkOptionKeys(rubyName, tsName, tsFile, rubyModule, level);
        checkLiterals(rubyName, tsName, tsFile);
        if (!skipCalls) {
          checkCalls(rubyName, tsName, tsFile, rubyModule, level);
          checkCallArgs(rubyName, tsName, tsFile, rubyModule, level);
        } else if (heldBy !== undefined) {
          const reason = `another definition holds the accessor: ${heldBy}`;
          refuseWriterPair(rubyName, tsName, tsFile, rubyModule, reason);
        }
        checkBody(rubyName, tsName, tsFile);
        if (isArityOverridden(rubyName, rubyFile, conventions)) return;
        // Ruby writers (`foo=`) map to a TS setter/assignable property; the name
        // match already confirms it exists and arity isn't meaningful here.
        if (rubyName.endsWith("=")) return;
        const rubyParams = rubyParamsByName.get(rubyName);
        if (!rubyParams) return;
        const ownerSigs =
          tsName === "constructor"
            ? tsParamsByFileOwnerNameInPkg
                .get(tsFile)
                ?.get(`${rubyModule.split("::").at(-1) ?? rubyModule}#${tsName}`)
            : undefined;
        const candidates = arityCandidates(
          (tsName === "constructor"
            ? (ownerSigs ?? [])
            : (tsParamsByFileNameInPkg.get(tsFile)?.get(tsName) ?? [])
          ).filter((sig) => !tsWriterSigs.has(sig)),
          rubyClassAttributeNames.has(rubyName)
            ? []
            : [
                ...(tsParamsByName.get(tsName) ?? []),
                ...(tsInheritedDepParams.get(tsFile)?.get(tsName) ?? []),
              ],
          /(^|\/)core_ext\//.test(rubyFile),
        );
        if (candidates.length === 0) return;
        if (!rubyForwardingNames.has(rubyName) && !guessedFile) {
          for (const blockOwner of rubyBlockOwners.get(`${level}|${rubyName}`) ?? []) {
            blockParamsCompared++;
            const short = blockOwner.split("::").at(-1) ?? blockOwner;
            const seat = tsOwnerSeat(
              short,
              tsStaticOwnersByFileName.get(tsFile)?.get(tsName),
              tsInstanceOwnersByFileName.get(tsFile)?.get(tsName),
            );
            const ownerSigs =
              seat !== undefined && seat !== level
                ? undefined
                : tsBlockSigsByFileOwnerName.get(tsFile)?.get(`${short}#${tsName}`);
            const sigs = ownerSigs ?? tsBlockSigsByFileName.get(tsFile)?.get(tsName) ?? [];
            if (dropsBlock(true, sigs)) {
              blockParamMismatches.push({
                rubyFile,
                tsFile,
                rubyModule: blockOwner,
                rubyName,
                tsName,
              });
            }
          }
        }
        // Parameter NAMES (param-names.ts) — a separate finding from arity, and
        // measured on the same matched pairs: a port that keeps Ruby's arg count
        // and renames every arg is 100% on arity and 0% here. Only pairs that
        // line up positionally are compared, so a length disagreement stays
        // arity's row rather than being charged twice.
        if (
          !rubyForwardingNames.has(rubyName) &&
          !guessedFile &&
          !predicatePairedWithBareTwin(rubyName, tsName, twinRubyNames, conventions)
        ) {
          // Scoped per-FILE, unlike arity's global pool: a name is only weak
          // evidence of identity for parameter SPELLINGS. `initialize` pools
          // every constructor in the package, so `Table#initialize(name, as:,
          // klass:, type_caster:)` would align against an unrelated 4-arg
          // constructor and report three renames that exist nowhere.
          let fileCandidates = tsParamsByFileNameInPkg.get(tsFile)?.get(tsName) ?? [];
          if (tsName === "constructor") {
            const byOwner = tsParamsByFileOwnerNameInPkg.get(tsFile);
            if (byOwner) {
              fileCandidates = [];
              for (const [key, sigs] of byOwner) {
                const [owner, name] = key.split("#");
                if (name !== tsName) continue;
                if (
                  isNestedConstructorHomonym(
                    owner,
                    rubyOwnerShortNames,
                    rubyOwnersDefiningInitialize,
                  )
                ) {
                  continue;
                }
                fileCandidates.push(...sigs);
              }
            }
          }
          // A clean candidate anywhere in the file settles the pair: which
          // declaration carries Rails' identifiers (the `this`-typed function,
          // the interface re-declaring it, the class assigning it) is the mixin
          // idiom's business. Only when nothing aligns cleanly does the owner
          // decide, so the nearest-fitting SIBLING CLASS cannot stand in —
          // `OutputBuffer#capture(*args)` reported `args → fn` off
          // `StreamingBuffer#capture(fn)` (buffers.rb:72,126).
          let verdict = matchParamNamesAgainst(rubyParams, fileCandidates, conventions);
          // A clean alignment against ANY same-file Ruby definition of the
          // name settles it, the Ruby-side twin of the rule above.
          for (const other of rubyParamListsByName.get(rubyName) ?? []) {
            if (verdict.rows.length === 0) break;
            const otherVerdict = matchParamNamesAgainst(other, fileCandidates, conventions);
            if (otherVerdict.aligned && otherVerdict.rows.length === 0) verdict = otherVerdict;
          }
          if (verdict.rows.length > 0) {
            const rubyOwner = rubyModule.split("::").at(-1) ?? rubyModule;
            const byOwnerName = tsParamsByFileOwnerNameInPkg.get(tsFile);
            verdict = matchParamNamesAgainst(
              rubyParams,
              byOwnerName?.get(`${rubyOwner}#${tsName}`) ?? [],
              conventions,
            );
          }
          if (verdict.aligned) {
            paramNamesCompared++;
            for (const row of verdict.rows) {
              paramNameMismatches.push({
                rubyFile,
                rubyModule,
                tsFile,
                rubyName,
                tsName,
                position: row.position,
                rubyParam: row.ruby,
                tsParam: row.ts,
              });
            }
          }
        }
        // A `delegate`/unresolved-`alias` entry carries a placeholder `[0-0]`, not a
        // signature — comparing it against the real TS arity is noise, so it is
        // skipped before `arityCompared` counts it. Placed AFTER the no-candidate
        // guard so the tally means "pairs that would otherwise have been compared".
        if (rubyForwardingNames.has(rubyName)) {
          arityForwardingSkipped++;
          return;
        }
        if (hostHomonym) return;
        if (candidates.every((c) => shouldSkipArity(rubyParams, c))) return;
        const verdict = matchArityAgainst(rubyParams, candidates);
        const runsHook = COPY_HOOKS.get(rubyName)?.includes(tsName) === true;
        if (runsHook && !verdict.matched && verdict.tsRange.max === 0) return;
        arityCompared++;
        if (verdict.matched) return;
        arityMismatches.push({
          rubyFile,
          tsFile,
          rubyName,
          tsName,
          rubySig: renderSig(rubyParams, "ruby"),
          tsSig: renderSig(verdict.tsParams, "ts"),
          rubyRange: verdict.rubyRange,
          tsRange: verdict.tsRange,
        });
      };

      // Misplaced-file detection: tally per-sibling-file how many of
      // this Ruby file's expected TS candidates land there, then pick
      // the strongest cluster (see `selectMisplacedFile` for thresholds).
      let misplacedActualFile: string | null = null;
      if (!tsFileExists && seen.size > 0) {
        const fileHits = new Map<string, number>();
        for (const [, { rubyName, rubyModule }] of seen) {
          const candidates = rubyMethodToTsForFqn(
            rubyModule,
            rubyName,
            undefined,
            pkg,
            conventions,
          );
          if (!candidates) continue;
          const containingFiles = new Set<string>();
          for (const c of candidates) {
            const files = tsFilesByMethod.get(c);
            if (files) for (const f of files) containingFiles.add(f);
          }
          for (const f of containingFiles) {
            fileHits.set(f, (fileHits.get(f) || 0) + 1);
          }
        }
        misplacedActualFile = selectMisplacedFile(fileHits, seen.size, `${pkg}:${rubyFile}`);
      }
      const actualMethods = misplacedActualFile
        ? tsMethodsByFile.get(misplacedActualFile) || new Set<string>()
        : null;
      const hasTsCounterpart = rubyFileHasTsCounterpart(tsFileExists, misplacedActualFile);

      // The Ruby names this file expects, so a writer whose reader is present
      // resolves to `set#{Name}` instead of stealing the reader's TS body
      // (see the `name.endsWith("=")` arm of `rubyMethodToTsIgnoringSkip`).
      const siblingRubyNames = new Set([...seen.values()].map((m) => m.rubyName));
      const twinRubyNames = new Set([
        ...siblingRubyNames,
        ...crossPackageIncludedMethodNames(
          items.map((item) => item.info),
          pkg,
          ruby,
        ),
      ]);

      for (const [owner, tags] of tsInlinedFromByFileOwner.get(expectedTs) ?? []) {
        if (tags.every((tag) => tag.guarded === true)) continue;
        const claimed = items.some(
          ({ fqn }) =>
            Object.hasOwn(rubyPkg.classes, fqn) && taggedOwnerOf(fqn, expectedTs) === owner,
        );
        const fqn = moduleOfTaggedConstructor(
          owner,
          tags,
          items,
          rubyPkg.modules,
          (incName, contextFqn) => resolveModuleName(incName, contextFqn, moduleFqnByShort),
        );
        if (!claimed && fqn !== undefined) includerConstructors.set(fqn, owner);
      }

      const neutralClaims = new Set<string>();
      const copyHookClaims = new Set<string>();
      for (const [
        _dedupeKey,
        { level, rubyName, rubyModule, notes, mixinFile, definedInFile, generated, tsMirrorNames },
      ] of seen) {
        // Null once the sibling set is known (`new` beside `initialize`), so it
        // is dropped the way `seen`'s own no-candidate gate drops one.
        const ownerIsModule = Object.hasOwn(rubyPkg.modules, rubyModule);
        const classMethodsNew =
          rubyName === "new" &&
          level === "class" &&
          (
            rubyPkg.modules[`${rubyModule}::ClassMethods`] as unknown as ClassInfo | undefined
          )?.instanceMethods.some((m) => m.name === "new") === true;
        const extendedInFile =
          classMethodsNew &&
          items.some(
            (item) =>
              Object.hasOwn(rubyPkg.classes, item.fqn) &&
              [rubyModule, `${rubyModule}::ClassMethods`].some((fqn) =>
                moduleIncluderFqns.get(fqn)?.has(item.fqn),
              ),
          );
        const ownNew =
          rubyName === "new" && level === "class" && (!ownerIsModule || extendedInFile);
        const mirrorCandidates =
          tsMirrorNames !== undefined
            ? scopedSkipMirrorCandidates(tsMirrorNames, tsMethods)
            : ownNew
              ? [...(tsMethods.has("new") ? ["new"] : []), ...OWN_NEW_TS_CANDIDATES]
              : rubyMethodToTsForFqn(
                  rubyModule,
                  rubyName,
                  classMethodsNew ? undefined : siblingRubyNames,
                  pkg,
                  conventions,
                );
        if (mirrorCandidates === null) continue;
        const self = `${rubyFile}#${rubyName}`;
        const claimTsMember = (tsFile: string, tsName: string): (() => string | undefined) => {
          const candidate = tsCandidates.indexOf(tsName);
          return tsMemberClaims.claim(tsFile, tsName, {
            self,
            candidate: candidate === -1 ? tsCandidates.length : candidate,
            conventional: tsFile === expectedTs,
          });
        };
        const besideInitialize =
          ownNew &&
          (rubyPkg.classes[rubyModule] as unknown as ClassInfo | undefined)?.instanceMethods.some(
            (m) => m.name === "initialize",
          ) === true;
        const tsCandidates = moduleInitializeCandidates(
          rubyName,
          ownerIsModule,
          tsMethods,
          level !== "class" && tsColumnReadersByFile.get(expectedTs)?.has(rubyName) === true
            ? [rubyName, ...mirrorCandidates]
            : mirrorCandidates,
        );
        const notePredicateKind = (tsFile: string, tsName: string) => {
          const admits = tsAdmitsBooleanByFileName.get(tsFile)?.get(tsName);
          if (rubyName.endsWith("?")) predicatesCompared++;
          if (predicateKindMismatch(rubyName, tsName, admits, conventions)) {
            predicateKindMismatches.push({ rubyFile, rubyName, rubyModule, tsFile, tsName });
          }
        };

        // Check direct match first — find which candidate matched
        const bothLevels =
          seen.has(rubyLevelKey("class", rubyName)) && seen.has(rubyLevelKey("instance", rubyName));
        let neutralTaken = false;
        const firstMatch = tsCandidates.find((c) => {
          if (!tsMethods.has(c)) return false;
          if (copyHookClaimed(rubyName, c, copyHookClaims)) return false;
          if (!bothLevels || level === undefined) return true;
          const declared = tsDeclaresOnLevel(
            level,
            tsOwnersByFileName.get(expectedTs)?.get(c),
            tsStaticOwnersByFileName.get(expectedTs)?.get(c),
            tsInstanceOwnersByFileName.get(expectedTs)?.get(c),
          );
          if (declared === "seat") return true;
          if (declared === undefined || neutralTaken) return false;
          if (neutralClaims.has(c)) {
            neutralTaken = true;
            return false;
          }
          neutralClaims.add(c);
          return true;
        });
        const isDeclOnly = (c: string) =>
          !(generated === true && tsDeclaredNamesByFileName.get(expectedTs)?.has(c) === true) &&
          declarationOnlyInFile(
            expectedTs,
            c,
            tsBodylessOwnersByFileName,
            tsBodiedOwnersByFileName,
            notes,
            tsAliasNamesByFileName,
          );
        const directMatch =
          firstMatch !== undefined && !bothLevels && isDeclOnly(firstMatch)
            ? (tsCandidates.find(
                (c) =>
                  c !== firstMatch &&
                  tsMethods.has(c) &&
                  !copyHookClaimed(rubyName, c, copyHookClaims) &&
                  !isDeclOnly(c) &&
                  !predicateKindMismatch(
                    rubyName,
                    c,
                    tsAdmitsBooleanByFileName.get(expectedTs)?.get(c),
                  ),
              ) ?? firstMatch)
            : firstMatch;
        // A candidate whose only declaration here is a bodyless signature is
        // not a port — see `declarationOnlyInFile`. The direct-match arm is
        // skipped so the mixin / reopening / misplaced arms below still get
        // their shot: `Included<>` declares the mixin's members on the host and
        // the bodies live in the mixin's own file, which is a real port and
        // credits as a move. Only a name nothing else accounts for lands in the
        // `declarationOnly` column, counted as a miss so the file's percentage
        // states what a Rails developer would find on opening it.
        let declOnly = directMatch !== undefined && isDeclOnly(directMatch);
        // The bodyless name to report, which for the misplaced-cluster arm
        // below is not `directMatch` (that arm runs because the expected file
        // does not exist at all).
        let declOnlyTsName = declOnly ? directMatch : undefined;
        if (directMatch !== undefined && COPY_HOOKS.has(rubyName)) copyHookClaims.add(directMatch);
        if (directMatch && !declOnly) {
          fileMatched++;
          if (besideInitialize && directMatch === "constructor") continue;
          notePredicateKind(expectedTs, directMatch);
          // A method Ruby flattened onto this host through `include` is ported
          // ONCE, in the file mirroring the mixin's own — `PostgreSQL::Quoting`
          // (`postgresql/quoting.rb:143`) into postgresql/quoting.ts — and the
          // host keeps only the `include` seam. The seam makes none of the
          // mixin's calls, so holding it to them charges the port twice for one
          // body; the mixin's own bucket compares the real one.
          const mixinCredit = mixinMethodCreditedToOwnFile(
            { rubyName, rubyModule, mixinFile },
            rubyFile,
            pkg,
            (f) => byFile.has(f),
            tsMethodsByFile,
            conventions,
          );
          const seam = mixinCredit !== null;
          const sharesBody =
            seam ||
            writerPairedWithReader(
              rubyName,
              directMatch,
              siblingRubyNames,
              isTsWriter(expectedTs, directMatch),
              conventions,
            );
          const claimedBy = sharesBody ? () => undefined : claimTsMember(expectedTs, directMatch);
          scoring.push(() => {
            const claimant = claimedBy();
            const skipCalls = sharesBody || claimant !== undefined;
            checkArity(
              rubyName,
              directMatch,
              expectedTs,
              rubyModule,
              skipCalls,
              false,
              level,
              underscoredHostHomonym(directMatch, rubyName, mixinCredit),
              claimant ?? mixinCredit?.tsFile,
            );
            if (skipCalls) return;
            const tsOwners = tsOwnersByFileName.get(expectedTs)?.get(directMatch);
            for (const other of rubyOwnersByName.get(rubyName) ?? []) {
              if (other === rubyModule) continue;
              const otherLevel = rubyOwnerSeat(
                other,
                rubyKlassOwnerNames.has(ownerKey(other, rubyName)),
              );
              if (otherLevel !== level) continue;
              if (!tsOwners?.has(other.split("::").at(-1) ?? other)) continue;
              checkCalls(rubyName, directMatch, expectedTs, other, otherLevel);
              checkOptionKeys(rubyName, directMatch, expectedTs, other, otherLevel);
            }
          });
          continue;
        }

        const creditedBy =
          ownerIsModule && mixinFile === undefined && (level === "instance" || classMethodsNew)
            ? inlinedHookCreditedBy(
                classMethodsNew ? `${rubyModule}::ClassMethods` : rubyModule,
                classMethodsNew ? "new" : rubyName,
                pkg,
                moduleIncluderFiles.get(rubyModule) ?? new Set(),
                tsInlinedHookTags,
              )
            : undefined;
        if (creditedBy !== undefined) {
          checkBody(rubyName, creditedBy.tsName, creditedBy.tsFile);
          fileMatched++;
          continue;
        }

        if (!hasTsCounterpart) {
          if (
            mixinMethodCreditedToOwnFile(
              { rubyName, rubyModule, mixinFile },
              rubyFile,
              pkg,
              (f) => byFile.has(f),
              tsMethodsByFile,
              conventions,
            )
          )
            continue;
          fileMissing++;
          missingMethods.push({ level, rubyName, tsName: tsCandidates[0], rubyModule });
          continue;
        }

        // Check include chain — track which candidate and file matched. Skipped
        // for a declaration-only name: this arm credits the port to a TS class
        // that mixes the module in, which for `crud.ts` is `select-manager.ts`
        // — the includer holding the four bodies Rails puts in `crud.rb`. That
        // is the drift, not a port of it. The mixin / reopening arms below are
        // unaffected; they credit a body in the file mirroring the mixin's OWN
        // Rails file, which is where Rails put it.
        let foundViaInclude: string | null = null;
        let matchedCandidate: string | null = null;
        for (const candidate of tsCandidates) {
          for (const { file, methods } of includerMethodSetsByOwner.get(rubyModule) ?? []) {
            if (
              methods.has(candidate) &&
              (!bothLevels ||
                level === undefined ||
                includerAdmitsOnLevel(
                  tsDeclaresOnLevel(
                    level,
                    tsOwnersByFileName.get(file)?.get(candidate),
                    tsStaticOwnersByFileName.get(file)?.get(candidate),
                    tsInstanceOwnersByFileName.get(file)?.get(candidate),
                  ),
                  neutralTaken,
                ))
            ) {
              foundViaInclude = file;
              matchedCandidate = candidate;
              break;
            }
          }
          if (foundViaInclude) break;
        }

        const credit = crossFileCredit(
          { rubyName, rubyModule, mixinFile, definedInFile, notes },
          rubyFile,
          pkg,
          (f) => byFile.has(f),
          tsMethodsByFile,
          tsBodylessOwnersByFileName,
          tsBodiedOwnersByFileName,
          tsAliasNamesByFileName,
          foundViaInclude && !declOnly
            ? { tsName: matchedCandidate!, tsFile: foundViaInclude }
            : null,
          conventions,
        );

        if (credit !== null) {
          fileMatched++;
          if (credit.arm === "include") {
            notePredicateKind(credit.compared!.tsFile, credit.compared!.tsName);
          }
          if (credit.compared !== null) {
            const { tsName, tsFile } = credit.compared;
            const sharesBody =
              credit.arm === "include" &&
              (includeCreditPairsAnOverride(mixinFile, rubyNamesByMirrorTs.get(tsFile), rubyName) ||
                includeCreditPairsACopy(
                  mixinFile,
                  declFileFor(tsMixedInFromByFileNameOwner, tsFile, tsName, undefined),
                  pkg,
                  conventions,
                ) ||
                writerPairedWithReader(
                  rubyName,
                  tsName,
                  siblingRubyNames,
                  isTsWriter(tsFile, tsName),
                  conventions,
                ));
            const claimedBy = sharesBody ? () => undefined : claimTsMember(tsFile, tsName);
            scoring.push(() => {
              const claimant = claimedBy();
              checkArity(
                rubyName,
                tsName,
                tsFile,
                rubyModule,
                sharesBody || claimant !== undefined,
                false,
                level,
                false,
                claimant ?? tsFile,
              );
            });
          }
          moves.push({
            tsName: credit.move.tsName,
            rubyName,
            rubyModule,
            expectedFile: expectedTs,
            actualFile: credit.move.tsFile,
            ...(credit.move.inDefiningFile ? { inDefiningFile: true as const } : {}),
          });
          continue;
        }

        // Cross-file misplaced fallback: method exists in the cluster
        // file we identified above.
        if (actualMethods) {
          const verdict = misplacedClusterVerdict(
            tsCandidates,
            actualMethods,
            misplacedActualFile!,
            tsBodylessOwnersByFileName,
            tsBodiedOwnersByFileName,
          );
          if (verdict.kind === "declaration-only") {
            declOnly = true;
            declOnlyTsName = verdict.tsName;
          }
          const misplacedMatch = verdict.kind === "match" ? verdict.tsName : undefined;
          if (misplacedMatch) {
            fileMatched++;
            const tsFile = misplacedActualFile!;
            const sharesBody = rubyNamesByMirrorTs.get(tsFile)?.has(rubyName) === true;
            const claimedBy = sharesBody ? () => undefined : claimTsMember(tsFile, misplacedMatch);
            scoring.push(() => {
              const claimant = claimedBy();
              checkArity(
                rubyName,
                misplacedMatch,
                tsFile,
                rubyModule,
                sharesBody || claimant !== undefined,
                true,
                level,
                false,
                claimant ?? tsFile,
              );
            });
            moves.push({
              tsName: misplacedMatch,
              rubyName,
              rubyModule,
              expectedFile: expectedTs,
              actualFile: misplacedActualFile!,
            });
            continue;
          }
        }

        // An `mattr_accessor`/`class_attribute` reader on a MODULE has no
        // settable ESM counterpart — a module export is not assignable from
        // outside — so trails renders the pair as an exported binding plus a
        // `setX()` writer (`ActiveSupport.parse_json_times` →
        // `parseJsonTimes` / `setParseJsonTimes`, json.ts:20-23), the same
        // settled shape RFC 0068 gives a blocking Ruby `x=`. The extractor
        // records an exported `let` as a value, not a method, so only the
        // writer half is in `tsFilesByMethod`; crediting the reader through it
        // measures the accessor as the one ported pair it is.
        if (notes === "class_attribute") {
          const setter = tsCandidates.map((c) => `set${c.charAt(0).toUpperCase()}${c.slice(1)}`);
          const port = setter.find((c) => tsFilesByMethod.has(c));
          if (port) {
            const actualFile = [...(tsFilesByMethod.get(port) as Set<string>)].sort()[0];
            fileMatched++;
            moves.push({
              tsName: port,
              rubyName,
              rubyModule,
              expectedFile: expectedTs,
              actualFile,
            });
            continue;
          }
        }

        fileMissing++;
        const missed = {
          level,
          rubyName,
          tsName: declOnlyTsName ?? directMatch ?? tsCandidates[0],
          rubyModule,
        };
        missingMethods.push(missed);
        if (declOnly) declarationOnly.push(missed);
      }

      scoring.push(() => {
        for (const { fqn } of items) {
          if (
            !isInitializeLessTaggedClass(
              fqn,
              rubyPkg.classes,
              rubyFqnsDefiningInitialize,
              tsInlinedFromByFileOwner.get(expectedTs),
              inlinedTagsCompared,
              expectedTs,
              (rubyModule) => taggedOwnerOf(rubyModule, expectedTs),
            )
          ) {
            continue;
          }
          checkCalls("initialize", "constructor", expectedTs, fqn, "instance");
          checkCallArgs("initialize", "constructor", expectedTs, fqn, "instance");
        }
        for (const [owner, tags] of tsInlinedFromByFileOwner.get(expectedTs) ?? []) {
          if (inlinedTagsCompared.has(`${expectedTs} ${owner}`)) continue;
          if (!tags.every((tag) => tag.guarded === true)) continue;
          const fqn = items.find(
            (item) =>
              resolveOwner("initialize", "constructor", expectedTs, item.fqn, "instance")
                .tsClass === owner,
          )?.fqn;
          if (fqn === undefined) continue;
          guardedOnly.set(`${expectedTs} ${fqn}`, { owner, tags });
          checkCalls("initialize", "constructor", expectedTs, fqn, "instance");
          checkCallArgs("initialize", "constructor", expectedTs, fqn, "instance");
        }
        for (const [fqn, owner] of includerConstructors) {
          if (inlinedTagsCompared.has(`${expectedTs} ${owner}`)) continue;
          checkCalls("initialize", "constructor", expectedTs, fqn, "instance");
          checkCallArgs("initialize", "constructor", expectedTs, fqn, "instance");
        }
        for (const [key, tags] of tsInlinedMethodTagsByFile.get(expectedTs) ?? []) {
          if (inlinedTagsCompared.has(`${expectedTs} ${key}`)) continue;
          const [owner, tsName] = key.split("#");
          const rubyName = tags[0].hook;
          const fqn = items.find(
            (item) =>
              resolveOwner(rubyName, tsName, expectedTs, item.fqn, "instance").tsClass === owner,
          )?.fqn;
          if (fqn === undefined) continue;
          checkCalls(rubyName, tsName, expectedTs, fqn, "instance");
          checkCallArgs(rubyName, tsName, expectedTs, fqn, "instance");
        }
      });

      const total = fileMatched + fileMissing;
      if (total === 0) continue;

      const unportedOwners: FileResult["unportedOwners"] = [];
      const entities = tsEntities.filter((e) => e.file === expectedTs);
      const missed = new Set(missingMethods.map((m) => rubyLevelKey(m.level!, m.rubyName)));
      for (const [key, { level = "instance", rubyName, tsMirrorNames }] of seen) {
        const owners = [...(rubyOwnersByName.get(rubyName) ?? [])].filter(
          (o) => rubyOwnerSeat(o, rubyKlassOwnerNames.has(ownerKey(o, rubyName))) === level,
        );
        if (owners.length < 2 || missed.has(key)) continue;
        for (const rubyModule of owners) {
          const own = rubyMethodToTsForFqn(rubyModule, rubyName, undefined, pkg, conventions);
          const names = tsMirrorNames ?? own ?? [];
          const functions = tsPkg?.fileFunctions?.[expectedTs];
          if (
            names.length > 0 &&
            ownerLacksPort(rubyModule, level, names, entities, functions, declarationsOf)
          ) {
            unportedOwners.push({ level, rubyName, rubyModule });
          }
        }
      }

      fileResults.push({
        rubyFile,
        expectedTsFile: expectedTs,
        tsFileExists,
        misplacedAt: misplacedActualFile ?? undefined,
        matched: fileMatched,
        missing: fileMissing,
        total,
        missingMethods,
        declarationOnly,
        unportedOwners,
        moves,
      });

      totalMatched += fileMatched;
      totalMissing += fileMissing;
      totalFiles++;
      if (tsFileExists) filesExist++;
      else if (misplacedActualFile) {
        totalMisplaced++;
        filesExist++;
      }
    }

    for (const score of scoring) score();

    // Diff each Ruby file's literal constants against same-named TS constants.
    for (const [rubyFile, rubyConsts] of Object.entries(rubyPkg.fileConstants ?? {})) {
      if (isSourceUnported(rubyFile, pkg)) continue;
      const expectedTs = rubyFileToTs(rubyFile, pkg, true, conventions);
      const tsConsts = tsPkg?.fileConstants?.[expectedTs];
      if (!tsConsts) continue;
      const tsEntries = Object.entries(tsConsts);
      for (const [rubyName, rubyLit] of Object.entries(rubyConsts)) {
        const tsEntry = tsEntries.find(([tsName]) =>
          constantNameMatches(rubyName, tsName, conventions),
        );
        if (!tsEntry) continue;
        const verdict = compareLiteral(rubyLit, tsEntry[1], false, conventions);
        if (verdict === "skip") {
          literalsSkipped++;
          continue;
        }
        literalsCompared++;
        if (verdict === "mismatch") {
          literalMismatches.push({
            rubyFile,
            tsFile: expectedTs,
            name: rubyName,
            rubyValue: displayLiteral(rubyLit),
            tsValue: displayLiteral(tsEntry[1]),
            kind: "constant",
          });
        }
      }
    }

    const totalMethods = totalMatched + totalMissing;
    const pct = totalMethods > 0 ? Math.round((totalMatched / totalMethods) * 1000) / 10 : 0;

    // ---- Inheritance check ----
    // For each primary Ruby class, locate the matching TS class (same expected
    // file + same short name) and verify Ruby's immediate superclass appears
    // somewhere in TS's ancestor chain. If the TS class is absent entirely,
    // surface that as a mismatch so regressions don't hide.
    const inheritance: InheritanceResult = {
      checked: 0,
      matched: 0,
      mismatches: [],
    };
    if (tsPkg) {
      // Index TS classes by (file, shortName) and by short name for ancestor walks.
      const tsByFileName = new Map<string, ClassInfo>();
      const tsByShort = new Map<string, ClassInfo[]>();
      for (const cls of Object.values(tsPkg.classes)) {
        if (!cls.file) continue;
        tsByFileName.set(`${cls.file}::${cls.name}`, cls);
        const list = tsByShort.get(cls.name) || [];
        list.push(cls);
        tsByShort.set(cls.name, list);
      }

      const resolveAncestor = (name: string, childFile: string, declFile?: string) =>
        resolveEntityByDeclaringFile(tsByShort.get(name) || [], childFile, declFile);

      const ancestorChain = (cls: ClassInfo): string[] => {
        const chain: string[] = [];
        const seen = new Set<string>();
        let cursor: ClassInfo | null = cls;
        while (cursor?.superclass) {
          const name = shortName(cursor.superclass);
          if (!name) break;
          chain.push(name);
          const key = `${cursor.file}::${name}`;
          if (seen.has(key)) break;
          seen.add(key);
          cursor = resolveAncestor(name, cursor.file || "", cursor.superclassFile);
        }
        return chain;
      };

      for (const { fqn, info } of allRuby) {
        if (!info.file || isSourceUnported(info.file, pkg)) continue;
        if (inheritanceClassPerFile.get(info.file) !== fqn) continue;
        // `allRuby` mixes classes and modules; modules don't carry superclass.
        if (!(fqn in rubyPkg.classes)) continue;

        const expectedTs = rubyFileToTs(info.file, pkg, true, conventions);
        const short = shortName(fqn)!;
        const rubySuper = shortName(info.superclass);

        const tsCls = resolveTsClassForRuby(short, expectedTs, tsByFileName, conventions);
        inheritance.checked++;

        if (!tsCls) {
          // If the method-comparison already flags the TS file as missing,
          // don't double-count a ts-class-missing — the file-level signal
          // covers it. Only surface when the file exists but this class is
          // absent (a genuine inheritance blind spot).
          const pkgSrcDir = srcDirOf(pkg);
          const fileExists = fs.existsSync(path.join(pkgSrcDir, expectedTs));
          if (!fileExists) {
            inheritance.checked--; // don't score; file-missing is tracked elsewhere
            continue;
          }
          const tsSource = fs.readFileSync(path.join(pkgSrcDir, expectedTs), "utf8");
          if (
            rubySuper === null &&
            (augmentsForeignClass(tsSource, short) || importsForeignClass(tsSource, short, info))
          ) {
            inheritance.checked--;
            continue;
          }
          inheritance.mismatches.push({
            rubyFqn: fqn,
            rubyFile: info.file,
            tsFile: expectedTs,
            tsName: short,
            rubySuper,
            tsSuper: null,
            tsChain: [],
            reason: "ts-class-missing",
          });
          continue;
        }

        const chain = ancestorChain(tsCls);
        // Pass the resolved TS class name (not the Ruby short name) so
        // the `TS_ROOT_INTERMEDIATE` whitelist keys on what the TS file
        // actually declares (e.g. "ValueType", not Ruby's "Value").
        if (
          superclassesMatch(rubySuper, chain, tsCls.name, conventions, info.constantizedSuperclass)
        ) {
          inheritance.matched++;
        } else {
          inheritance.mismatches.push({
            rubyFqn: fqn,
            rubyFile: info.file,
            tsFile: expectedTs,
            tsName: short,
            rubySuper,
            tsSuper: chain[0] ?? null,
            tsChain: chain,
            reason: "super-mismatch",
          });
        }
      }
    }

    const uncomparedInlined = uncomparedInlinedTags(
      tsInlinedFromByFileOwner,
      inlinedTagsCompared,
    ).filter((key) => {
      const [file, owner] = key.split(" ");
      return (tsInlinedFromByFileOwner.get(file)?.get(owner) ?? []).some(
        (tag) => inlinedHookBody(ruby, tag, `${pkg}/${key}#constructor`) !== undefined,
      );
    });
    const uncomparedMethods = uncomparedInlinedTags(
      tsInlinedMethodTagsByFile,
      inlinedTagsCompared,
    ).filter((key) => {
      const [file, method] = key.split(" ");
      return (tsInlinedMethodTagsByFile.get(file)?.get(method) ?? []).some(
        (tag) => inlinedHookBody(ruby, tag, `${pkg}/${key}`) !== undefined,
      );
    });
    if (callsGate && uncomparedMethods.length > 0) {
      const where = uncomparedMethods.map((key) => `${pkg}/${key}`).join(", ");
      uncomparedInlinedFinding(
        `@inlinedFrom was never compared, no Rails method paired: ${where}`,
        process.env.API_COMPARE_BUMP_CANDIDATE === "1",
      );
    }
    if (callsGate && uncomparedInlined.length > 0) {
      const where = uncomparedInlined.map((key) => `${pkg}/${key}#constructor`).join(", ");
      uncomparedInlinedFinding(
        `@inlinedFrom was never compared, no Rails \`initialize\` paired: ${where}`,
        process.env.API_COMPARE_BUMP_CANDIDATE === "1",
      );
    }
    results.push({
      package: pkg,
      totalMethods,
      matched: totalMatched,
      missing: totalMissing,
      percent: pct,
      totalFiles,
      filesExist,
      misplacedFiles: totalMisplaced,
      excludedFiles: [...excludedFiles].sort(),
      files: fileResults,
      inheritance,
      ambiguousParents: ambiguousParentCount,
      arity: {
        compared: arityCompared,
        forwardingSkipped: arityForwardingSkipped,
        mismatched: arityMismatches.length,
        mismatches: arityMismatches,
      },
      paramNames: {
        compared: paramNamesCompared,
        mismatchedPairs: new Set(paramNameMismatches.map((m) => `${m.rubyFile} ${m.rubyName}`))
          .size,
        mismatches: paramNameMismatches,
      },
      blockParams: { compared: blockParamsCompared, mismatches: blockParamMismatches },
      predicateKindMismatches,
      predicatesCompared,
      denominator,
      optionKeys: {
        compared: optionKeysCompared,
        mismatched: optionKeyMismatches.length,
        mismatches: optionKeyMismatches,
      },
      literals: {
        compared: literalsCompared,
        skipped: literalsSkipped,
        mismatched: literalMismatches.length,
        mismatches: literalMismatches,
      },
      calls: {
        compared: callsCompared,
        mismatched: callMismatches.length,
        mismatches: callMismatches,
        staleTags: staleCallTags(
          tsMissingCallTagsByFileName,
          callTagsUsed,
          tsDeclFileByFileNameOwner,
        ),
        uncomparedTags: uncomparedCallTags(
          tsMissingCallTagsByFileName,
          callTagsUsed,
          tsDeclFileByFileNameOwner,
          tsDeclSiteByTagKey,
        ),
        suppressed: suppressedCalls,
        skeletons: callSkeletons,
        unpairedWriters: unpairedWriters(refusedWriters, callSkeletons),
        uncomparedArmTags: uncomparedCallTags(
          tsInventedArmTagsByFileName,
          armTagsUsed,
          tsDeclFileByFileNameOwner,
          tsDeclSiteByTagKey,
        ),
        uncomparedRaiseTags: uncomparedCallTags(
          tsMissingRaiseTagsByFileName,
          raiseTagsUsed,
          tsDeclFileByFileNameOwner,
          tsDeclSiteByTagKey,
        ),
      },
      callArgs: {
        compared: callArgsCompared,
        mismatched: callArgMismatches.length,
        skipped: callArgsSkipped,
        mismatches: callArgMismatches,
        optionalCalls,
        staleTags: staleCallTags(
          tsMissingArgTagsByFileName,
          argTagsUsed,
          tsDeclFileByFileNameOwner,
        ),
        uncomparedTags: uncomparedCallTags(
          tsMissingArgTagsByFileName,
          argTagsUsed,
          tsDeclFileByFileNameOwner,
          tsDeclSiteByTagKey,
        ),
        suppressed: suppressedArgCalls,
        staleNameTags: staleCallTags(
          tsMissingNameTagsByFileName,
          nameTagsUsed,
          tsDeclFileByFileNameOwner,
        ),
      },
      bodyHashes: bodyHashRecords,
    });
  }

  // Write JSON. Separate file per mode so artifacts don't clobber each
  // other when multiple runs land back-to-back in CI.
  const modeSuffix =
    mode === "private" ? "-privates-only" : mode === "public" ? "-public-only" : "";
  const jsonPath = path.join(outputDir, `api-comparison${modeSuffix}.json`);
  fs.writeFileSync(
    jsonPath,
    // Strip bodyHashes here: it's a large per-pair list that lives in its own
    // artifact (body-hashes.json below); embedding it in the coverage report
    // too would duplicate ~9k records for no consumer.
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        scopedTo: filterPkg ?? null,
        results: results.map(({ bodyHashes: _bodyHashes, ...rest }) => rest),
      },
      null,
      2,
    ),
  );

  // Advisory arity artifact — always written; flat across packages. Per-mode
  // filename so a public/privates run doesn't clobber the full-surface one.
  const arityPath = path.join(outputDir, `arity-mismatches${modeSuffix}.json`);
  const arityFlat = results.flatMap((r) =>
    r.arity.mismatches.map((m) => ({ package: r.package, ...m })),
  );
  fs.writeFileSync(
    arityPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        packages: results.map((r) => r.package).sort(),
        compared: results.reduce((n, r) => n + r.arity.compared, 0),
        forwardingSkipped: results.reduce((n, r) => n + r.arity.forwardingSkipped, 0),
        mismatched: arityFlat.length,
        mismatches: arityFlat,
      },
      null,
      2,
    ),
  );

  fs.writeFileSync(
    path.join(outputDir, `ambiguous-parents${modeSuffix}.json`),
    JSON.stringify(
      Object.fromEntries(
        results
          .filter((r) => r.ambiguousParents > 0)
          .map((r) => [r.package, r.ambiguousParents])
          .sort(([a], [b]) => String(a).localeCompare(String(b))),
      ),
      null,
      2,
    ) + "\n",
  );

  // Advisory parameter-name artifact — always written; flat across packages;
  // same header shape as arity-mismatches.json. This is what the RFC 0126 mark
  // gate (lint-param-names.ts) measures.
  const paramNamesPath = path.join(outputDir, `param-name-mismatches${modeSuffix}.json`);
  const paramNamesFlat = results.flatMap((r) =>
    r.paramNames.mismatches.map((m) => ({ package: r.package, ...m })),
  );
  fs.writeFileSync(
    paramNamesPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        packages: results.map((r) => r.package).sort(),
        compared: results.reduce((n, r) => n + r.paramNames.compared, 0),
        mismatched: paramNamesFlat.length,
        mismatches: paramNamesFlat,
      },
      null,
      2,
    ),
  );

  const blockParamsFlat = results.flatMap((r) =>
    r.blockParams.mismatches.map((m) => ({ package: r.package, ...m })),
  );
  fs.writeFileSync(
    path.join(outputDir, `block-param-mismatches${modeSuffix}.json`),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        packages: results.map((r) => r.package).sort(),
        compared: results.reduce((n, r) => n + r.blockParams.compared, 0),
        mismatched: blockParamsFlat.length,
        mismatches: blockParamsFlat,
      },
      null,
      2,
    ),
  );

  // Advisory option-key artifact — always written; flat across packages; same
  // header shape as arity-mismatches.json plus a `note` on the heuristic.
  const optionKeysPath = path.join(outputDir, `options-key-mismatches${modeSuffix}.json`);
  const optionKeysFlat = results.flatMap((r) =>
    r.optionKeys.mismatches.map((m) => ({ package: r.package, ...m })),
  );
  fs.writeFileSync(
    optionKeysPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        note:
          "Advisory. Ruby keys are an UNDER-approximation (only keys read directly " +
          "in the body are detected), so `missingInTs` is the likely-real finding " +
          "and `extraInTs` is informational.",
        compared: results.reduce((n, r) => n + r.optionKeys.compared, 0),
        mismatched: optionKeysFlat.length,
        // The likely-real subset: pairs where Ruby honours a key TS omits.
        withMissingInTs: optionKeysFlat.filter((m) => m.missingInTs.length > 0).length,
        mismatches: optionKeysFlat,
      },
      null,
      2,
    ),
  );

  // Advisory literal artifact — always written, flat across packages.
  const literalsPath = path.join(outputDir, `literal-mismatches${modeSuffix}.json`);
  const literalsFlat = results.flatMap((r) =>
    r.literals.mismatches.map((m) => ({ package: r.package, ...m })),
  );
  fs.writeFileSync(
    literalsPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        note: "Advisory. Literal defaults + constants, normalized; non-literal/nil-sentinel skipped.",
        compared: results.reduce((n, r) => n + r.literals.compared, 0),
        skipped: results.reduce((n, r) => n + r.literals.skipped, 0),
        mismatched: literalsFlat.length,
        mismatches: literalsFlat,
      },
      null,
      2,
    ),
  );

  if (callsGate) {
    fs.writeFileSync(
      path.join(outputDir, INLINED_FROM_PAIRS_FILE),
      JSON.stringify(inlinedFromPairs, null, 2) + "\n",
    );
    // Advisory calls-parity artifact (RFC 0047), flat across packages. Written
    // only under `--calls`, the mode that computes the call sets at all —
    // a plain run would otherwise overwrite it with an empty result.
    const callsPath = path.join(outputDir, `call-mismatches${modeSuffix}.json`);
    const callsFlat = results.flatMap((r) =>
      r.calls.mismatches.map((m) => ({ package: r.package, ...m })),
    );
    const staleTagsFlat = results.flatMap((r) =>
      r.calls.staleTags.map((t) => ({ package: r.package, ...t })),
    );
    const suppressedFlat = results.flatMap((r) =>
      r.calls.suppressed.map((c) => ({ package: r.package, ...c })),
    );
    fs.writeFileSync(
      callsPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          note: "Advisory. Ruby body calls (to other ported methods) absent from the matched TS body's call-set. Coarse body-fidelity signal; legitimate restructuring shows up here.",
          // The set of packages this run actually compared (sorted). The
          // ratchet (lint-call-mismatches.ts) reads it to reject a
          // partial-scope artifact — fewer packages than CI, e.g. a `--package`-filtered run or an
          // unfetched vendor source — before it can reseed or gate. See that
          // script's header for the full determinism story.
          packages: [...new Set(results.map((r) => r.package))].sort(),
          compared: results.reduce((n, r) => n + r.calls.compared, 0),
          mismatched: callsFlat.length,
          mismatches: callsFlat,
          staleTags: staleTagsFlat,
          uncomparedTags: results.flatMap((r) =>
            r.calls.uncomparedTags.map((t) => ({ package: r.package, ...t })),
          ),
          suppressed: suppressedFlat,
        },
        null,
        2,
      ),
    );

    // Advisory call-argument artifact (RFC 0095), flat across packages, in the
    // shape of call-mismatches.json above — including the `packages` field its
    // own ratchet will read to reject a partial-scope artifact. Written under
    // `--calls` for the same reason: a plain run computes no call arguments and
    // would overwrite this with an empty result.
    const callArgsPath = path.join(outputDir, `call-arg-mismatches${modeSuffix}.json`);
    const callArgsFlat = results.flatMap((r) =>
      r.callArgs.mismatches.map((m) => ({ package: r.package, ...m })),
    );
    const staleArgTagsFlat = results.flatMap((r) =>
      r.callArgs.staleTags.map((t) => ({ package: r.package, ...t })),
    );
    const suppressedArgsFlat = results.flatMap((r) =>
      r.callArgs.suppressed.map((c) => ({ package: r.package, ...c })),
    );
    const staleNameTagsFlat = results.flatMap((r) =>
      r.callArgs.staleNameTags.map((t) => ({ package: r.package, ...t })),
    );
    fs.writeFileSync(
      callArgsPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          note: "Arguments a matched TS call site passes vs the Ruby one, normalized (identifiers camelized, literals through literals.ts). `shape` = count/order/value/kwarg-key difference, gated by lint-call-args.ts; `naming` = a ref: identifier spelled differently, gated in NAMING_ENROLLED_PACKAGES (RFC 0153).",
          packages: [...new Set(results.map((r) => r.package))].sort(),
          compared: results.reduce((n, r) => n + r.callArgs.compared, 0),
          mismatched: callArgsFlat.length,
          skipped: Object.fromEntries(
            CALL_ARG_SKIP_REASONS.map((reason) => [
              reason,
              results.reduce((n, r) => n + r.callArgs.skipped[reason], 0),
            ]),
          ),
          mismatches: callArgsFlat,
          optionalCalls: results.flatMap((r) =>
            r.callArgs.optionalCalls.map((c) => ({ package: r.package, ...c })),
          ),
          staleTags: staleArgTagsFlat,
          uncomparedTags: results.flatMap((r) =>
            r.callArgs.uncomparedTags.map((t) => ({ package: r.package, ...t })),
          ),
          suppressed: suppressedArgsFlat,
          staleNameTags: staleNameTagsFlat,
        },
        null,
        2,
      ),
    );

    const skeletonsPath = path.join(outputDir, `call-skeletons${modeSuffix}.json`);
    const skeletonsFlat = results.flatMap((r) =>
      r.calls.skeletons.map((s) => ({ package: r.package, ...s })),
    );
    fs.writeFileSync(
      skeletonsPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          note: "Advisory, ungated. Ordered control + call skeleton per name-matched pair, both sides uncollapsed: if/loop/try/rescue/throw, new:Ctor, ref:<name>, in source order with duplicates. Ruby block iteration folds onto loop. rubyHelpers/tsHelpers carry the same-file skeletons the report splices at each reach.",
          packages: [...new Set(results.map((r) => r.package))].sort(),
          skeletons: skeletonsFlat,
          uncomparedArmTags: results.flatMap((r) =>
            r.calls.uncomparedArmTags.map((t) => ({ package: r.package, ...t })),
          ),
          uncomparedRaiseTags: results.flatMap((r) =>
            r.calls.uncomparedRaiseTags.map((t) => ({ package: r.package, ...t })),
          ),
          unpairedWriters: results.flatMap((r) =>
            r.calls.unpairedWriters.map((w) => ({ package: r.package, ...w })),
          ),
        },
        null,
        2,
      ),
    );

    const setterDispatch = skeletonsFlat.filter(isSetterDispatchPortedAsDirectWrite);
    fs.writeFileSync(
      path.join(outputDir, `setter-dispatch${modeSuffix}.json`),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          note: "Advisory, ungated (RFC 0156). Pairs whose Ruby body dispatches to a dynamically named setter (send/public_send/__send__ with a first argument ending in `=`) where the TS body assigns no computed member but calls writeAttribute/_writeAttribute.",
          rows: setterDispatch.map(({ package: pkg, rubyFile, rubyName, tsFile, tsName }) => ({
            package: pkg,
            rubyFile,
            rubyName,
            tsFile,
            tsName,
          })),
        },
        null,
        2,
      ),
    );
    console.log(`Setter dispatch ported as a direct attribute write: ${setterDispatch.length}`);
  }

  if (mode !== "private") {
    const stdlibMixins = stdlibMixinRows(ruby, ts, filterPkg);
    const gaps = stdlibMixins.filter(isStdlibMixinGap);
    fs.writeFileSync(
      path.join(outputDir, "stdlib-mixin-surface.json"),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          note: "Advisory, ungated (RFC 0156). One row per Ruby class including Enumerable (defining each) or Comparable (defining <=>): whether its TS class answers the contract ([Symbol.iterator] / compareTo) and whether it mixes the ruby-compat module in. `gaps` are the rows that do not mix it in.",
          rows: stdlibMixins,
          gaps,
        },
        null,
        2,
      ),
    );
    console.log(
      `Stdlib mixin surface (Enumerable/Comparable) not mixed in: ${gaps.length} of ${stdlibMixins.length}`,
    );
  }

  // Source-hash pinning artifact (RFC 0025) — the current normalized Ruby body
  // digest for every name-matched pair, flat across packages. lint-body-pins.ts
  // diffs the committed pins (packages/<pkg>/parity/body-pins.json) against this to report drift and
  // stale pins. Always written; not emitted for the privates-only variant
  // (private-method bodies carry no public-contract obligation, matching the
  // call-set gate). Parity % is unchanged.
  if (mode !== "private") {
    const bodyHashesPath = path.join(outputDir, "body-hashes.json");
    const bodyHashesFlat = results.flatMap((r) =>
      r.bodyHashes.map((b) => ({ package: r.package, ...b })),
    );
    fs.writeFileSync(
      bodyHashesPath,
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          note: "Source-hash pinning (RFC 0025). Normalized Ruby body digest per name-matched pair. lint-body-pins.ts diffs packages/<pkg>/parity/body-pins.json against this to detect upstream Rails body drift.",
          packages: [...new Set(results.map((r) => r.package))].sort(),
          hashes: bodyHashesFlat,
        },
        null,
        2,
      ),
    );
  }

  printReport(
    results,
    showMissing,
    showFiles,
    filterPkg,
    showIncomplete,
    showInheritance,
    showArity,
    showParams,
    mode,
    showClosureOnly,
  );
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

// Read the committed body-pin manifest (RFC 0025) and return the set of pinned
// (package, rubyFile, rubyName) keys. Missing/malformed manifest → empty set
// (pinning is opt-in; a run without a manifest simply reports every pair as
// unpinned). Sync fs matches this script's existing IO style.
function loadPinnedKeys(): Set<string> {
  try {
    return new Set(loadManifestSync().map((p) => `${p.package} ${p.rubyFile} ${p.rubyName}`));
  } catch {
    return new Set();
  }
}

function printReport(
  results: PackageResult[],
  showMissing: boolean,
  showFiles: boolean,
  filterPkg: string | null,
  showIncomplete = false,
  showInheritance = false,
  showArity = false,
  showParams = false,
  mode: CompareMode = "public",
  showClosureOnly = false,
) {
  const DATA_LAYER = new Set(DATA_LAYER_PACKAGES);
  const closureFileSet = showClosureOnly ? writeArClosure().files : null;
  if (mode === "private") {
    console.log(
      `\n  (comparing internal/private API surface — ` +
        `Ruby private/protected, TS private/protected, TS #-prefixed fields)`,
    );
  } else if (mode === "all") {
    console.log(`\n  (comparing full API surface — public + private/protected combined)`);
  }
  let grandTotal = 0;
  let grandMatched = 0;
  let grandFiles = 0;
  let grandFilesExist = 0;
  let grandInhChecked = 0;
  let grandInhMatched = 0;
  let grandArityCompared = 0;
  let grandArityMismatched = 0;
  let grandOptKeysCompared = 0;
  let grandOptKeysMismatched = 0;
  let grandOptKeysMissing = 0;
  let grandLiteralsCompared = 0;
  let grandLiteralsMismatched = 0;
  let grandCallsCompared = 0;
  let grandCallsMismatched = 0;
  let grandCallArgsCompared = 0;
  let grandCallArgsMismatched = 0;
  let grandParamNamesCompared = 0;
  let grandParamNamesMismatched = 0;

  // Source-hash pinning (RFC 0025): the set of pinned (package, rubyFile,
  // rubyName) keys, read from the committed manifest so the summary can report
  // pinned/unpinned counts per package. Advisory — parity % is unchanged.
  const pinnedKeys = loadPinnedKeys();

  for (const pkg of results) {
    grandTotal += pkg.totalMethods;
    grandMatched += pkg.matched;
    grandFiles += pkg.totalFiles;
    grandFilesExist += pkg.filesExist;
    grandInhChecked += pkg.inheritance.checked;
    grandInhMatched += pkg.inheritance.matched;
    grandArityCompared += pkg.arity.compared;
    grandArityMismatched += pkg.arity.mismatched;
    grandOptKeysCompared += pkg.optionKeys.compared;
    grandOptKeysMismatched += pkg.optionKeys.mismatched;
    grandOptKeysMissing += pkg.optionKeys.mismatches.filter((m) => m.missingInTs.length > 0).length;
    grandLiteralsCompared += pkg.literals.compared;
    grandLiteralsMismatched += pkg.literals.mismatched;
    grandCallsCompared += pkg.calls.compared;
    grandCallsMismatched += pkg.calls.mismatched;
    grandCallArgsCompared += pkg.callArgs.compared;
    grandCallArgsMismatched += pkg.callArgs.mismatched;
    grandParamNamesCompared += pkg.paramNames.compared;
    grandParamNamesMismatched += pkg.paramNames.mismatchedPairs;

    console.log(`\n${"=".repeat(100)}`);
    const excludedNote =
      pkg.excludedFiles.length > 0 ? "  (some intentionally excluded, see unported-files/)" : "";
    const inh = pkg.inheritance;
    const inhPct = inh.checked > 0 ? Math.round((inh.matched / inh.checked) * 1000) / 10 : 0;
    const inhNote =
      inh.checked > 0 ? `  |  inheritance: ${inh.matched}/${inh.checked} (${inhPct}%)` : "";
    const misplacedNote = pkg.misplacedFiles > 0 ? `  |  ${pkg.misplacedFiles} misplaced` : "";
    const ar = pkg.arity;
    const arOk = ar.compared - ar.mismatched;
    const arPct = ar.compared > 0 ? Math.round((arOk / ar.compared) * 1000) / 10 : 0;
    const arityNote = ar.compared > 0 ? `  |  arity: ${arOk}/${ar.compared} (${arPct}%)` : "";
    const pn = pkg.paramNames;
    const pnOk = pn.compared - pn.mismatchedPairs;
    const pnPct = pn.compared > 0 ? Math.round((pnOk / pn.compared) * 1000) / 10 : 0;
    const paramsNote = pn.compared > 0 ? `  |  params: ${pnOk}/${pn.compared} (${pnPct}%)` : "";
    const bodyTotal = pkg.bodyHashes.length;
    const bodyPinned = pkg.bodyHashes.filter((b) =>
      pinnedKeys.has(`${pkg.package} ${b.rubyFile} ${b.rubyName}`),
    ).length;
    const pinsNote =
      bodyTotal > 0
        ? `  |  pins: ${bodyPinned}/${bodyTotal} (${bodyTotal - bodyPinned} unpinned)`
        : "";
    console.log(
      `  ${pkg.package}  —  ${pkg.matched}/${pkg.totalMethods} methods (${pkg.percent}%)  |  files: ${pkg.filesExist}/${pkg.totalFiles}${misplacedNote}${inhNote}${arityNote}${paramsNote}${pinsNote}${excludedNote}`,
    );
    const d = pkg.denominator;
    const ownPct = d.definitions > 0 ? Math.round((d.ownRow / d.definitions) * 1000) / 10 : 0;
    console.log(
      `  Ruby defs: ${d.definitions}  —  own row ${d.ownRow} (${ownPct}%)  |  excluded file ${d.excludedFile}  |  rowless file ${d.rowlessFile}  |  global skip ${d.globalSkip}  |  scoped skip ${d.scopedSkip}  |  operator ${d.operator}  |  same-name collapse ${d.sameNameCollapse}  |  predicate kind mismatches ${pkg.predicateKindMismatches.length}`,
    );
    console.log(`${"=".repeat(100)}`);

    if (showMissing && pkg.predicateKindMismatches.length > 0) {
      console.log(`\n  Predicate kind mismatches (advisory — still counted as matched):`);
      for (const m of pkg.predicateKindMismatches) {
        console.log(`    ${m.rubyFile}  ${m.rubyModule}#${m.rubyName}  →  ${m.tsFile}:${m.tsName}`);
      }
    }

    if (showArity && ar.mismatches.length > 0) {
      console.log(`\n  Arity mismatches (advisory — does not affect parity):`);
      for (const m of ar.mismatches) {
        console.log(`    ${m.tsFile}:${m.tsName}  ruby${m.rubySig}  ts${m.tsSig}`);
      }
    }

    if (showParams && pn.mismatches.length > 0) {
      console.log(`\n  Parameter-name mismatches (advisory — does not affect parity):`);
      for (const m of pn.mismatches) {
        console.log(
          `    ${m.tsFile}:${m.tsName}  @${m.position}  ruby \`${m.rubyParam}\`  ts \`${m.tsParam}\``,
        );
      }
    }

    if (showInheritance && inh.mismatches.length > 0) {
      console.log(`\n  Inheritance mismatches:`);
      for (const m of inh.mismatches) {
        if (m.reason === "ts-class-missing") {
          const rs = m.rubySuper ?? "(none)";
          console.log(`    ${m.tsFile}:${m.tsName}  ruby<${rs}>  ts<class missing>`);
          continue;
        }
        const rs = m.rubySuper ?? "(none)";
        const tsDesc = m.tsChain.length > 0 ? m.tsChain.join(" → ") : "(none)";
        console.log(`    ${m.tsFile}:${m.tsName}  ruby<${rs}>  ts<${tsDesc}>`);
      }
    }

    // Per-file table (only for detail packages or when filtered)
    const detailFiles = closureFileSet
      ? filterFilesToClosure(pkg.files, closureFileSet[pkg.package], DATA_LAYER.has(pkg.package))
      : pkg.files;

    if (DETAIL_PACKAGES.has(pkg.package) || filterPkg || showFiles) {
      console.log(
        `\n  ${"Ruby file".padEnd(55)} ${"Expected TS file".padEnd(40)} ${"Match".padStart(6)} ${"Miss".padStart(6)} ${"DeclOnly".padStart(9)} ${"Tot".padStart(6)}  %`,
      );
      console.log(
        `  ${"-".repeat(55)} ${"-".repeat(40)} ${"-".repeat(6)} ${"-".repeat(6)} ${"-".repeat(9)} ${"-".repeat(6)} ${"-".repeat(4)}`,
      );

      for (const f of detailFiles) {
        const pct = f.total > 0 ? Math.round((f.matched / f.total) * 100) : 0;
        const fullyMatched = f.total > 0 && f.matched === f.total;
        // A misplaced file is "incomplete" even at 100% match \u2014 the
        // file still needs to move to its conventional path.
        if (showIncomplete && fullyMatched && !f.misplacedAt) continue;
        const marker = f.misplacedAt
          ? ` \u21a6 ${f.misplacedAt}`
          : !f.tsFileExists
            ? " \u2717"
            : fullyMatched
              ? " \u2713"
              : "";
        console.log(
          `  ${f.rubyFile.padEnd(55)} ${f.expectedTsFile.padEnd(40)} ${String(f.matched).padStart(6)} ${String(f.missing).padStart(6)} ${String(f.declarationOnly.length).padStart(9)} ${String(f.total).padStart(6)} ${String(pct).padStart(3)}%${marker}`,
        );

        if (showMissing) {
          const declOnly = new Set(f.declarationOnly.map((m) => m.rubyName));
          for (const m of f.missingMethods) {
            const why = declOnly.has(m.rubyName) ? "  [declaration-only]" : "";
            console.log(`      - ${m.rubyName} → ${m.tsName}${why}`);
          }
        }
      }

      if (closureFileSet) {
        const total = detailFiles.reduce((n, f) => n + f.total, 0);
        const matched = detailFiles.reduce((n, f) => n + f.matched, 0);
        const pct = total > 0 ? Math.round((matched / total) * 1000) / 10 : 0;
        console.log(
          `\n  in AR closure: ${matched}/${total} methods (${pct}%)  |  files: ${detailFiles.length}`,
        );
      }
    }
  }

  // Data layer summary (arel + activemodel + activerecord)
  let dataTotal = 0;
  let dataMatched = 0;
  let dataFiles = 0;
  let dataFilesExist = 0;
  for (const pkg of results) {
    if (DATA_LAYER.has(pkg.package)) {
      dataTotal += pkg.totalMethods;
      dataMatched += pkg.matched;
      dataFiles += pkg.totalFiles;
      dataFilesExist += pkg.filesExist;
    }
  }

  // AR closure summary: the data layer plus only the support-gem files that
  // ActiveRecord/ActiveModel actually require (RFC 0092). The file set is
  // regenerated from vendor/rails on every run, so a moved `require` moves the
  // scope without a code change here.
  const closure = writeArClosure();
  let closureTotal = dataTotal;
  let closureMatched = dataMatched;
  let closureFiles = dataFiles;
  let closureFilesExist = dataFilesExist;
  for (const pkg of results) {
    const inScope = closure.files[pkg.package];
    if (!inScope || DATA_LAYER.has(pkg.package)) continue;
    const inScopeSet = new Set(inScope);
    for (const f of pkg.files) {
      if (!inScopeSet.has(f.rubyFile)) continue;
      closureTotal += f.total;
      closureMatched += f.matched;
      closureFiles += 1;
      if (f.tsFileExists) closureFilesExist += 1;
    }
  }

  const grandPct = grandTotal > 0 ? Math.round((grandMatched / grandTotal) * 1000) / 10 : 0;
  const dataPct = dataTotal > 0 ? Math.round((dataMatched / dataTotal) * 1000) / 10 : 0;
  const closurePct = closureTotal > 0 ? Math.round((closureMatched / closureTotal) * 1000) / 10 : 0;
  console.log(`\n${"=".repeat(100)}`);
  if (dataTotal > 0 && dataTotal !== grandTotal) {
    console.log(
      `  Data layer: ${dataMatched}/${dataTotal} methods (${dataPct}%)  |  files: ${dataFilesExist}/${dataFiles}`,
    );
  }
  if (closureTotal > dataTotal) {
    console.log(
      `  AR closure: ${closureMatched}/${closureTotal} methods (${closurePct}%)  |  files: ${closureFilesExist}/${closureFiles}`,
    );
  }
  const inhPct =
    grandInhChecked > 0 ? Math.round((grandInhMatched / grandInhChecked) * 1000) / 10 : 0;
  const inhSummary =
    grandInhChecked > 0
      ? `  |  inheritance: ${grandInhMatched}/${grandInhChecked} (${inhPct}%)`
      : "";
  const grandArOk = grandArityCompared - grandArityMismatched;
  const arPct =
    grandArityCompared > 0 ? Math.round((grandArOk / grandArityCompared) * 1000) / 10 : 0;
  const aritySummary =
    grandArityCompared > 0 ? `  |  arity: ${grandArOk}/${grandArityCompared} (${arPct}%)` : "";
  console.log(
    `  Overall: ${grandMatched}/${grandTotal} methods (${grandPct}%)  |  files: ${grandFilesExist}/${grandFiles}${inhSummary}${aritySummary}`,
  );
  if (grandParamNamesCompared > 0) {
    const pnOk = grandParamNamesCompared - grandParamNamesMismatched;
    const pnPct = Math.round((pnOk / grandParamNamesCompared) * 1000) / 10;
    console.log(
      `  Parameter names (advisory): ${pnOk}/${grandParamNamesCompared} pairs (${pnPct}%) spell ` +
        `Rails' identifiers${showParams ? "" : " — rerun with --params for the breakdown, or see output/param-name-mismatches.json"}`,
    );
  }
  if (grandArityMismatched > 0 && !showArity) {
    console.log(
      `  (${grandArityMismatched} arity mismatches — rerun with --arity for the breakdown, or see output/arity-mismatches.json)`,
    );
  }
  if (grandOptKeysCompared > 0) {
    console.log(
      `  Option keys (advisory): ${grandOptKeysCompared} pairs compared, ` +
        `${grandOptKeysMissing} with keys missing in TS (likely-real), ` +
        `${grandOptKeysMismatched} differ total — see output/options-key-mismatches.json`,
    );
  }
  if (grandLiteralsCompared > 0) {
    console.log(
      `  Literals (advisory): ${grandLiteralsCompared} default/constant values compared, ` +
        `${grandLiteralsMismatched} differ — see output/literal-mismatches.json`,
    );
  }
  if (grandCallsCompared > 0) {
    console.log(
      `  Calls (advisory): ${grandCallsCompared} matched pairs checked, ` +
        `${grandCallsMismatched} omit a ported-method call Rails makes — see output/call-mismatches.json`,
    );
  }
  if (grandCallArgsCompared > 0) {
    console.log(
      `  Call args (advisory): ${grandCallArgsCompared} call sites compared, ` +
        `${grandCallArgsMismatched} pass different arguments — see output/call-arg-mismatches.json`,
    );
  }
  console.log(`${"=".repeat(100)}\n`);
}

// Only run the CLI when invoked as a script. `import`s (e.g. from tests)
// should be able to pull in exported helpers without triggering main().
const invokedAsScript =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === "string" &&
  process.argv[1].endsWith("compare.ts");
if (invokedAsScript) main();
