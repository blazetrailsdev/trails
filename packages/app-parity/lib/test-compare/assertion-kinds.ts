// Normalizes Rails assertion method names and trails (vitest) matcher names to a
// shared set of *canonical kinds* so parity:test can compare not just how MANY
// assertions a matched pair makes (see `assertionCount` in compare.ts) but
// WHAT each one checks. A count match can hide a semantic divergence: Rails
// `assert_equal x, foo` (equality) vs trails `expect(foo).toBeTruthy()`
// (truthiness) both count 1, but assert different things.
//
// The mapping is deliberately partial. Kinds with no cross-side twin normalize
// to `null` and are surfaced as *unmapped* (informational) rather than forced
// into a bucket — see UNMAPPED handling in buildHistogram. This keeps the diff
// honest: an unmapped kind is "we can't compare this", not "these match".

/**
 * Canonical assertion category. A small, closed vocabulary both a Rails
 * `assert_*`/`refute_*` name and a trails matcher (`toEqual`, `toBeNull`, …) can
 * normalize onto. Anything outside this set is treated as unmapped.
 */
export type CanonicalKind =
  | "equal"
  | "notEqual"
  | "nil"
  | "notNil"
  | "truthy"
  | "falsy"
  | "empty"
  | "notEmpty"
  | "includes"
  | "excludes"
  | "match"
  | "noMatch"
  | "raises"
  | "nothingRaised"
  | "same"
  | "notSame"
  | "instanceOf"
  | "notInstanceOf"
  | "kindOf"
  | "notKindOf"
  | "respondTo"
  | "hasKey"
  | "notHasKey"
  | "notRespondTo"
  | "operator"
  | "length"
  | "inDelta"
  | "queriesCount"
  | "noQueries"
  | "queriesMatch"
  | "noQueriesMatch"
  | "response"
  | "redirectedTo"
  | "generates"
  | "recognizes"
  | "routing"
  | "select"
  | "pattern";

// Pairs a canonical kind with its logical negation, used to fold a trails
// `not:` chain (`expect(x).not.toBeNull()`) onto the negated category so it
// lines up with Rails' `assert_not_*`/`refute_*` twin.
const NEGATION: Partial<Record<CanonicalKind, CanonicalKind>> = {
  equal: "notEqual",
  notEqual: "equal",
  nil: "notNil",
  notNil: "nil",
  truthy: "falsy",
  falsy: "truthy",
  empty: "notEmpty",
  notEmpty: "empty",
  includes: "excludes",
  excludes: "includes",
  hasKey: "notHasKey",
  notHasKey: "hasKey",
  match: "noMatch",
  noMatch: "match",
  same: "notSame",
  notSame: "same",
  respondTo: "notRespondTo",
  notRespondTo: "respondTo",
  instanceOf: "notInstanceOf",
  notInstanceOf: "instanceOf",
  kindOf: "notKindOf",
  notKindOf: "kindOf",
  // `expect(() => …).not.toThrow()` is the port of `assert_nothing_raised`,
  // which minitest spells as its own assertion rather than as `refute_raises`.
  raises: "nothingRaised",
  nothingRaised: "raises",
  operator: "falsy",
};

