/**
 * What `pnpm parity:bump:dry-run` does with each step of ci.yml's
 * `rails-comparison` job. `steps.test.ts` holds every script the job names to
 * exactly one of these lists.
 *
 * Hard rules: no node:* imports, no process.*, no I/O.
 */

import { SIGNATURE_ARTIFACTS } from "../api-compare/bump-ledger.js";

export interface Step {
  name: string;
  args: string[];
}

export const TSX = ["exec", "tsx"];

/**
 * The command that re-cites every `@inlinedFrom` tag at the candidate's spans.
 * It reads the active pass's `inlined-from-pairs.json`, which predates the
 * merged `rails-api.json` by design: `compare.ts` cannot write a new one until
 * the tags are re-cited. So the staleness refusal is off for this command only.
 */
export const CITATION_FIX = {
  args: [...TSX, "packages/parity/lib/api-compare/lint-inlined-from.ts", "--fix"],
  env: { API_COMPARE_ALLOW_STALE_BUILD: "1" },
};

/** The extended regexp of an `@inlinedFrom` tag citing `source`, whose refs need not start with `v`. */
export function citationPattern(source: string): string {
  return `@inlinedFrom [^ ]+ ${source}/v?[0-9][^/ ]*/[^:]+`;
}

/**
 * Whether a command failed: its exit is outside `ok`, or it printed a stack
 * trace or a gate's refusal. A gate that refuses its input exits 1, as one
 * with findings does, so the exit alone does not tell them apart.
 */
export function commandFailed(
  { code, out }: { code: number; out: string },
  ok: readonly number[] = [0],
): boolean {
  return !ok.includes(code) || /^\s+at |REFUSING to gate/m.test(out);
}

/** `--source <name> --ref <tag>`; a missing flag or a flag-shaped value reads as absent. */
export function parseArgs(argv: readonly string[]): { source?: string; ref?: string } {
  const value = (flag: string) => {
    const i = argv.indexOf(flag);
    const v = i === -1 ? undefined : argv[i + 1];
    return v === undefined || v.startsWith("--") ? undefined : v;
  };
  return { source: value("--source"), ref: value("--ref") };
}

