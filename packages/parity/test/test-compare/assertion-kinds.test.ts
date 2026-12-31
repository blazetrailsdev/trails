import { describe, expect, it } from "vitest";
import {
  buildHistogram,
  diffHistograms,
  normalizeRailsKind,
  normalizeTrailsKind,
} from "@blazetrails/app-parity/test-compare/assertion-kinds";

describe("normalizeRailsKind", () => {
  it("maps a matcher that keeps an RSpec predicate name like the predicate itself", () => {
    expect(normalizeTrailsKind("beVersioned")).toBe(normalizeRailsKind("expect_to_be_versioned"));
    expect(normalizeTrailsKind("not:beVersioned")).toBe(
      normalizeRailsKind("expect_not_to_be_versioned"),
    );
  });

  it("pairs i18n-spec's be_a_subset_of with toBeASubsetOf", () => {
    expect(normalizeRailsKind("expect_to_be_a_subset_of")).toBe("includes");
    expect(normalizeTrailsKind("toBeASubsetOf")).toBe("includes");
  });

  it("maps core assert_* names to canonical kinds", () => {
    expect(normalizeRailsKind("assert_equal")).toBe("equal");
    expect(normalizeRailsKind("assert_nil")).toBe("nil");
    expect(normalizeRailsKind("assert_error")).toBe("raises");
    expect(normalizeRailsKind("assert_false")).toBe("equal");
    expect(normalizeRailsKind("assert")).toBe("truthy");
    expect(normalizeRailsKind("assert_not")).toBe("falsy");
  });

  it("credits CONTRIBUTING.md's assert_predicate row (toBeTruthy / not.toBeTruthy) with the predicate's kind", () => {
    expect(normalizeRailsKind("assert_predicate")).toBe(normalizeTrailsKind("toBeTruthy"));
    expect(normalizeRailsKind("assert_predicate")).toBe(normalizeTrailsKind("toBeRubyTruthy"));
    expect(normalizeRailsKind("assert_not_predicate")).toBe(normalizeTrailsKind("not:toBeTruthy"));
    expect(normalizeRailsKind("refute_predicate")).toBe(normalizeTrailsKind("toBeFalsy"));
  });

  it("maps refute_* to the negated kind", () => {
    expect(normalizeRailsKind("refute_equal")).toBe("notEqual");
    expect(normalizeRailsKind("refute_nil")).toBe("notNil");
    expect(normalizeRailsKind("refute")).toBe("falsy");
  });

  it("maps minitest must_*/wont_* spec forms via their assert_*/refute_* twin", () => {
    expect(normalizeRailsKind("must_equal")).toBe("equal");
    expect(normalizeRailsKind("wont_equal")).toBe("notEqual");
  });

  it("maps the must_be_* spec family, which the prefix rewrite alone cannot reach", () => {
    expect(normalizeRailsKind("must_be_kind_of")).toBe("kindOf");
    expect(normalizeRailsKind("must_be_instance_of")).toBe("instanceOf");
    expect(normalizeRailsKind("must_be_nil")).toBe("nil");
    expect(normalizeRailsKind("must_be_empty")).toBe("empty");
    expect(normalizeRailsKind("wont_be_empty")).toBe("notEmpty");
    expect(normalizeRailsKind("must_be_same_as")).toBe("same");
    expect(normalizeRailsKind("wont_be_same_as")).toBe("notSame");
    expect(normalizeRailsKind("wont_be_nil")).toBe("notNil");
    expect(normalizeRailsKind("must_be")).toBe("operator");
    expect(normalizeRailsKind("must_be_within_delta")).toBe("inDelta");
    expect(normalizeRailsKind("must_be_close_to")).toBe("inDelta");
  });

  it("maps the arel-local must_be_like and assert_edge helpers", () => {
    expect(normalizeRailsKind("must_be_like")).toBe("equal");
    expect(normalizeRailsKind("assert_edge")).toBe("match");
  });

  it("pairs have_key with its negation on both sides", () => {
    expect(normalizeRailsKind("expect_not_to_have_key")).toBe("notHasKey");
    expect(normalizeTrailsKind("not:toHaveKey")).toBe("notHasKey");
  });

  it("maps RSpec expectation chains by matcher", () => {
    const mapped = Object.fromEntries(
      [
        "expect_to_eq",
        "expect_not_to_eq",
        "expect_to_eql",
        "expect_to_be",
        "expect_not_to_be",
        "expect_to_be_nil",
        "expect_not_to_be_nil",
        "expect_to_be_falsey",
        "expect_to_be_empty",
        "expect_to_include",
        "expect_not_to_include",
        "expect_to_match",
        "expect_not_to_match",
        "expect_to_raise_error",
        "expect_to_raise_exception",
        "expect_not_to_raise_error",
        "expect_to_equal",
        "expect_not_to_equal",
        "expect_to_be_>",
        "expect_to_be_a",
        "expect_to_be_an_instance_of",
        "expect_to_be_kind_of",
        "expect_to_respond_to",
        "expect_not_to_respond_to",
      ].map((token) => [token, normalizeRailsKind(token)]),
    );
    expect(mapped).toEqual({
      expect_to_eq: "equal",
      expect_not_to_eq: "notEqual",
      expect_to_eql: "equal",
      expect_to_be: "equal",
      expect_not_to_be: "notEqual",
      expect_to_be_nil: "nil",
      expect_not_to_be_nil: "notNil",
      expect_to_be_falsey: "falsy",
      expect_to_be_empty: "empty",
      expect_to_include: "includes",
      expect_not_to_include: "excludes",
      expect_to_match: "match",
      expect_not_to_match: "noMatch",
      expect_to_raise_error: "raises",
      expect_to_raise_exception: "raises",
      expect_not_to_raise_error: "nothingRaised",
      expect_to_equal: "equal",
      expect_not_to_equal: "notEqual",
      "expect_to_be_>": "operator",
      expect_to_be_a: "kindOf",
      expect_to_be_an_instance_of: "instanceOf",
      expect_to_be_kind_of: "kindOf",
      expect_to_respond_to: "respondTo",
      expect_not_to_respond_to: "notRespondTo",
    });
    expect(normalizeRailsKind("expect_to_be_truthy")).toBe("truthy");
    expect(normalizeRailsKind("expect_not_to_be_truthy")).toBe("falsy");
    expect(normalizeRailsKind("expect_to_be_entered")).toBe("truthy");
    expect(normalizeRailsKind("expect_not_to_be_entered")).toBe("falsy");
    expect(normalizeRailsKind("expect_to_be_available")).toBe("truthy");
    expect(normalizeRailsKind("expect")).toBeNull();
  });

  it("maps an RSpec predicate matcher to truthy / falsy, behind the explicit entries", () => {
    for (const predicate of ["required", "string", "boolean", "numeric", "identical"]) {
      expect(normalizeRailsKind(`expect_to_be_${predicate}`)).toBe("truthy");
      expect(normalizeRailsKind(`expect_not_to_be_${predicate}`)).toBe("falsy");
    }
    expect(normalizeRailsKind("should_be_valid")).toBe("truthy");
    expect(normalizeRailsKind("should_not_be_valid")).toBe("falsy");
    expect(normalizeRailsKind("should_be_kind_of")).toBe("kindOf");
    expect(normalizeRailsKind("should_have_attributes")).toBe("match");
    expect(normalizeRailsKind("expect_to_be_empty")).toBe("empty");
    expect(normalizeRailsKind("expect_not_to_be_empty")).toBe("notEmpty");
    expect(normalizeRailsKind("expect_not_to_be_nil")).toBe("notNil");
    expect(normalizeRailsKind("expect_to_be_a")).toBe("kindOf");
    expect(normalizeRailsKind("expect_to_be_kind_of")).toBe("kindOf");
    expect(normalizeRailsKind("expect_to_be_falsey")).toBe("falsy");
    expect(normalizeRailsKind("expect_to_be_>")).toBe("operator");
    expect(normalizeRailsKind("expect_not_to_be_falsey")).toBe("truthy");
    expect(normalizeRailsKind("expect_to_be_instance_of")).toBe("instanceOf");
    for (const matcher of ["a", "an", "kind_of", "a_kind_of"]) {
      expect(normalizeRailsKind(`expect_not_to_be_${matcher}`)).toBe("notKindOf");
    }
    for (const matcher of ["an_instance_of", "instance_of"]) {
      expect(normalizeRailsKind(`expect_not_to_be_${matcher}`)).toBe("notInstanceOf");
    }
    expect(normalizeRailsKind("expect_to_be_between")).toBeNull();
    for (const matcher of ["within", "between"]) {
      expect(normalizeRailsKind(`expect_not_to_be_${matcher}`)).toBeNull();
    }
  });

  it("leaves receive and output unmapped, as their spy and helper ports are", () => {
    expect(normalizeRailsKind("expect_to_receive")).toBeNull();
    expect(normalizeRailsKind("expect_to_output")).toBeNull();
    expect(normalizeRailsKind("expect")).toBeNull();
  });

  it("returns null for an unmapped assertion helper", () => {
    expect(normalizeRailsKind("assert_cycle")).toBeNull();
    expect(normalizeRailsKind("must_be_frobnicated")).toBeNull();
    expect(normalizeRailsKind("wont_be_close_to")).toBeNull();
  });
});