// Rails minitest assertion method name → canonical kind. `refute_*` is minitest's
// negated `assert_*`; the spec forms (`must_*`/`wont_*`) are handled by the
// prefix-stripping fallback in normalizeRailsKind so the map stays small.
const RAILS_MAP: Record<string, CanonicalKind> = {
  assert_equal: "equal",
  assert_not_equal: "notEqual",
  refute_equal: "notEqual",
  assert_nil: "nil",
  assert_not_nil: "notNil",
  refute_nil: "notNil",
  assert: "truthy",
  assert_not: "falsy",
  refute: "falsy",
  assert_empty: "empty",
  assert_not_empty: "notEmpty",
  refute_empty: "notEmpty",
  assert_includes: "includes",
  assert_not_includes: "excludes",
  refute_includes: "excludes",
  assert_match: "match",
  assert_no_match: "noMatch",
  refute_match: "noMatch",
  assert_not_match: "noMatch",
  assert_raises: "raises",
  assert_throws: "raises",
  assert_raise: "raises",
  assert_raise_with_message: "raises",
  assert_nothing_raised: "nothingRaised",
  assert_error: "raises",
  assert_not_error: "nothingRaised",
  assert_include: "includes",
  assert_false: "equal",
  assert_true: "equal",
  refute_raises: "nothingRaised",
  assert_same: "same",
  assert_not_same: "notSame",
  refute_same: "notSame",
  // Minitest defines `assert_predicate obj, meth` as `assert obj.send(meth)`
  // and `refute_predicate` as `refute obj.send(meth)`
  // (minitest/lib/minitest/assertions.rb), so their canonical kinds are the
  // truthiness pair — there is no separate "call this predicate" assertion for
  // a TS port to mirror, and `expect(obj.pred).toBeTruthy()` IS the twin.
  assert_predicate: "truthy",
  assert_not_predicate: "falsy",
  refute_predicate: "falsy",
  assert_path_exists: "truthy",
  refute_path_exists: "falsy",
  assert_instance_of: "instanceOf",
  assert_not_instance_of: "notInstanceOf",
  refute_instance_of: "notInstanceOf",
  assert_kind_of: "kindOf",
  assert_not_kind_of: "notKindOf",
  refute_kind_of: "notKindOf",
  assert_respond_to: "respondTo",
  assert_not_respond_to: "notRespondTo",
  refute_respond_to: "notRespondTo",
  assert_operator: "operator",
  // `refute_operator` is `refute_predicate` without `o2`, else `refute
  // o1.__send__(op, o2)` (minitest/lib/minitest/assertions.rb:740-745), and
  // Rails aliases it `assert_not_operator` (active_support/test_case.rb:324).
  assert_not_operator: "falsy",
  refute_operator: "falsy",
  // `assert_silent` is `assert_output "", ""` (minitest/lib/minitest/assertions.rb:462-466).
  assert_silent: "equal",
  assert_in_delta: "inDelta",
  assert_in_epsilon: "inDelta",
  assert_queries_count: "queriesCount",
  assert_no_queries: "noQueries",
  assert_queries_match: "queriesMatch",
  assert_no_queries_match: "noQueriesMatch",
  // The assertion helpers ActiveRecord::TestCase itself defines. `assert_column`
  // is `assert_includes model.column_names, column_name.to_s`
  // (activerecord/test/cases/test_case.rb:148-151) and `assert_no_column` its
  // `assert_not_includes` twin (test_case.rb:153-156).
  assert_column: "includes",
  assert_no_column: "excludes",
  // AsyncHelper#assert_async_equal (activerecord/test/support/async_helper.rb:5-14)
  // checks the result is a Promise, then asserts its value equals `expected`.
  assert_async_equal: "equal",
  // ActionDispatch::Assertions, which ActionController::TestCase and
  // ActionDispatch::IntegrationTest include. Each checks one thing of its own,
  // so each is its own kind, matched by the trails helper of the same name:
  //   assert_response / assert_redirected_to
  //     (actionpack/lib/action_dispatch/testing/assertions/response.rb:33,60)
  //   assert_recognizes / assert_generates / assert_routing
  //     (actionpack/lib/action_dispatch/testing/assertions/routing.rb:176,216,260)
  assert_response: "response",
  assert_redirected_to: "redirectedTo",
  assert_recognizes: "recognizes",
  assert_generates: "generates",
  assert_routing: "routing",
  // Rails::Dom::Testing::Assertions::SelectorAssertions#assert_select.
  assert_select: "select",
  // Minitest::Assertions#assert_pattern (minitest/assertions.rb:355).
  assert_pattern: "pattern",
  // Deliberately unmapped: the helpers whose check is not one canonical kind —
  // they count or compare calls, blocks and deltas, and their ports reach for
  // vitest spies as often as for the helper — surface as unmapped, never
  // divergent:
  //   assert_called / assert_called_with / assert_not_called /
  //   assert_called_on_instance_of / assert_not_called_on_instance_of
  //     (activesupport/lib/active_support/testing/method_call_assertions.rb:9-60)
  //   assert_difference / assert_no_difference / assert_changes / assert_no_changes
  //     (activesupport/lib/active_support/testing/assertions.rb:105-280)
  //   assert_deprecated / assert_not_deprecated
  //     (activesupport/lib/active_support/testing/deprecation.rb:30-55)
  //   assert_error_reported / assert_no_error_reported
  //     (activesupport/lib/active_support/testing/error_reporter_assertions.rb:62-88)
  // Stream, TestFixtures, ValidationsRepairHelper, AdapterHelper and
  // LoadSchemaHelper (activerecord/test/cases/test_case.rb:23-29) define no
  // assertions.
};

