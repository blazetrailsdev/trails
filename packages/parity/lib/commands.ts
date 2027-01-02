/**
 * The gates the `parity` bin dispatches to (RFC 0272). A gate is a module
 * under `lib/` that exports `main(argv)` and a one-line `description`; the bin
 * imports the module and calls `main` in its own process. A chain is an
 * ordered list of gates, each with the arguments it is called with; the
 * arguments given on the command line go to the last step, and the chain's
 * `env` is set for the first step only, as `VAR=1 a && b args` had it. An
 * `exec` row runs a program that is not a parity module, with no shell, and a
 * `script` row a shell script under `lib/`, whose caller is at the root: no config is read. A
 * `fromCwd` gate keeps the caller's working directory; the others run in the
 * directory of the `parity.config.ts` nearest it.
 */
export type Step = readonly [gate: string, ...args: string[]];

export type Command =
  | { module: string; args?: readonly string[]; heap?: number; fromCwd?: true }
  | { chain: readonly Step[]; env?: Readonly<Record<string, string>> }
  | { script: string; description: string }
  | { exec: readonly [string, ...string[]]; description: string };

const LINT_HEAP = 10240;

/** The gates that read files only the trails repository has; the bin refuses them elsewhere. */
export const TRAILS_ONLY: ReadonlySet<string> = new Set(
  `parity:app parity:api:conventions parity:api:deps parity:api:deps:lint parity:api:drift
  parity:api:receipts:gate parity:bump:dry-run parity:bump:stories parity:guards parity:legacy-names
  parity:pipeline:query parity:pipeline:schema parity:pipeline:validate
  parity:ruby-compat:native parity:ruby-compat:native-forms parity:skips:stories parity:stats
  parity:test:closure parity:types:casts stats:sync vendor:mirrors`.split(/\s+/),
);

