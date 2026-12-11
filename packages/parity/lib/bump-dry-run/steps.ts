/**
 * What `pnpm parity:bump:dry-run` does with each step of ci.yml's
 * `rails-comparison` job. `steps.test.ts` holds every script the job names to
 * exactly one of these lists.
 *
 * Hard rules: no node:* imports, no process.*, no I/O.
 */

export interface Step {
  name: string;
  args: string[];
}

export const TSX = ["exec", "tsx"];

/** `--source <name> --ref <tag>`; a missing flag or a flag-shaped value reads as absent. */
export function parseArgs(argv: readonly string[]): { source?: string; ref?: string } {
  const value = (flag: string) => {
    const i = argv.indexOf(flag);
    const v = i === -1 ? undefined : argv[i + 1];
    return v === undefined || v.startsWith("--") ? undefined : v;
  };
  return { source: value("--source"), ref: value("--ref") };
}

/** The gating steps the dry run runs against both manifests, in ci.yml's order. */
export const STEPS: Step[] = [
  ["API comparison", "packages/parity/lib/api-compare/compare.ts"],
  ["API comparison (privates)", "packages/parity/lib/api-compare/compare.ts --privates"],
  ["Extra-surface tag gates", "packages/parity/lib/api-compare/extra-surface.ts"],
  ["Body-pins gate", "packages/parity/lib/api-compare/lint-body-pins.ts"],
  ["API comparison (calls)", "packages/parity/lib/api-compare/compare.ts --calls"],
  ["Call-mismatches ratchet", "packages/parity/lib/api-compare/lint-call-mismatches.ts --no-regen"],
  ["Call-argument ratchet", "packages/parity/lib/api-compare/lint-call-args.ts --no-regen"],
  ...["activerecord", "activemodel"].map((pkg) => [
    `Receipt audit (${pkg})`,
    `packages/parity/lib/api-compare/receipt-audit.ts --package ${pkg} --gate`,
  ]),
  [
    "Ruby-compat call ratchet",
    "packages/parity/lib/api-compare/lint-ruby-compat-calls.ts --no-regen",
  ],
  ["Arm-parity report", "packages/parity/lib/api-compare/report-arms.ts --report"],
  ["Missing-throw arm ratchet", "packages/parity/lib/api-compare/lint-arm-throws.ts"],
  ["Extra-surface ratchet", "packages/parity/lib/api-compare/lint-extra-surface-ratchet.ts"],
  ["Parameter-name ratchet", "packages/parity/lib/api-compare/lint-param-names.ts"],
  ["Block-parameter ratchet", "packages/parity/lib/api-compare/lint-block-params.ts"],
  ["Predicate-kind ratchet", "packages/parity/lib/api-compare/lint-predicate-kinds.ts"],
  ["Returns-block ratchet", "packages/parity/lib/api-compare/report-void-returns.ts --gate"],
  ["Exports ratchet", "packages/parity/lib/api-compare/lint-unexported.ts"],
  ["Inlined-from staleness gate", "packages/parity/lib/api-compare/lint-inlined-from.ts"],
  ["Class-path table gate", "packages/parity/lib/api-compare/class-paths.ts --check"],
  ["Ambiguous-parent ratchet", "packages/parity/lib/api-compare/lint-ambiguous-parents.ts"],
  [
    "Deprecation manifest up to date",
    "packages/parity/lib/api-compare/build-rails-privates-manifest.ts --check-deprecated",
  ],
  ["Dependency lint", "packages/parity/lib/api-compare/lint-deps.ts"],
  ["Test comparison (TS extract)", "packages/parity/lib/test-compare/extract-ts-tests.ts"],
  ["Test comparison", "packages/parity/lib/test-compare/compare.ts --gates --check --missing"],
  [
    "Assertion-mismatch ratchet",
    "packages/parity/lib/test-compare/lint-assertion-mismatches.ts --no-regen",
  ],
  ["AR-closure test manifest guard", "packages/parity/lib/test-compare/closure-cli.ts --check"],
  ["Rails-private manifest", "packages/parity/lib/api-compare/build-rails-privates-manifest.ts"],
]
  .map(([name, cmd]) => ({ name, args: [...TSX, ...cmd.split(" ")] }))
  .concat({
    name: "Rails-private JSDoc lint",
    args: [
      "exec",
      "eslint",
      "--no-inline-config",
      "--config",
      "packages/parity/eslint/rails-private-jsdoc.config.mjs",
      "packages",
    ],
  });

/**
 * The steps the dry run does not run, and why. `predictor` names the upstream
 * count `dry-run.ts` reports in their place; a step with none is independent
 * of the ref.
 */