const MSPEC_MAP: Record<string, CanonicalKind> = {
  "should_==": "equal",
  "should_not_==": "notEqual",
  should_be_nil: "nil",
  should_not_be_nil: "notNil",
  should_raise_error: "raises",
  should_not_raise_error: "nothingRaised",
  should_be_an_instance_of: "instanceOf",
  should_be_kind_of: "kindOf",
  should_match_yaml: "equal",
  should_be_true: "equal",
  should_be_false: "equal",
  should_eq: "equal",
};

const RSPEC_MAP: Record<string, CanonicalKind> = {
  expect_to_eq: "equal",
  expect_to_contain_exactly: "equal",
  expect_to_match_array: "equal",
  expect_not_to_eq: "notEqual",
  expect_to_eql: "equal",
  expect_not_to_eql: "notEqual",
  expect_to_be: "equal",
  expect_not_to_be: "notEqual",
  expect_to_equal: "equal",
  expect_to_break_down_to: "equal",
  expect_to_change_from_to: "equal",
  expect_not_to_equal: "notEqual",
  should_equal: "equal",
  should_not_equal: "notEqual",
  should_be_a: "kindOf",
  should_have_attributes: "match",
  should_respond_to: "respondTo",
  should_include: "includes",
  should_be_a_subset_of: "includes",
  should_accept: "equal",
  should_not_accept: "equal",
  expect_to_redirect_to: "redirectedTo",
  expect_to_have_http_status: "equal",
  expect_to_have_sent_email: "equal",
  expect_not_to_have_sent_email: "equal",
  expect_to_be_nil: "nil",
  expect_not_to_be_nil: "notNil",
  expect_to_be_falsey: "falsy",
  expect_to_be_falsy: "falsy",
  expect_not_to_be_falsey: "truthy",
  expect_to_be_truthy: "truthy",
  expect_not_to_be_truthy: "falsy",
  expect_to_be_empty: "empty",
  expect_not_to_be_empty: "notEmpty",
  expect_to_include: "includes",
  expect_to_be_a_subset_of: "includes",
  expect_not_to_include: "excludes",
  expect_to_match: "match",
  expect_not_to_match: "noMatch",
  expect_to_raise_error: "raises",
  expect_to_raise_exception: "raises",
  expect_not_to_raise_error: "nothingRaised",
  expect_not_to_raise_exception: "nothingRaised",
  expect_not_to_parse_as_valid_ruby: "raises",
  "expect_to_be_==": "equal",
  "expect_to_be_>": "operator",
  "expect_to_be_>=": "operator",
  "expect_to_be_<": "operator",
  "expect_to_be_<=": "operator",
  "expect_not_to_be_>": "falsy",
  "expect_not_to_be_>=": "falsy",
  "expect_not_to_be_<": "falsy",
  "expect_not_to_be_<=": "falsy",
  expect_not_to_be_a: "notKindOf",
  expect_not_to_be_an: "notKindOf",
  expect_not_to_be_kind_of: "notKindOf",
  expect_not_to_be_a_kind_of: "notKindOf",
  expect_to_be_within: "inDelta",
  expect_to_be_a: "kindOf",
  expect_to_be_a_kind_of: "kindOf",
  expect_to_be_an: "kindOf",
  expect_to_have_attributes: "match",
  expect_to_be_an_instance_of: "instanceOf",
  expect_to_be_instance_of: "instanceOf",
  expect_not_to_be_an_instance_of: "notInstanceOf",
  expect_not_to_be_instance_of: "notInstanceOf",
  expect_to_be_kind_of: "kindOf",
  expect_to_respond_to: "respondTo",
  expect_to_have_key: "hasKey",
  expect_to_exist: "truthy",
  expect_not_to_exist: "falsy",
  expect_not_to_have_key: "notHasKey",
  expect_not_to_respond_to: "notRespondTo",
};