describe("normalizeTrailsKind", () => {
  it("maps vitest matchers to canonical kinds", () => {
    expect(normalizeTrailsKind("toEqual")).toBe("equal");
    expect(normalizeTrailsKind("toBe")).toBe("equal");
    expect(normalizeTrailsKind("toBeNull")).toBe("nil");
    expect(normalizeTrailsKind("toBeTruthy")).toBe("truthy");
    expect(normalizeTrailsKind("toThrow")).toBe("raises");
  });

  it("folds a not: chain onto the negated kind", () => {
    expect(normalizeTrailsKind("not:toBeNull")).toBe("notNil");
    expect(normalizeTrailsKind("not:toEqual")).toBe("notEqual");
    expect(normalizeTrailsKind("not:toBeTruthy")).toBe("falsy");
  });

  it("folds not.toBeExactInstanceOf onto assert_not_instance_of", () => {
    expect(normalizeTrailsKind("not:toBeExactInstanceOf")).toBe("notInstanceOf");
    expect(normalizeRailsKind("assert_not_instance_of")).toBe("notInstanceOf");
    expect(normalizeRailsKind("refute_instance_of")).toBe("notInstanceOf");
  });

  it("folds not.toThrow onto assert_nothing_raised", () => {
    expect(normalizeTrailsKind("not:toThrow")).toBe("nothingRaised");
    expect(normalizeTrailsKind("not:toThrow")).toBe(normalizeRailsKind("assert_nothing_raised"));
  });

  it("maps helper callees that mirror a Rails name via snake-case", () => {
    expect(normalizeTrailsKind("refuteEqual")).toBe("notEqual");
    expect(normalizeTrailsKind("mustEqual")).toBe("equal");
  });

  it("returns null for an unmapped matcher or helper", () => {
    expect(normalizeTrailsKind("toHaveBeenCalled")).toBeNull();
    expect(normalizeTrailsKind("expectQuotedColumnInSql")).toBeNull();
  });
});