export const COMMANDS: Readonly<Record<string, Command>> = {
  "parity:api": { module: "api-compare/orchestrate.ts" },
  "parity:changed": { module: "changed.ts" },
  "parity:explain": { module: "explain.ts" },
  "rails:find": { module: "rails-find.ts" },
  "parity:comparison": { module: "comparison.ts" },
  "parity:comparison:scopes": { module: "comparison-scopes.ts" },
  "parity:guards": { module: "guards.ts" },
  "parity:staged": { module: "staged.ts" },
  "parity:pre-push": { module: "pre-push.ts" },
  "parity:control-bytes": {
    script: "check-control-bytes.sh",
    description: "fail on a raw control byte in a tracked file, or in the paths given",
  },
  "parity:lint:rewritten": {
    script: "lint-rewritten-files.sh",
    description: "lint the files a rebase (from git's stdin) or a `merge` rewrote",
  },
  "parity:api:drift": { module: "api-compare/drift.ts" },
  "parity:api:extra": { module: "api-compare/extra-surface.ts" },
  "parity:api:privates": { module: "api-compare/privates-surface.ts" },
  "parity:api:build": { module: "api-compare/build.ts" },
  "parity:api:extra:gate": { module: "api-compare/lint-extra-surface-ratchet.ts" },
  "parity:api:receipts": { module: "api-compare/receipt-audit.ts" },
  "parity:api:receipts:gate": {
    chain: [
      ["parity:api:receipts", "--package", "activerecord", "--gate"],
      ["parity:api:receipts", "--package", "activemodel", "--gate"],
    ],
  },
  "parity:api:extra:tighten": {
    module: "api-compare/lint-extra-surface-ratchet.ts",
    args: ["--tighten"],
  },
  "parity:api:reasons": { module: "api-compare/lint-missing-rails-call-reasons.ts" },
  "parity:api:detached": { module: "api-compare/lint-detached-jsdoc-tags.ts" },
  "parity:api:calls": { module: "api-compare/lint-call-mismatches.ts" },
  "parity:api:calls:report": { module: "api-compare/lint-call-mismatches.ts", args: ["--report"] },
  "parity:api:calls:args": { module: "api-compare/lint-call-args.ts" },
  "parity:api:calls:args:tighten": {
    module: "api-compare/lint-call-args.ts",
    args: ["--tighten"],
  },
  "parity:api:calls:args:report": { module: "api-compare/report-call-args.ts", args: ["--report"] },
  "parity:api:calls:ruby-compat": { module: "api-compare/lint-ruby-compat-calls.ts" },
  "parity:api:calls:ruby-compat:report": {
    module: "api-compare/report-ruby-compat.ts",
    args: ["--report"],
  },
  "parity:structural-duplicates:report": {
    module: "api-compare/report-structural-duplicates.ts",
    args: ["--report"],
  },
  "parity:api:calls:args:reseed": {
    chain: [
      ["parity:api", "--calls"],
      ["parity:api:calls:args", "--write", "--no-regen"],
    ],
    env: { API_COMPARE_FORCE: "1" },
  },
  "parity:api:calls:unreviewed": {
    module: "api-compare/lint-call-mismatches.ts",
    args: ["--unreviewed"],
  },
  "parity:api:arms:report": { module: "api-compare/report-arms.ts", args: ["--report"] },
  "parity:api:duck-types": { module: "api-compare/report-duck-type-instanceof.ts" },
  "parity:api:key-reads": { module: "api-compare/report-key-reads.ts" },
  "parity:api:returns": { module: "api-compare/report-void-returns.ts" },
  "parity:api:exports": { module: "api-compare/lint-unexported.ts" },
  "parity:api:arms:throws": { module: "api-compare/lint-arm-throws.ts" },
  "parity:api:arms:throws:tighten": {
    module: "api-compare/lint-arm-throws.ts",
    args: ["--tighten"],
  },
  "parity:api:calls:reseed": {
    chain: [
      ["parity:api", "--calls"],
      ["parity:api:calls", "--write", "--no-regen"],
    ],
    env: { API_COMPARE_FORCE: "1" },
  },
  "parity:api:calls:tighten": {
    module: "api-compare/lint-call-mismatches.ts",
    args: ["--tighten"],
  },
  "parity:api:params": { module: "api-compare/lint-param-names.ts" },
  "parity:api:parents": { module: "api-compare/lint-ambiguous-parents.ts" },
  "parity:api:parents:tighten": {
    module: "api-compare/lint-ambiguous-parents.ts",
    args: ["--tighten"],
  },
  "parity:api:dead": { module: "api-compare/lint-dead-ports.ts" },
  "parity:api:dead:tighten": { module: "api-compare/lint-dead-ports.ts", args: ["--tighten"] },
  "parity:api:visibility": { module: "api-compare/lint-visibility.ts" },
  "parity:api:visibility:tighten": {
    module: "api-compare/lint-visibility.ts",
    args: ["--tighten"],
  },
  "parity:api:raises": { module: "api-compare/lint-raise-messages.ts" },
  "parity:api:raises:tighten": {
    module: "api-compare/lint-raise-messages.ts",
    args: ["--tighten"],
  },
  "parity:lint:counts": { module: "eslint-count.ts", heap: LINT_HEAP },
  "parity:lint:counts:ci": {
    module: "eslint-count.ts",
    args: ["--base", "HEAD^1"],
    heap: LINT_HEAP,
  },
  "parity:api:predicates": { module: "api-compare/lint-predicate-kinds.ts" },
  "parity:api:predicates:tighten": {
    module: "api-compare/lint-predicate-kinds.ts",
    args: ["--tighten"],
  },
  "parity:api:params:tighten": { module: "api-compare/lint-param-names.ts", args: ["--tighten"] },
  "parity:types:casts": { module: "cast-count.ts" },
  "parity:types:unknown": { module: "unknown-count.ts" },
  "parity:types:unknown:ci": { module: "unknown-count.ts", args: ["--base", "HEAD^1"] },
  "parity:promises": { module: "promise-count.ts", heap: LINT_HEAP },
  "parity:promises:ci": {
    module: "promise-count.ts",
    args: ["--changed", "HEAD^1"],
    heap: LINT_HEAP,
  },
  "parity:promises:tighten": { module: "promise-count.ts", args: ["--tighten"], heap: LINT_HEAP },
  "parity:ruby-compat:native": { module: "ruby-compat-native.ts" },
  "parity:ruby-compat:native-forms": { module: "ruby-compat-native-forms.ts" },
  "parity:import-cycles": { module: "import-cycles.ts" },
  "parity:import-cycles:list": { module: "import-cycles.ts", args: ["--list"] },
  "parity:import-cycles:tighten": { module: "import-cycles.ts", args: ["--tighten"] },
  "parity:bump:dry-run": { module: "bump-dry-run/dry-run.ts" },
  "parity:bump:stories": { module: "bump-dry-run/generate-stories.ts" },
  "parity:app": { module: "app-compare.ts" },
  "parity:packages": { module: "package-summary.ts" },
  "parity:stats": { module: "parity-stats.ts" },
  "parity:api:naming-shape": { module: "api-compare/lint-naming-shape.ts" },
  "parity:api:sends": { module: "send-count.ts" },
  "parity:marks": { module: "mark-raises.ts" },
  "parity:api:blocks": { module: "api-compare/lint-block-params.ts" },
  "parity:api:blocks:tighten": { module: "api-compare/lint-block-params.ts", args: ["--tighten"] },
  "parity:api:arity": { module: "api-compare/lint-arity.ts" },
  "parity:api:arity:tighten": { module: "api-compare/lint-arity.ts", args: ["--tighten"] },
  "parity:class-paths": { module: "api-compare/class-paths.ts" },
  "parity:class-paths:check": { module: "api-compare/class-paths.ts", args: ["--check"] },
  "parity:api:inlined": { module: "api-compare/lint-inlined-from.ts" },
  "parity:api:inlined:fix": { module: "api-compare/lint-inlined-from.ts", args: ["--fix"] },
  "parity:api:pins": { module: "api-compare/lint-body-pins.ts" },
  "parity:api:pins:ledger": { module: "api-compare/lint-bump-ledger.ts" },
  "parity:api:pins:pin": { module: "api-compare/body-pins.ts" },
  "parity:api:pins:all": {
    chain: [["parity:api"], ["parity:api:pins:pin", "--pin-all"]],
    env: { API_COMPARE_FORCE: "1" },
  },
  "parity:api:moves": { module: "api-compare/moves.ts" },
  "parity:skips:stories": { module: "api-compare/story-skip-conflicts.ts" },
  "parity:legacy-names": { module: "lint-legacy-script-names.ts" },
  "parity:api:conventions": { module: "conventions-doc.ts" },
  "vendor:fetch": { module: "vendor-fetch.ts", fromCwd: true },
  "parity:api:ruby-extract": { module: "api-compare/ruby-extract.ts" },
  "parity:api:deps:lint": { module: "api-compare/lint-deps.ts" },
  "parity:api:deps": {
    chain: [["vendor:fetch"], ["parity:api:ruby-extract"], ["parity:api:deps:lint"]],
  },
  "parity:test": { module: "test-compare/orchestrate.ts" },
  "parity:test:assertions": { module: "test-compare/lint-assertion-mismatches.ts" },
  "parity:test:closure": { module: "test-compare/closure-cli.ts" },
  "parity:extraction-cache:touch": { module: "extraction-cache.ts" },
  "parity:test:ruby-extract": { module: "test-compare/ruby-extract.ts" },
  "parity:test:ratchet": { module: "test-compare/package-ratchet.ts" },
  "parity:test:stubs:generate": { module: "test-compare/generate-stubs.ts" },
  "parity:test:stubs": {
    chain: [["parity:test", "--missing", "--json"], ["parity:test:stubs:generate"]],
  },
  "stats:sync": { module: "sync-stats/sync.ts" },
  "parity:pipeline:validate": {
    exec: [
      "ajv",
      "compile",
      "-s",
      "pipeline/canonical/schema.schema.json",
      "-s",
      "pipeline/canonical/query.schema.json",
      "--spec=draft2020",
    ],
    description: "compile the canonical pipeline JSON schemas with ajv",
  },
  "parity:pipeline:schema": { module: "pipeline/run.ts", args: ["--type=schema"] },
  "parity:pipeline:query": { module: "pipeline/run.ts", args: ["--type=query"] },
  "vendor:mirrors": { module: "vendor-mirrors.ts" },
  "vendor:recite": { module: "vendor-recite.ts" },
};