const RSPEC_BE_NON_PREDICATES = new Set([
  "a",
  "an",
  "kind_of",
  "a_kind_of",
  "instance_of",
  "an_instance_of",
  "within",
  "between",
]);

// trails/vitest matcher name → canonical kind. The extractor hands us the
// terminal matcher of an `expect(...).matcher(...)` chain (a `not:` prefix marks
// a negated chain, folded via NEGATION in normalizeTrailsKind).
const TRAILS_MAP: Record<string, CanonicalKind> = {
  toEqual: "equal",
  toStrictEqual: "equal",
  // `toBe` is `Object.is` (identity for non-primitives), semantically closer to
  // Rails `assert_same` than `assert_equal` when comparing objects. We map it to
  // `equal` anyway: in practice ports use `toBe` for value equality on
  // primitives, and where a port used `toBe` for a Rails `assert_same` the
  // histogram surfaces a false *mismatch* (equal vs same), never a false match —
  // the safe direction. Do not "fix" this to `same` without checking call sites.
  toBe: "equal",
  toBeNull: "nil",
  toBeUndefined: "nil",
  toBeDefined: "notNil",
  toBeTruthy: "truthy",
  toBeFalsy: "falsy",
  toContain: "includes",
  toContainEqual: "includes",
  toMatch: "match",
  toMatchObject: "match",
  toContainExactly: "equal",
  toThrow: "raises",
  toThrowError: "raises",
  toBeInstanceOf: "kindOf",
  // `expect(x).toBeTypeOf("number")` is the port of RSpec's `be_a(Integer)` on a
  // value JS holds as a primitive, where `toBeInstanceOf(Number)` is false.
  toBeTypeOf: "kindOf",
  toBeTypeOfAnd: "kindOf",
  toBeExactInstanceOf: "instanceOf",
  toEqualRuby: "equal",
  toChangeFromTo: "equal",
  toBeRubyTruthy: "truthy",
  toBeRubyFalsy: "falsy",
  toBeWithinDelta: "inDelta",
  toBeEmpty: "empty",
  toRespondTo: "respondTo",
  toHaveKey: "hasKey",
  toInclude: "includes",
  toBeASubsetOf: "includes",
  toBeParseable: "truthy",
  toBeInertiaResponse: "truthy",
  toBeNamedLikeTopLevelNamespace: "truthy",
  toHaveLength: "length",
  toBeGreaterThan: "operator",
  toBeGreaterThanOrEqual: "operator",
  toBeLessThan: "operator",
  toBeLessThanOrEqual: "operator",
  toBeComparedTo: "operator",
  toBeNil: "nil",
  toBeCloseTo: "inDelta",
};