export const NOT_EXERCISED: {
  name: string;
  covers: string[];
  reason: string;
  predictor?: string;
}[] = [
  {
    name: "Naming-shape gate",
    covers: ["pnpm parity:api:naming"],
    reason:
      "labels only the package lib files the branch changes against its merge-base, which a bump changes none of",
  },
  {
    name: "Bump-ledger gate",
    covers: ["packages/parity/lib/api-compare/lint-bump-ledger.ts"],
    reason: "checks the ledger the dry run seeds, against the PR's git history",
  },
  {
    name: "Rails-private runtime artifact",
    covers: [],
    reason: "a committed file the flip regenerates from the manifest the dry run builds",
    predictor: "lib",
  },
  {
    name: "Rails file-structure method-order lint",
    covers: ["packages/parity/lib/api-compare/build-rails-file-structure-manifest.ts"],
    reason: "reads the active version directory's arel and activemodel lib files",
    predictor: "methodOrder",
  },
  {
    name: "Rails test-name parity ratchet",
    covers: ["scripts/build-rails-test-names-manifest.ts"],
    reason: "reads the active version directory's test files",
    predictor: "testNames",
  },
  {
    name: "ESLint exclude baselines up to date",
    covers: ["scripts/test-deps/rails-test-deps.ts", "scripts/test-deps/build-fixture-baseline.ts"],
    reason: "reads the active version directory's activerecord tests",
    predictor: "arTests",
  },
  {
    name: "Fixtures comparison",
    covers: ["scripts/fixtures-compare/compare.ts"],
    reason: "reads the active version directory's fixtures",
    predictor: "fixtures",
  },
  {
    name: "Models comparison",
    covers: ["scripts/fixtures-compare/compare.ts"],
    reason: "reads the active version directory's models",
    predictor: "models",
  },
  {
    name: "Schema comparison, its unit tests, Schema Parity and Query Parity",
    covers: ["scripts/schema-compare/compare.ts", "scripts/schema-compare"],
    reason: "reads the active version directory's schema; the parity jobs run real Rails",
    predictor: "schema",
  },
  {
    name: "Gemfile.lock citations",
    covers: ["packages/parity/test/vendor-lock-citations.test.ts"],
    reason: "reads the active version directory's Gemfile.lock against vendor/sources.ts",
    predictor: "lockCitations",
  },
  {
    name: "Mail parsers regeneration check",
    covers: ["pnpm mail:parsers"],
    reason: "TS-side only",
  },
  {
    name: "tzinfo-data generator freshness check",
    covers: ["scripts/generate-tzinfo-data.test.ts"],
    reason: "reads the vendored tzinfo tree, not the Rails ref",
  },
  {
    name: "unicode-normalize tables generator freshness check",
    covers: ["scripts/generate-unicode-normalize-tables.test.ts"],
    reason: "reads the vendored Ruby tree, not the Rails ref",
  },
  {
    name: "onigmo ctype generator freshness check",
    covers: ["scripts/generate-onigmo-ctype.test.ts"],
    reason: "reads the vendored Ruby tree, not the Rails ref",
  },
  {
    name: "Missing-call reasons gate",
    covers: ["packages/parity/lib/api-compare/lint-missing-rails-call-reasons.ts"],
    reason: "TS-side only",
  },
  {
    name: "Detached JSDoc tag blocks gate",
    covers: ["packages/parity/lib/api-compare/lint-detached-jsdoc-tags.ts"],
    reason: "TS-side only",
  },
  {
    name: "Conventions doc up to date",
    covers: ["packages/parity/lib/conventions-doc.ts"],
    reason: "TS-side only",
  },
  {
    name: "Legacy compare-script name gate",
    covers: ["packages/parity/lib/lint-legacy-script-names.ts"],
    reason: "TS-side only",
  },
  {
    name: "Package summary",
    covers: ["pnpm parity:packages"],
    reason: "report only, gates nothing",
  },
  {
    name: "Ratchet baseline reseed drift",
    covers: ["pnpm parity:api:calls:reseed"],
    reason: "writes the call baseline; follows the call-mismatches ratchet",
    predictor: "calls",
  },
];

/** The extraction the dry run performs itself, once per manifest. */
export const EXTRACTION = [
  "packages/parity/lib/api-compare/extract-ruby-api.rb",
  "packages/parity/lib/api-compare/extract-ts-api.ts",
  "packages/parity/lib/test-compare/extract-ruby-tests.rb",
  "scripts/ci/bg-gates.mjs",
];

/** Every script or command ci.yml's `rails-comparison` job names. */
export function railsComparisonScripts(ciYml: string): string[] {
  const start = ciYml.indexOf("\n  rails-comparison:\n");
  const end = ciYml.indexOf("\n  rails-comparison-scoped:\n");
  const job = ciYml
    .slice(start, end)
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");
  const vitestArgs = [...job.matchAll(/vitest run((?: +[\w./-]+)+)/g)].flatMap((m) =>
    m[1].trim().split(/ +/),
  );
  const rest = job.replace(/vitest run(?: +[\w./-]+)+/g, "");
  const found =
    rest.match(
      /(?:scripts|packages\/parity\/lib)\/[\w./-]+\.(?:ts|mjs|rb)|pnpm (?:mail:parsers|parity:[a-z:]+)|(?:packages\/parity\/)?eslint\/[\w.-]+\.mjs/g,
    ) ?? [];
  return [...new Set([...found, ...vitestArgs])].sort();
}