describe("buildHistogram", () => {
  it("folds identity onto equality on both sides", () => {
    expect(buildHistogram(["assert_same"], "rails").histogram).toEqual({ equal: 1 });
    expect(buildHistogram(["assertSame"], "trails").histogram).toEqual({ equal: 1 });
    expect(buildHistogram(["toBe"], "trails").histogram).toEqual({ equal: 1 });
    expect(buildHistogram(["refute_same"], "rails").histogram).toEqual({ notEqual: 1 });
  });

  it("counts normalized kinds and collects unmapped tokens", () => {
    const h = buildHistogram(
      ["assert_equal", "assert_equal", "assert_nil", "assert_cycle"],
      "rails",
    );
    expect(h.histogram).toEqual({ equal: 2, nil: 1 });
    expect(h.unmapped).toEqual(["assert_cycle"]);
  });

  it("normalizes the trails side onto comparable kinds", () => {
    const h = buildHistogram(["toEqual", "toEqual", "toEqual"], "trails");
    expect(h.histogram).toEqual({ equal: 3 });
  });
});

describe("diffHistograms", () => {
  it("maps the query-count family on both sides and tells no-queries from a count apart", () => {
    expect(normalizeRailsKind("assert_queries_count")).toBe("queriesCount");
    expect(normalizeRailsKind("assert_no_queries")).toBe("noQueries");
    expect(normalizeRailsKind("assert_queries_match")).toBe("queriesMatch");
    expect(normalizeRailsKind("assert_no_queries_match")).toBe("noQueriesMatch");
    expect(normalizeTrailsKind("assertQueriesCount")).toBe("queriesCount");
    expect(normalizeTrailsKind("assertNoQueriesMatch")).toBe("noQueriesMatch");

    const rails = buildHistogram(["assert_queries_count"], "rails");
    const trails = buildHistogram(["assertNoQueries"], "trails");
    expect(diffHistograms(rails.histogram, trails.histogram)).toEqual([
      { kind: "noQueries", rails: 0, trails: 1 },
      { kind: "queriesCount", rails: 1, trails: 0 },
    ]);
  });

  it("maps the ActiveRecord::TestCase helpers and scores their ports alike", () => {
    expect(normalizeRailsKind("assert_column")).toBe("includes");
    expect(normalizeRailsKind("assert_no_column")).toBe("excludes");
    expect(normalizeRailsKind("assert_async_equal")).toBe("equal");
    expect(normalizeTrailsKind("assertColumn")).toBe("includes");
    expect(normalizeTrailsKind("assertNoColumn")).toBe("excludes");
    expect(normalizeTrailsKind("assertAsyncEqual")).toBe("equal");

    const rails = buildHistogram(["assert_column"], "rails");
    const trails = buildHistogram(["toContain"], "trails");
    expect(diffHistograms(rails.histogram, trails.histogram)).toEqual([]);
  });

  it("leaves the call-counting and delta helpers deliberately unmapped", () => {
    for (const name of [
      "assert_called",
      "assert_called_with",
      "assert_not_called",
      "assert_difference",
      "assert_no_changes",
      "assert_deprecated",
      "assert_error_reported",
    ]) {
      expect(normalizeRailsKind(name)).toBeNull();
    }
  });

  it("maps assert_in_epsilon onto inDelta", () => {
    expect(normalizeRailsKind("assert_in_epsilon")).toBe("inDelta");
  });

  it("pairs RSpec's be_within(delta).of with toBeWithinDelta", () => {
    expect(normalizeRailsKind("expect_to_be_within")).toBe("inDelta");
    expect(normalizeTrailsKind("toBeWithinDelta")).toBe("inDelta");
  });

  it("returns per-kind deltas where counts differ", () => {
    // Rails asserts 2 equalities + 1 nil; trails collapses to 3 truthiness checks.
    const rails = buildHistogram(["assert_equal", "assert_equal", "assert_nil"], "rails");
    const trails = buildHistogram(["toBeTruthy", "toBeTruthy", "toBeTruthy"], "trails");
    expect(diffHistograms(rails.histogram, trails.histogram)).toEqual([
      { kind: "equal", rails: 2, trails: 0 },
      { kind: "nil", rails: 1, trails: 0 },
      { kind: "truthy", rails: 0, trails: 3 },
    ]);
  });

  it("is empty when normalized kinds line up exactly", () => {
    const rails = buildHistogram(["assert_equal", "assert_nil"], "rails");
    // toBe ~ equal, toBeNull ~ nil — same normalized histogram despite different names.
    const trails = buildHistogram(["toBe", "toBeNull"], "trails");
    expect(diffHistograms(rails.histogram, trails.histogram)).toEqual([]);
  });
});

describe("Minitest matchers", () => {
  it("credits each matcher with its Minitest counterpart's kind", () => {
    expect(normalizeTrailsKind("toEqualRuby")).toBe("equal");
    expect(normalizeTrailsKind("not:toEqualRuby")).toBe("notEqual");
    expect(normalizeTrailsKind("toBeRubyTruthy")).toBe("truthy");
    expect(normalizeTrailsKind("toBeRubyFalsy")).toBe("falsy");
    expect(normalizeTrailsKind("not:toBeRubyTruthy")).toBe("falsy");
    expect(normalizeTrailsKind("toBeWithinDelta")).toBe("inDelta");
    expect(normalizeTrailsKind("toBeEmpty")).toBe("empty");
    expect(normalizeTrailsKind("not:toBeEmpty")).toBe("notEmpty");
    expect(normalizeTrailsKind("toBeExactInstanceOf")).toBe("instanceOf");
    expect(normalizeTrailsKind("toBeInstanceOf")).toBe("kindOf");
    expect(normalizeTrailsKind("toRespondTo")).toBe("respondTo");
    expect(normalizeTrailsKind("not:toRespondTo")).toBe("notRespondTo");
    expect(normalizeRailsKind("assert_kind_of")).toBe("kindOf");
  });
});