// Rails-side assertion helpers defined by the arel and actionpack suites rather than by
// Minitest, resolved to the builtin they delegate to.
const AREL_HELPER_ALIAS: Record<string, string> = {
  // `sql.must_be_like other` squeezes runs of whitespace and strips BOTH
  // operands, then `must_equal`
  // (vendor/rails/v8.1.4.1/activerecord/test/cases/arel/helper.rb:10-13).
  must_be_like: "assert_equal",
  // `assert_edge(name, dot)` is `assert_match(/->.*label="name"/, dot)`
  // (vendor/rails/v8.1.4.1/activerecord/test/cases/arel/visitors/dot_test.rb:13-15).
  assert_edge: "assert_match",
  // ActionDispatch's shared test helper `assert_headers` is `assert_equal value,
  // actual[key]` over each expected header
  // (vendor/rails/v8.1.4.1/actionpack/test/abstract_unit.rb:490-495).
  assert_headers: "assert_equal",
  assert_have_selector: "assert_not_nil",
  assert_contain: "assert_includes",
  assert_not_contain: "assert_not_includes",
};

/**
 * trails-side `must*`-named helpers that are NOT assertions, and so must not be
 * counted as one by the TS extractor's `must*` prefix rule.
 *
 * The Ruby `must_be_like` above IS an assertion — it squeezes whitespace and
 * then delegates to `must_equal` (helper.rb:10-13), which is why it aliases to
 * `assert_equal` in AREL_HELPER_ALIAS. The trails port splits those two halves:
 * `packages/arel/test/support/must-be-like.ts` keeps only the squeezing,
 * and a native `expect(mustBeLike(a)).toBe(mustBeLike(b))` does the asserting.
 * The terminal `toBe` is therefore the whole assertion, and counting the two
 * normalizer calls beside it scores one Rails assertion as three.
 *
 * This lives next to AREL_HELPER_ALIAS because it is the same fact about the
 * same Rails helper, read from the other side: the Ruby name maps to an
 * assertion, the TS name deliberately does not.
 *
 * `expectCalledWith` is ActiveSupport's `expect_called_with`
 * (`activesupport/lib/active_support/testing/method_call_assertions.rb:33-35`),
 * which only records a `Minitest::Mock#expect`; the `assert_mock` beside it is
 * the assertion, and the Ruby side does not count the setup call either.
 *
 * `expectInertia` is inertia_rails' `expect_inertia` (`inertia_rails/rspec.rb`),
 * which the Ruby side does not count: its receiver is not `expect`.
 */
export const NON_ASSERTION_TRAILS_HELPERS = new Set([
  "mustBeLike",
  "expectCalledWith",
  "expectInertia",
  "expectInvalidHost",
  "expectNoEnableOrDisable",
  "expectNoRefusal",
  "expectOnlyDisable",
  "expectOnlyEnable",
  "expectParallelRefused",
  "expectRefusal",
  "expectToBeRefused",
  "expectToRaiseRefusal",
]);

// Minitest spec-form expectations whose builtin twin is NOT the bare
// `assert_<suffix>`/`refute_<suffix>` the prefix rewrite in normalizeRailsKind
// produces: `must_be_kind_of` is `assert_kind_of`, not `assert_be_kind_of`.
// Resolving to the builtin NAME (as minitest/expectations.rb itself does) keeps
// RAILS_MAP the single source of canonical kinds. The `wont_be_*` forms with no
// entry here — `wont_be`, `wont_be_close_to` — have no negated
// twin in RAILS_MAP either (`refute_operator`), so
// they stay unmapped, exactly as their `refute_*` spellings already do.
const SPEC_FORM_ALIAS: Record<string, string> = {
  must_be_nil: "assert_nil",
  must_include: "assert_includes",
  must_throw: "assert_throws",
  wont_include: "refute_includes",
  wont_be_nil: "refute_nil",
  must_be_empty: "assert_empty",
  wont_be_empty: "refute_empty",
  must_be_kind_of: "assert_kind_of",
  wont_be_kind_of: "refute_kind_of",
  must_be_instance_of: "assert_instance_of",
  must_be_same_as: "assert_same",
  wont_be_same_as: "refute_same",
  must_be: "assert_operator",
  must_be_close_to: "assert_in_delta",
  must_be_within_delta: "assert_in_delta",
};

