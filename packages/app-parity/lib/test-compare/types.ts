// Shared types for test comparison pipeline

// --- Test gating (adapter / feature conditionals) ---

/** Normalized adapter family a gate restricts a test to. */
export type GateAdapter = "postgresql" | "mysql" | "sqlite";

/**
 * A test's gating condition — the static answer to "under which adapters /
 * DB features does this test run?". Extracted from both Rails
 * (`current_adapter?` / `skip unless supports_X?` / directory layout) and TS
 * (`describeIfPg` / `describeIfSupports` / `it.skipIf`). Absent (`undefined`)
 * means the test runs unconditionally on every adapter.
 *
 * `pending` (it.skip/it.todo) is deliberately NOT a gate — it is the TODO
 * signal. A gate says "Rails itself only runs this conditionally"; pending
 * says "we haven't implemented this yet."
 */
export interface TestGate {
  /**
   * Positive adapter set: the test runs only on these adapters. Absent means
   * not adapter-restricted. Sorted, de-duplicated.
   */
  adapters?: GateAdapter[];
  /**
   * Required DB-feature keys (Rails `supports_X?` → `"X"`). The test runs only
   * when every listed feature is supported. Sorted, de-duplicated.
   */
  features?: string[];
  /**
   * Other runtime guards we recognize but don't resolve to an adapter/feature
   * set: `"mariadb"`, `"in_memory_db"`, `"version"`, or `"unknown"` for an
   * unrecognized `skipIf`/`runIf` expression. Informational only.
   */
  guards?: string[];
  /**
   * Where each part of the gate came from. Ruby emits `"dir"`, `"class"` (any
   * `if/unless current_adapter?` wrapping, block or modifier), `"body-skip"`.
   * `"test"`/`"wrapper"` are reserved for the TS extractor.
   */
  source: ("dir" | "class" | "test" | "body-skip" | "wrapper")[];
}

// --- Extracted test manifest ---

export interface TestCaseInfo {
  /** Hierarchical path: "Describe > Nested > test name" */
  path: string;
  /** The test description text */
  description: string;
  /** Ancestor describe blocks from outermost to innermost */
  ancestors: string[];
  /**
   * The enclosing Ruby test class (`ActiveRecord::Migration::ForeignKeyTest` →
   * `"ForeignKeyTest"`). Distinct from `ancestors.at(-1)`, which is a
   * minitest-spec `describe` label wherever a class body nests one. Ruby
   * extractor only.
   */
  rubyClass?: string;
  rubyClassPath?: string;
  /** Source file */
  file: string;
  /** Line number in source */
  line: number;
  /** Test definition style */
  style: "it" | "test" | "def_test" | "describe";
  /** Assertion method names used in the test body (deduplicated to distinct kinds) */
  assertions: string[];
  /**
   * Raw (non-deduplicated) count of assertion calls in the test body — one per
   * `expect(...)`/`assert*` call, not per distinct kind. Populated on both the
   * Ruby and TS extractors so parity:test can compare exact assertion counts
   * between a matched Rails test and its trails port.
   */
  assertionCount?: number;
  /**
   * Raw (non-deduplicated) assertion-kind tokens in the test body — the Ruby
   * assertion method name (`assert_equal`) or, on the TS side, the terminal
   * matcher of an `expect(...)` chain (`toEqual`, `not:toBeNull`) / a trails
   * `assert*`/`expect*` helper callee. Feeds parity:test's assertion-kind
   * histogram comparison (see packages/app-parity/lib/test-compare/assertion-kinds.ts). Same
   * length as `assertionCount`; `assertions` is this list deduped.
   */
  assertionKinds?: string[];
  /**
   * Literal expected VALUES in lockstep with `assertionKinds` (same length): a
   * tagged literal token (`n:5`, `s:foo`, `b:true`, `x:nil`) for the assertion's
   * expected argument where it is a literal, or `null` for a non-literal
   * (variable/expression) or an assertion with no comparable value. Feeds
   * parity:test's literal expected-value comparison (assertion-values.ts).
   */
  assertionValues?: (string | null)[];
  /** Whether the test is pending/skipped */
  pending?: boolean;
  /**
   * Whether a pending test is parked under a `PERMANENT-SKIP:` comment: the
   * comment block directly above it, or above the run of one-line skips it
   * closes. TS extractor only.
   */
  permanent?: boolean;
  /**
   * Whether the recorded `description` was recovered from a template literal
   * with interpolations (`` it(`${name} raises`) `` → `"<expr> raises"`) rather
   * than read off a static string. A recovered name is a placeholder, not the
   * runtime name, so parity:test matches it only on `collapseDynamicTitle` —
   * the interpolations dropped, which is how the Ruby extractor records a
   * `test "#{...}"` it cannot expand. TS extractor only.
   */
  dynamic?: boolean;
  /**
   * A shared example's case. Ruby: re-parented under an `it_behaves_like`
   * call site (`materialize_shared_example`). TS: emitted once by a
   * top-level helper replayed after the walk (`testRegisteringHelpers`), with
   * only the suites of the helper's own body as ancestors. One TS case of this
   * kind stands for every call site, so parity:test credits each Ruby copy
   * whose path ends with it.
   */
  shared?: boolean;
  /**
   * `ancestors` then `description`, each `#{...}` the extractor could not
   * expand standing as `<expr>` where those two record it dropped
   * (`context("with #{ctx}")` → `"with <expr>"`). Present only when a segment
   * carries one. Ruby extractor only.
   */
  pattern?: string[];
  /**
   * Adapter/feature gating condition, if the test runs conditionally. Absent
   * means unconditional. See {@link TestGate}.
   */
  gate?: TestGate;
}

export interface TestFileInfo {
  /** Relative file path */
  file: string;
  /** Top-level class or describe block name */
  className: string;
  /** Individual test cases */
  testCases: TestCaseInfo[];
  /** Total test count */
  testCount: number;
}

export interface TestPackageInfo {
  files: TestFileInfo[];
  totalTests: number;
}

export interface TestManifest {
  source: "ruby" | "typescript";
  generatedAt: string;
  packages: Record<string, TestPackageInfo>;
}

// --- Comparison results ---

/** matched = real passing TS test; stub = it.skip placeholder; skipped = null override; missing = no TS test */
export type TestStatus = "matched" | "stub" | "missing" | "skipped" | "extra";

export interface TestComparison {
  rubyPath: string;
  tsPath: string | null;
  status: TestStatus;
  matchConfidence: "exact" | "normalized" | "fuzzy" | "override" | "none";
  rubyFile?: string;
  tsFile?: string;
  notes?: string;
}

export interface FileComparison {
  rubyFile: string;
  tsFile: string | null;
  tsDescribeBlock: string | null;
  matched: number;
  stub: number;
  skipped: number;
  missing: number;
  extra: number;
  tests: TestComparison[];
}

export interface PackageComparison {
  package: string;
  files: FileComparison[];
  matched: number;
  stub: number;
  skipped: number;
  missing: number;
  extra: number;
  coveragePercent: number;
}

export interface TestComparisonResult {
  generatedAt: string;
  railsVersion: string;
  summary: {
    totalRubyTests: number;
    matched: number;
    stub: number;
    skipped: number;
    missing: number;
    extra: number;
    coveragePercent: number;
  };
  packages: Record<string, PackageComparison>;
}