/**
 * The gating steps the dry run runs against both manifests, each on its own: ci.yml's
 * `rails-comparison` steps, with its `Post-compare gates` step's GATES named one by one.
 */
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
  ["Raise-message ratchet", "packages/parity/lib/api-compare/lint-raise-messages.ts"],
  ["Extra-surface ratchet", "packages/parity/lib/api-compare/lint-extra-surface-ratchet.ts"],
  ["Parameter-name ratchet", "packages/parity/lib/api-compare/lint-param-names.ts"],
  ["Block-parameter ratchet", "packages/parity/lib/api-compare/lint-block-params.ts"],
  ["Arity ratchet", "packages/parity/lib/api-compare/lint-arity.ts"],
  ["Predicate-kind ratchet", "packages/parity/lib/api-compare/lint-predicate-kinds.ts"],
  ["Returns-block ratchet", "packages/parity/lib/api-compare/report-void-returns.ts --gate"],
  ["Exports ratchet", "packages/parity/lib/api-compare/lint-unexported.ts"],
  ["Inlined-from staleness gate", "packages/parity/lib/api-compare/lint-inlined-from.ts"],
  ["Class-path table gate", "packages/parity/lib/api-compare/class-paths.ts --check"],
  ["Visibility ratchet", "packages/parity/lib/api-compare/lint-visibility.ts"],
  ["Dead-port ratchet", "packages/parity/lib/api-compare/lint-dead-ports.ts"],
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
      ...TSX,
      "packages/parity/lib/eslint-cache.ts",
      "rails-private",
      "--",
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
    covers: ["pnpm parity:api:naming", "packages/parity/lib/api-compare/lint-naming-shape.ts"],
    reason:
      "labels only the package lib files the branch changes against its merge-base, which a bump changes none of",
  },
  {
    name: "Post-compare gates",
    covers: ["packages/parity/lib/api-compare/post-compare-gates.ts"],
    reason: "runs in one process GATES, each of which STEPS runs or NOT_EXERCISED names",
  },
  {
    name: "Trailties 100% parity gate",
    covers: ["pnpm parity:test:ratchet"],
    reason: "holds trailties at 100%, so the flip PR ports whatever the bump adds to its Miss",
  },
  {
    name: "Bump-ledger gate",
    covers: ["packages/parity/lib/api-compare/lint-bump-ledger.ts"],
    reason: "checks the ledger the dry run seeds, against the PR's git history",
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
    name: "Rails error manifest up to date",
    covers: ["scripts/build-rails-error-manifest.ts"],
    reason: "scans the active version directory's lib files",
    predictor: "errorManifest",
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
    name: "Unported register names no ported test",
    covers: ["packages/parity/test/unported-live-test.test.ts"],
    reason: "reads the active version directory's tests against UNPORTED_FILES",
  },
  {
    name: "App parity command line",
    covers: ["packages/app-parity/test", "pnpm parity:app"],
    reason: "reads its fixtures and the vendored example apps, not the Rails ref",
  },
  {
    name: "lexxy trix pin",
    covers: ["scripts/deps/coupled-trix-pin.test.ts"],
    reason: "reads the vendored lexxy tree, not the Rails ref",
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
    name: "devise-i18n locale generator freshness check",
    covers: ["scripts/generate-devise-i18n-locales.test.ts"],
    reason: "reads the vendored devise-i18n tree, not the Rails ref",
  },
  {
    name: "trails-i18n locale generator freshness check",
    covers: ["scripts/generate-trails-i18n-locales.test.ts"],
    reason: "reads the vendored rails-i18n tree, not the Rails ref",
  },
  {
    name: "sanitize relaxed config generator freshness check",
    covers: ["scripts/generate-sanitize-relaxed.test.ts"],
    reason: "reads the vendored sanitize tree, not the Rails ref",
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
    name: "Parity stats",
    covers: ["pnpm parity:stats"],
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
  "packages/parity/eslint/version-dir.mjs",
  "packages/parity/lib/api-compare/extract-ruby-api.rb",
  "packages/parity/lib/api-compare/extract-ts-api.ts",
  "packages/parity/lib/extraction-cache.rb",
  "packages/parity/lib/test-compare/extract-ruby-tests.rb",
  "packages/parity/lib/vendor-fetch.ts",
  "packages/parity/lib/vendored-sources.ts",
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
  "Arity ratchet",
  "Class-path table gate",
  "Test comparison",
  "Assertion-mismatch ratchet",
  "Rails-private manifest",
  "Rails-private JSDoc lint",
]);

/** The artifacts whose new rows the dry run attributes to the seed, each gated by a ledgered step. */
export const ATTRIBUTED_ARTIFACTS: readonly string[] = [
  "call-mismatches.json",
  "call-arg-mismatches.json",
  ...SIGNATURE_ARTIFACTS,
  "call-skeletons.json",
];

/**
 * The failure sections a ledgered step can still print once the seed is the
 * ledger, each with the edit the flip PR makes to clear it. No ledger row holds
 * these: a stale receipt tag, mark, baseline or ledger row, or constant table, a
 * Rails-private visibility flip on an unchanged body (no pin drifts, so nothing
 * is seeded) and an assertion receipt on a test the new tree removes (the tests
 * ledger has `changed` and `moved` rows only). `match` reads a section's header
 * as its gate prints it, or an eslint row's rule name; `trailer` is prose a gate
 * prints after its rows; a `oneLine` section is its header alone. A `null` fix names a section whose rows are reds no
 * flip edit clears (receipt-audit prints them on stdout).
 */