/**
 * Normalize a raw Rails assertion method name (`assert_equal`, `refute_nil`,
 * `must_equal`, …) to a canonical kind, or `null` when there is no mapped twin.
 * Handles the minitest `must_*`/`wont_*` spec forms — which arel's suite uses
 * throughout, `Arel::Spec < Minitest::Spec`
 * (vendor/rails/v8.1.4.1/activerecord/test/cases/arel/helper.rb:29) — by resolving them
 * to their `assert_*`/`refute_*` builtin before lookup, via SPEC_FORM_ALIAS for
 * the `must_be_*` family and the bare prefix rewrite for the rest.
 */
export function normalizeRailsKind(name: string): CanonicalKind | null {
  const builtin = AREL_HELPER_ALIAS[name] ?? SPEC_FORM_ALIAS[name] ?? name;
  const direct = RAILS_MAP[builtin] ?? MSPEC_MAP[name] ?? RSPEC_MAP[name];
  if (direct) return direct;
  const predicate = /^(?:expect_(not_)?to|should(_not)?)_be_([a-z_]+)$/.exec(name);
  if (predicate && !RSPEC_BE_NON_PREDICATES.has(predicate[3])) {
    return predicate[1] === undefined && predicate[2] === undefined ? "truthy" : "falsy";
  }
  // Spec forms: `must_equal` ~ `assert_equal`, `wont_equal` ~ `refute_equal`.
  const must = /^must_(.+)$/.exec(name);
  if (must) return RAILS_MAP[`assert_${must[1]}`] ?? null;
  const wont = /^wont_(.+)$/.exec(name);
  if (wont) return RAILS_MAP[`refute_${wont[1]}`] ?? RAILS_MAP[`assert_not_${wont[1]}`] ?? null;
  return null;
}

/**
 * Normalize a raw trails kind token to a canonical kind, or `null` when
 * unmapped. A token is either a matcher name (`toEqual`) or a `not:`-prefixed
 * matcher (`not:toBeNull`, from an `expect(x).not.toBeNull()` chain), or a
 * trails `assert*`/`refute*`/`expect*` helper callee that mirrors a Rails name.
 */
export function normalizeTrailsKind(token: string): CanonicalKind | null {
  const neg = token.startsWith("not:");
  const bare = neg ? token.slice("not:".length) : token;
  let kind: CanonicalKind | null = TRAILS_MAP[bare] ?? null;
  // A helper callee that mirrors a Rails assertion name (refuteEqual, mustEqual,
  // assertNoQueries, …) — snake-case it and reuse the Rails normalizer.
  if (!kind && /^(assert|refute|must|wont|expect)/.test(bare)) {
    kind = normalizeRailsKind(camelToSnake(bare));
  }
  // A matcher that keeps RSpec's own predicate name: `expect(x).beVersioned()`.
  if (!kind && /^be[A-Z]/.test(bare)) kind = normalizeRailsKind(`expect_to_${camelToSnake(bare)}`);
  if (kind && neg) return NEGATION[kind] ?? kind;
  return kind;
}

function camelToSnake(name: string): string {
  return name.replace(/([A-Z])/g, (_m, c: string) => `_${c.toLowerCase()}`);
}

/** A normalized assertion-kind histogram plus the raw kinds that didn't map. */
export interface KindHistogram {
  /** canonical kind → count */
  histogram: Record<string, number>;
  /** raw kind tokens with no mapped twin (deduped, sorted) — informational */
  unmapped: string[];
}