/** The scripts `railsComparisonScripts` finds that no list accounts for. */
export function unaccounted(scripts: readonly string[]): string[] {
  const known = new Set([
    ...STEPS.flatMap((s) => s.args),
    ...NOT_EXERCISED.flatMap((s) => s.covers),
    ...EXTRACTION,
  ]);
  return scripts.filter((s) => !known.has(s));
}

/**
 * The steps that read the bump ledger (RFC 0191 § 3, rule 3): the dry run
 * re-runs them on the candidate with the seed written as the ledger, which is
 * the state the flip PR merges in.
 */
export const LEDGERED_STEPS: ReadonlySet<string> = new Set([
  "Body-pins gate",
  "Call-mismatches ratchet",
  "Call-argument ratchet",
  "Receipt audit (activerecord)",
  "Receipt audit (activemodel)",
  "Ruby-compat call ratchet",
  "Missing-throw arm ratchet",
  "Extra-surface ratchet",
  "Parameter-name ratchet",
  "Block-parameter ratchet",
  "Class-path table gate",
  "Test comparison",
  "Assertion-mismatch ratchet",
  "Rails-private manifest",
  "Rails-private JSDoc lint",
]);

/**
 * The row shapes a ledgered step can still red on once the seed is the ledger,
 * each with the edit the flip PR makes to clear it. No ledger row holds these:
 * a stale receipt tag, a stale mark or table, a Rails-private visibility flip
 * on an unchanged body (no pin drifts, so nothing is seeded) and an assertion
 * receipt on a test the new tree removes (the tests ledger has `changed` and
 * `moved` rows only).
 */
export const FLIP_FIXES: { step: string; match: RegExp; fix: string }[] = [
  {
    step: "Missing-throw arm ratchet",
    match: /@inventedArm/,
    fix: "delete the stale `@inventedArm` tag",
  },
  {
    step: "Call-mismatches ratchet",
    match: /@missingRailsCall/,
    fix: "delete the stale `@missingRailsCall` tag",
  },
  {
    step: "Call-argument ratchet",
    match: /@missingRailsArgs/,
    fix: "delete the stale `@missingRailsArgs` tag",
  },
  {
    step: "Extra-surface ratchet",
    match: /mark|below|tighten/i,
    fix: "`pnpm parity:api:extra:tighten`",
  },
  {
    step: "Class-path table gate",
    match: /stale|out of date|class.?path/i,
    fix: "`pnpm parity:class-paths` (regenerate)",
  },
  {
    step: "Rails-private manifest",
    match: /stale|out of date|ledgered/i,
    fix: "`pnpm tsx packages/parity/lib/api-compare/build-rails-privates-manifest.ts` (regenerate)",
  },
  {
    step: "Rails-private JSDoc lint",
    match: /rails-private-jsdoc|@internal/,
    fix: "visibility flip on an unchanged body: `pnpm lint --fix` adds or drops the `@internal` tag",
  },
  {
    step: "Assertion-mismatch ratchet",
    match: /receipt|removed|no longer/i,
    fix: "delete the assertion receipt row for the removed test in `packages/<pkg>/parity/assertion-receipts.ts`",
  },
  {
    step: "Test comparison",
    match: /receipt|removed|no longer/i,
    fix: "delete the assertion receipt row for the removed test in `packages/<pkg>/parity/assertion-receipts.ts`",
  },
];

/** A log line that names a gate row: a TS or Ruby file, or a JSDoc tag. */
const ROW_LINE = /\.(ts|rb|json)\b|@[a-zA-Z]+/;

/**
 * Every row line of a red ledgered step's log, split into those a
 * {@link FLIP_FIXES} entry accounts for (with its fix) and those nothing does.
 * A red step with no row line at all is one unaccounted entry: its summary.
 */
export function offLedgerReds(
  step: string,
  log: string,
): { listed: { line: string; fix: string }[]; unaccounted: string[] } {
  const fixes = FLIP_FIXES.filter((f) => f.step === step);
  const listed: { line: string; fix: string }[] = [];
  const unaccounted: string[] = [];
  const rows = log
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && ROW_LINE.test(l) && !/^at |node_modules|DeprecationWarning/.test(l));
  for (const line of rows) {
    const fix = fixes.find((f) => f.match.test(line));
    if (fix) listed.push({ line, fix: fix.fix });
    else unaccounted.push(line);
  }
  if (rows.length === 0) unaccounted.push(`${step}: red with no row in its log`);
  return { listed, unaccounted };
}
