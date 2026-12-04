#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const LIB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../lib");
const ROOT = path.resolve(LIB, "../../..");

const COMMANDS = {
  "parity:api": 'bash "$LIB/api-compare/run.sh"',
  "parity:changed": 'tsx "$LIB/changed.ts"',
  "parity:api:drift": 'pnpm tsx "$LIB/api-compare/drift.ts"',
  "parity:api:extra": 'pnpm tsx "$LIB/api-compare/extra-surface.ts"',
  "parity:api:privates": 'pnpm tsx "$LIB/api-compare/privates-surface.ts"',
  "parity:api:build": 'pnpm tsx "$LIB/api-compare/build.ts"',
  "parity:api:extra:gate": 'pnpm tsx "$LIB/api-compare/lint-extra-surface-ratchet.ts"',
  "parity:api:receipts": 'pnpm tsx "$LIB/api-compare/receipt-audit.ts"',
  "parity:api:receipts:gate":
    'pnpm tsx "$LIB/api-compare/receipt-audit.ts" --package activerecord --gate && pnpm tsx "$LIB/api-compare/receipt-audit.ts" --package activemodel --gate',
  "parity:api:extra:tighten": 'pnpm tsx "$LIB/api-compare/lint-extra-surface-ratchet.ts" --tighten',
  "parity:api:reasons": 'pnpm tsx "$LIB/api-compare/lint-missing-rails-call-reasons.ts"',
  "parity:api:detached": 'pnpm tsx "$LIB/api-compare/lint-detached-jsdoc-tags.ts"',
  "parity:api:calls": 'pnpm tsx "$LIB/api-compare/lint-call-mismatches.ts"',
  "parity:api:calls:report": 'pnpm tsx "$LIB/api-compare/lint-call-mismatches.ts" --report',
  "parity:api:calls:args": 'pnpm tsx "$LIB/api-compare/lint-call-args.ts"',
  "parity:api:calls:args:report": 'pnpm tsx "$LIB/api-compare/report-call-args.ts" --report',
  "parity:api:calls:ruby-compat": 'pnpm tsx "$LIB/api-compare/lint-ruby-compat-calls.ts"',
  "parity:api:calls:ruby-compat:report":
    'pnpm tsx "$LIB/api-compare/report-ruby-compat.ts" --report',
  "parity:structural-duplicates:report":
    'pnpm tsx "$LIB/api-compare/report-structural-duplicates.ts" --report',
  "parity:api:calls:args:reseed":
    'API_COMPARE_FORCE=1 pnpm parity:api --calls && pnpm tsx "$LIB/api-compare/lint-call-args.ts" --write --no-regen',
  "parity:api:calls:unreviewed": 'pnpm tsx "$LIB/api-compare/lint-call-mismatches.ts" --unreviewed',
  "parity:api:arms:report": 'pnpm tsx "$LIB/api-compare/report-arms.ts" --report',
  "parity:api:duck-types": 'pnpm tsx "$LIB/api-compare/report-duck-type-instanceof.ts"',
  "parity:api:key-reads": 'pnpm tsx "$LIB/api-compare/report-key-reads.ts"',
  "parity:api:returns": 'pnpm tsx "$LIB/api-compare/report-void-returns.ts"',
  "parity:api:exports": 'pnpm tsx "$LIB/api-compare/lint-unexported.ts"',
  "parity:api:arms:throws": 'pnpm tsx "$LIB/api-compare/lint-arm-throws.ts"',
  "parity:api:arms:throws:tighten": 'pnpm tsx "$LIB/api-compare/lint-arm-throws.ts" --tighten',
  "parity:api:calls:reseed":
    'API_COMPARE_FORCE=1 pnpm parity:api --calls && pnpm tsx "$LIB/api-compare/lint-call-mismatches.ts" --write --no-regen',
  "parity:api:calls:tighten": 'pnpm tsx "$LIB/api-compare/lint-call-mismatches.ts" --tighten',
  "parity:api:params": 'pnpm tsx "$LIB/api-compare/lint-param-names.ts"',
  "parity:api:parents": 'pnpm tsx "$LIB/api-compare/lint-ambiguous-parents.ts"',
  "parity:api:parents:tighten": 'pnpm tsx "$LIB/api-compare/lint-ambiguous-parents.ts" --tighten',
  "parity:lint:counts":
    "NODE_OPTIONS=--max-old-space-size=10240 tsx -e \"import('$LIB_URL/eslint-count.ts').then((m) => m.main()).then(console.log)\"",
  "parity:lint:counts:ci":
    "NODE_OPTIONS=--max-old-space-size=10240 tsx -e \"import('$LIB_URL/eslint-count.ts').then((m) => m.main('HEAD^1')).then(console.log)\"",
  "parity:api:predicates": 'pnpm tsx "$LIB/api-compare/lint-predicate-kinds.ts"',
  "parity:api:predicates:tighten": 'pnpm tsx "$LIB/api-compare/lint-predicate-kinds.ts" --tighten',
  "parity:api:params:tighten": 'pnpm tsx "$LIB/api-compare/lint-param-names.ts" --tighten',
  "parity:types:casts":
    "tsx -e \"import('$LIB_URL/cast-count.ts').then((m) => m.main()).then(console.log)\"",
  "parity:promises":
    "NODE_OPTIONS=--max-old-space-size=10240 tsx -e \"import('$LIB_URL/promise-count.ts').then((m) => m.main()).then(console.log)\"",
  "parity:promises:ci":
    "NODE_OPTIONS=--max-old-space-size=10240 tsx -e \"import('$LIB_URL/promise-count.ts').then((m) => m.main(['--changed', 'HEAD^1'])).then(console.log)\"",
  "parity:promises:tighten":
    "NODE_OPTIONS=--max-old-space-size=10240 tsx -e \"import('$LIB_URL/promise-count.ts').then((m) => m.main(['--tighten'])).then(console.log)\"",
  "parity:modules":
    "tsx -e \"import('$LIB_URL/module-count.ts').then((m) => m.main()).then(console.log)\"",
  "parity:modules:tighten":
    "tsx -e \"import('$LIB_URL/module-count.ts').then((m) => m.main(['--tighten'])).then(console.log)\"",
  "parity:ruby-compat:native":
    "tsx -e \"import('$LIB_URL/ruby-compat-native.ts').then((m) => m.main(process.argv.slice(1))).then(console.log)\" --",
  "parity:ruby-compat:native-forms":
    "tsx -e \"import('$LIB_URL/ruby-compat-native-forms.ts').then((m) => m.main(process.argv.slice(1))).then(console.log)\" --",
  "parity:import-cycles":
    "tsx -e \"import('$LIB_URL/import-cycles.ts').then((m) => m.main()).then(console.log)\"",
  "parity:import-cycles:list":
    "tsx -e \"import('$LIB_URL/import-cycles.ts').then((m) => m.main(['--list'])).then(console.log)\"",
  "parity:import-cycles:tighten":
    "tsx -e \"import('$LIB_URL/import-cycles.ts').then((m) => m.main(['--tighten'])).then(console.log)\"",
  "parity:bump:dry-run": 'pnpm tsx "$LIB/bump-dry-run/dry-run.ts"',
  "parity:bump:stories": 'pnpm tsx "$LIB/bump-dry-run/generate-stories.ts"',
  "parity:app": 'pnpm tsx "$LIB/app-compare/app-compare.ts"',
  "parity:packages":
    "tsx -e \"import('$LIB_URL/package-summary.ts').then((m) => m.main()).then(console.log)\"",
  "parity:api:naming-shape":
    "tsx -e \"import('$LIB_URL/api-compare/lint-naming-shape.ts').then((m) => m.main(process.argv.slice(1))).then(console.log)\" --",
  "parity:api:sends":
    "tsx -e \"import('$LIB_URL/send-count.ts').then((m) => m.main()).then(console.log)\"",
  "parity:api:blocks": 'pnpm tsx "$LIB/api-compare/lint-block-params.ts"',
  "parity:api:blocks:tighten": 'pnpm tsx "$LIB/api-compare/lint-block-params.ts" --tighten',
  "parity:class-paths": 'pnpm tsx "$LIB/api-compare/class-paths.ts"',
  "parity:class-paths:check": 'pnpm tsx "$LIB/api-compare/class-paths.ts" --check',
  "parity:api:inlined": 'pnpm tsx "$LIB/api-compare/lint-inlined-from.ts"',
  "parity:api:inlined:fix": 'pnpm tsx "$LIB/api-compare/lint-inlined-from.ts" --fix',
  "parity:api:pins": 'pnpm tsx "$LIB/api-compare/lint-body-pins.ts"',
  "parity:api:pins:ledger": 'pnpm tsx "$LIB/api-compare/lint-bump-ledger.ts"',
  "parity:api:pins:all":
    'API_COMPARE_FORCE=1 pnpm parity:api && pnpm tsx "$LIB/api-compare/body-pins.ts" --pin-all',
  "parity:api:moves": 'pnpm tsx "$LIB/api-compare/moves.ts"',
  "parity:skips:stories": 'pnpm tsx "$LIB/api-compare/story-skip-conflicts.ts"',
  "parity:legacy-names": 'pnpm tsx "$LIB/lint-legacy-script-names.ts"',
  "parity:api:conventions": 'pnpm tsx "$LIB/conventions-doc.ts"',
  "parity:api:deps":
    'pnpm vendor:fetch && LIB_PATHS_JSON=$(pnpm --silent vendor:fetch --print-lib-paths) LOCKFILE_PATH=$PWD/vendor/sources.lock.json ruby "$LIB/api-compare/extract-ruby-api.rb" && pnpm tsx "$LIB/api-compare/lint-deps.ts"',
  "parity:test": 'bash "$LIB/test-compare/run.sh"',
  "parity:test:assertions": 'pnpm tsx "$LIB/test-compare/lint-assertion-mismatches.ts"',
  "parity:test:closure": 'pnpm tsx "$LIB/test-compare/closure-cli.ts"',
  "parity:test:stubs":
    'pnpm parity:test -- --missing --json && pnpm tsx "$LIB/test-compare/generate-stubs.ts"',
  "stats:sync": 'pnpm tsx "$LIB/sync-stats/sync.ts"',
  "parity:pipeline:validate":
    'ajv compile -s "$LIB/pipeline/canonical/schema.schema.json" -s "$LIB/pipeline/canonical/query.schema.json" --spec=draft2020',
  "parity:pipeline:schema": 'pnpm tsx "$LIB/pipeline/run.ts" --type=schema',
  "parity:pipeline:query": 'pnpm tsx "$LIB/pipeline/run.ts" --type=query',
  "vendor:mirrors": 'pnpm tsx "$LIB/vendor-mirrors.ts"',
  "vendor:recite": 'pnpm tsx "$LIB/vendor-recite.ts"',
};

const [name, ...args] = process.argv.slice(2);
if (name === undefined || name === "--help" || name === "-h") {
  const gates = Object.keys(COMMANDS).map((key) => key.replace(/^parity:/, ""));
  console.log(`usage: parity <gate> [args]\n\n${gates.sort().join("\n")}`);
  process.exit(name === undefined ? 1 : 0);
}
const key = Object.hasOwn(COMMANDS, `parity:${name}`) ? `parity:${name}` : name;
if (!Object.hasOwn(COMMANDS, key)) {
  console.error(`parity: unknown gate "${name}" (run \`parity --help\` for the list)`);
  process.exit(1);
}
const quoted = args.map((a) => `'${a.replaceAll("'", "'\\''")}'`);
const result = spawnSync([COMMANDS[key], ...quoted].join(" "), {
  stdio: "inherit",
  shell: true,
  cwd: ROOT,
  env: { ...process.env, LIB, LIB_URL: pathToFileURL(LIB).href },
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