/**
 * Kinds the histogram diff folds onto a coarser twin, on BOTH sides.
 *
 * Identity folds onto equality: `assert_same` is `Object.is`, which vitest
 * spells `toBe` — the very matcher a port also uses for `assert_equal` on a
 * primitive — so TRAILS_MAP scores `toBe` as `equal` and the only trails
 * spelling that scores `same` is the `assertSame` helper
 * (activesupport/lib/testing/assertions.ts:605). A package activesupport
 * itself depends on — i18n, date, ruby-compat — cannot import that helper, so
 * without the fold every faithful port of an `assert_same` down there is a
 * permanent false mismatch. Folding both sides leaves an `assertSame` port
 * matching too. The value comparer normalizes separately and still tells the
 * two apart.
 *
 * `kind_of?` folds onto `instance_of?` for the same reason in reverse: ports
 * written before the Minitest mapping table spelled `assert_instance_of` as
 * `toBeInstanceOf`, which is `kind_of?`. Converging those ports to
 * `toBeExactInstanceOf` lifts this fold.
 */
const HISTOGRAM_FOLD: Partial<Record<CanonicalKind, CanonicalKind>> = {
  kindOf: "instanceOf",
  notKindOf: "notInstanceOf",
  same: "equal",
  notSame: "notEqual",
};

/**
 * Fold a list of raw kind tokens into a normalized-kind histogram, collecting
 * the tokens that don't map. `side` selects the normalizer.
 */
export function buildHistogram(kinds: string[], side: "rails" | "trails"): KindHistogram {
  const normalize = side === "rails" ? normalizeRailsKind : normalizeTrailsKind;
  const histogram: Record<string, number> = {};
  const unmapped = new Set<string>();
  for (const raw of kinds) {
    const normalized = normalize(raw);
    const canonical = normalized ? (HISTOGRAM_FOLD[normalized] ?? normalized) : normalized;
    if (canonical) histogram[canonical] = (histogram[canonical] ?? 0) + 1;
    else unmapped.add(raw);
  }
  return { histogram, unmapped: [...unmapped].sort() };
}

/** Per-canonical-kind count delta between a Rails and trails histogram. */
export interface KindDelta {
  kind: string;
  rails: number;
  trails: number;
}

/**
 * Diff two normalized histograms. Returns the per-kind deltas where the counts
 * differ (sorted by kind). Empty when the mapped kinds line up exactly — the
 * unmapped tokens are reported separately and never make a pair "divergent".
 */
export function diffHistograms(
  rails: Record<string, number>,
  trails: Record<string, number>,
): KindDelta[] {
  const kinds = new Set([...Object.keys(rails), ...Object.keys(trails)]);
  const deltas: KindDelta[] = [];
  for (const kind of [...kinds].sort()) {
    const r = rails[kind] ?? 0;
    const t = trails[kind] ?? 0;
    if (r !== t) deltas.push({ kind, rails: r, trails: t });
  }
  return deltas;
}

/**
 * Canonical kinds that carry a single, statically comparable literal expected
 * value. Deliberately narrow: equality assertions (Rails first arg, trails
 * matcher arg) and membership (`assert_includes coll, member` — Rails second
 * arg — vs `toContain(member)`). Excluded are kinds whose "value" is typically
 * non-literal or multi-arg (`match`/`inDelta`/`operator`/`length`); they still
 * extract a value where one exists but are never value-compared.
 *
 * `same`/`notSame` carry a first-arg value on the Rails side (`assert_same
 * expected, actual`). No trails matcher normalizes to them (`toBe` maps to
 * `equal` by design — see assertion-kinds.ts TRAILS_MAP), so the only trails
 * path is a helper callee (`assertSame(...)`); the extractor now captures that
 * callee's mapped argument (extract-ts-core.ts helperCalleeValue), giving a live
 * fully-literal path on both sides — hence they are value-compared here.
 */
export const VALUE_BEARING_KINDS: ReadonlySet<CanonicalKind> = new Set<CanonicalKind>([
  "equal",
  "notEqual",
  "includes",
  "excludes",
  "same",
  "notSame",
]);