export const FLIP_FIXES: {
  match: RegExp;
  fix: ((section: readonly string[]) => string) | null;
  trailer?: RegExp;
  oneLine?: boolean;
}[] = [
  {
    match: /STALE mark dimension|STALE high-water mark/,
    fix: (section) =>
      `\`${section.find((l) => /^pnpm \S+:tighten/.test(l)) ?? "pnpm <gate>:tighten"}\``,
    trailer: /^If your branch already ran --tighten/,
  },
  {
    match: /STALE (@\w+)|^(@\w+) receipts suppressing no flag: [1-9]/,
    fix: ([h]) => `delete the stale \`${/(@\w+)/.exec(h)![1]}\` tag`,
  },
  { match: /STALE baseline entr/, fix: () => "delete the baseline row" },
  {
    match: /STALE (signature|constant) ledger row|^(STALE|UNMATCHED) bump-ledger test row:/,
    fix: () => "delete the ledger row",
    oneLine: true,
  },
  { match: /^Stale constant tables/, fix: () => "`pnpm parity:class-paths` (regenerate)" },
  {
    match: /^STALE assertion receipt:/,
    fix: () => "delete the receipt row in `packages/<pkg>/parity/assertion-receipts.ts`",
    oneLine: true,
  },
  {
    match: /blazetrails\/rails-private-jsdoc$/,
    fix: () => "visibility flip on an unchanged body: `pnpm lint --fix` adds the `@internal` tag",
  },
  {
    match: /blazetrails\/unbacked-internal-needs-receipt$/,
    fix: () => "add a `@noRailsEquivalent` receipt, or delete the `@internal` tag",
  },
  {
    match: /^Receipts covering nothing .*: [1-9]|^Receipts on declarations the extractor .*: [1-9]/,
    fix: null,
  },
];

/** A line that totals rows its gate printed in a section of its own. */
const SUMMARY = /^receipt-audit: \d+ receipt\(s\) above/;
const NOISE = /DeprecationWarning|trace-deprecation|ELIFECYCLE|^\s+at /;
const ESLINT_ROW = /^\d+:\d+\s+(error|warning)\s/;

/**
 * Splits a gate's output into sections: a header (an unindented line after a
 * blank, a line {@link FLIP_FIXES} names, or one following a section's rows),
 * its prose, and its indented rows. An eslint error is a section of its own,
 * under its file.
 */
function sections(text: string): string[][] {
  const out: string[][] = [];
  let section: string[] | null = null;
  let rows = 0;
  let blank = true;
  let file = "";
  for (const raw of text.split("\n")) {
    if (NOISE.test(raw)) continue;
    const t = raw.trim();
    if (!t) {
      blank = true;
      continue;
    }
    const wasBlank = blank;
    blank = false;
    if (ESLINT_ROW.test(t)) {
      if (/^\S+\s+error\s/.test(t)) out.push([`${file} ${t}`]);
      section = null;
      continue;
    }
    if (/^\s/.test(raw)) {
      if (section && !/^(pnpm|tsx) /.test(t)) {
        section.push(`  ${t}`);
        rows++;
      } else section?.push(t);
      continue;
    }
    if (/^\/\S+\.(ts|mjs|js)$/.test(t)) {
      file = t;
      section = null;
      continue;
    }
    const entry = section && FLIP_FIXES.find((f) => f.match.test(section![0]));
    if (section && rows > 0 && entry?.trailer?.test(t)) continue;
    if (
      !section ||
      wasBlank ||
      rows > 0 ||
      entry?.oneLine ||
      FLIP_FIXES.some((f) => f.match.test(t))
    ) {
      out.push((section = [t]));
      rows = 0;
    } else section.push(t);
  }
  return out;
}

/**
 * The red rows of a ledgered step, split into rows a {@link FLIP_FIXES} entry
 * accounts for, with its fix, and rows nothing does. Every section of the
 * step's stderr counts; of its stdout, only eslint rows and the sections
 * {@link FLIP_FIXES} names, since a gate's report goes there. A red step with
 * no section is one unaccounted entry.
 */
export function offLedgerReds(
  step: string,
  stdout: string,
  stderr: string,
): { listed: { line: string; fix: string }[]; unaccounted: string[] } {
  const listed: { line: string; fix: string }[] = [];
  const unaccounted: string[] = [];
  const all = [
    ...sections(stderr),
    ...sections(stdout).filter(
      (s) => s[0].startsWith("/") || FLIP_FIXES.some((f) => f.match.test(s[0])),
    ),
  ].filter((s) => !SUMMARY.test(s[0]));
  for (const s of all) {
    const entry = FLIP_FIXES.find((f) => f.match.test(s[0]));
    const rows = s.filter((l) => l.startsWith("  ")).map((r) => `${s[0]} ${r.trim()}`);
    if (entry?.fix) {
      for (const line of rows.length > 0 ? rows : [s[0]]) listed.push({ line, fix: entry.fix(s) });
    } else unaccounted.push(...(entry ? rows : [s[0], ...s.slice(1).map((l) => l.trim())]));
  }
  if (all.length === 0) unaccounted.push(`${step}: red with no failure section in its log`);
  return { listed, unaccounted };
}
