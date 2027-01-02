import { describe, it, expect } from "vitest";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parse as parseYaml } from "yaml";
import { libPathsFromConfig, loadParityConfig, packageDir } from "../packages/parity/lib/config.js";
import { plan as changedPlan } from "../packages/parity/lib/changed.js";
import { changedScope, changesEveryPackage } from "../packages/parity/lib/promise-count.js";
import { workspaceClosures } from "../packages/parity/lib/shared-cache.js";
import {
  DB_ADAPTER_RE,
  LANES,
  LINTABLE_RE,
  LINT_ALL_RE,
  NIGHTLY,
  OPT_IN_LABELS,
  PROMISE_SHARDS,
  PACKAGE_GATES,
  UNIT_TESTS_RE,
  EXAMPLES_RE,
  gates,
  planInput,
  isAdditiveRegistration,
  plan,
} from "./ci/plan.mjs";
import { unitPackages } from "./ci/unit-packages.mjs";
import { LABELS_STEP } from "./ci/rerun-for-label.mjs";

const execFileAsync = promisify(execFile);

// Guard for the defect this file was added with: vitest.config.ts has always
// collected the tooling test suites under scripts/ into the "other" project,
// but for a long stretch no CI job invoked them — every `pnpm vitest run` in
// ci.yml passes explicit path filters, and only scripts/guides-typecheck and
// the tasks CLI suite (since moved to the tasks repo) were listed. ~40 test
// files were local-only signal, and nothing failed to tell us so.
//
// This test walks the tooling test files on disk and asserts each one is
// covered by some `pnpm vitest run` filter in ci.yml, or is on KNOWN_UNRUN
// with the story that will fix it. A new scripts/**/foo.test.ts now fails
// here until it's wired into a job.

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CANCEL_RUN = fileURLToPath(new URL("./ci/cancel-run.sh", import.meta.url));
const CI_YML = path.join(REPO_ROOT, ".github/workflows/ci.yml");

// Roots holding non-package test files. packages/ has its own walk below,
// which checks a whole package directory rather than each file.
const TOOLING_ROOTS = ["scripts", "eslint", "vendor", "packages/parity"];

// Suites that deliberately do not run in CI yet. Every entry needs a reason
// and the story that removes it — this list must shrink, never grow.
const KNOWN_UNRUN: Record<string, string> = {};

// Non-test inputs whose change must re-run a suite CI names. vendor/
// sources.test.ts asserts exact sets over SOURCES, so it rots the moment one
// of these declares or renames a source; matching the test file alone is not
// enough, because the file that drifts is the one it asserts over.
//
const GATE_INPUTS: Record<string, string[]> = {
  UNIT_TESTS_RE: [
    ".github/dependabot.yml",
    ".github/workflows/pages.yml",
    ".github/workflows/upstream-drift.yml",
    "vendor/sources.ts",
    "packages/parity/lib/vendor-fetch.ts",
    "vendor/sources.lock.json",
    "packages/parity/lib/api-compare/config.ts",
    "scripts/db-init/mysql/01-rails-user.sql",
    "packages/activerecord-cli/test/__e2e__/mysql-happy-path.test.ts",
    "packages/activerecord-cli/test/__e2e__/postgres-happy-path.test.ts",
  ],
};

const SKIP_DIRS = new Set(["node_modules", "dist", ".git"]);

/** `git grep` exits 1 for no match; anything else is a real failure. */
function noGrepMatch(err: { code?: number }): { stdout: string } {
  if (err.code === 1) return { stdout: "" };
  throw err;
}

async function collectTestFiles(dir: string, acc: string[]): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      await collectTestFiles(abs, acc);
    } else if (/\.test\.(ts|mjs)$/.test(entry.name)) {
      acc.push(path.relative(REPO_ROOT, abs));
    }
  }
  return acc;
}

/**
 * Every path filter passed to a `pnpm vitest run` in ci.yml. Vitest treats a
 * positional argument as a substring match against the test file path, so a
 * filter covers a file when the file path starts with it.
 */
function ciVitestFilters(yml: string): string[] {
  const lines = yml.split("\n");
  const filters: string[] = [];
  const indentOf = (line: string): number => line.length - line.trimStart().length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const marker = line.indexOf("vitest run");
    if (marker === -1) continue;
    // `pnpm --filter <pkg> exec vitest run <path>` runs with the package as
    // cwd, so its filters aren't repo-relative — it can't cover anything here.
    if (line.includes("--filter")) continue;
    const tokens = [
      ...line
        .slice(marker + "vitest run".length)
        .trim()
        .split(/\s+/),
    ];
    // Folded (`run: >`) blocks continue on following lines at the same indent.
    const indent = indentOf(line);
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j];
      const trimmed = next.trim();
      if (trimmed === "" || indentOf(next) !== indent) break;
      if (trimmed.startsWith("-") || /^[\w-]+:/.test(trimmed)) break;
      tokens.push(trimmed);
    }
    for (const token of tokens) {
      if (token === "" || token.startsWith("-") || token.startsWith("$")) continue;
      filters.push(token);
    }
  }
  return filters;
}

/**
 * Packages whose suite CI runs from inside the package, via
 * `pnpm --filter <name> exec vitest run`. Those filters are package-relative,
 * so {@link ciVitestFilters} skips them; the package is still covered.
 */
function ciPackageFilterDirs(yml: string): string[] {
  const dirs: string[] = [];
  for (const line of yml.split("\n")) {
    const match = line.match(/--filter\s+(?:@[\w-]+\/)?([\w.-]+)\s+exec\s+vitest\s+run/);
    if (match) dirs.push(`packages/${match[1]}`);
  }
  return dirs;
}

/** A job's block, sliced out at the next job at the same indent. */
function jobBlock(yml: string, job: string): string {
  const lines = yml.split("\n");
  const start = lines.findIndex((l) => l === `  ${job}:`);
  if (start === -1) throw new Error(`no ${job} job in ci.yml`);
  const end = lines.findIndex((l, i) => i > start && /^ {2}[\w-]+:/.test(l));
  return lines.slice(start, end === -1 ? undefined : end).join("\n");
}

/** A changed-path regex the `changes` job's gates read, by its scripts/ci/plan.mjs name. */
function gateRegex(name: string): RegExp {
  const regexes: Record<string, RegExp> = {
    DB_ADAPTER_RE,
    EXAMPLES_RE,
    LINTABLE_RE,
    LINT_ALL_RE,
    UNIT_TESTS_RE,
  };
  if (!(name in regexes)) throw new Error(`no ${name} in scripts/ci/plan.mjs`);
  return regexes[name];
}

/**
 * Gate reference for the `changes` job's `- id: filter` step.
 *
 * The step runs `node scripts/ci/plan.mjs gates`; its `gates()` holds every
 * `*_RE` this reference documents.
 *
 * Each entry is headed by the constant or arm it documents.
 *
 *
 *  base/head fallback + INFRA_RE
 *  First push to a branch has a zero-SHA base; force-push may
 *  rewrite history out from under us. In either case we can't
 *  reliably compute a diff — fall back to running the full matrix.
 *  activerecord_affected gates the AR test jobs (sqlite,
 *  postgres, mariadb). True when a cross-cutting file changed (lockfile,
 *  root tsconfig, vitest config, shared scripts, this workflow), or when
 *  scripts/ci/sql-lanes.mjs finds a changed package upstream of a SQL-lane
 *  suite (see ar_scope). Push to main / schedule / workflow_dispatch always
 *  force true.
 *  Cross-cutting paths force every per-package gate true. Anything
 *  here affects all packages: workspace topology, root tooling
 *  config, shared scripts, this workflow, composite actions.
 *  The blanket `scripts/` below also sweeps up subtrees that are NOT
 *  cross-cutting; INFRA_CARVEOUT_RE strips them back out — keep the
 *  two in sync. Every carved subtree must still be named in the gate
 *  of whichever job runs its tests, or a change confined to it runs
 *  nothing; scripts/ci-suite-coverage.test.ts enforces that pairing.
 *
 *  DB_ADAPTER_RE
 *  db_adapter_affected gates nothing on its own: it is the opt-in that
 *  runs the PG/MariaDB suites while a PR is still a draft, so a false
 *  negative costs a later signal, never coverage. `abstract/` and
 *  sql-classification.ts are in scope because that substrate breaks
 *  one backend without naming it (the latter carries the PG cursor
 *  statements in its read-only allowlist).
 *
 *  PACKAGE_GATES (laneClosure)
 *  actionpack_affected, actionview_affected, trailties_affected,
 *  rack_affected and actioncable_affected each name the suites their lanes
 *  run. A gate fires for a change to a suite, to any package a suite declares
 *  in package.json (dev and peer edges included, since they are what its tests
 *  import), or to the runtime `dependencies` closure of those. Dev and peer
 *  edges past that first hop would close the graph into one cycle, as for
 *  ar_scope. A package joins a gate by being declared, never by a ci.yml edit.
 *
 *  TRAILS_TSC_RE
 *  trails_tsc_affected gates the blocking trails-tsc-tests job and trails-tsc-coverage.
 *  Workspace consumers of @blazetrails/trails-tsc today: activerecord-cli
 *  (tsc-wrapper + type-virtualization) and scripts/guides-typecheck;
 *  Its AR consumers are scoped by the dependency graph (ar_scope).
 *
 *  AUDIT: trailties-tests / leaf-tests
 *  (RFC 0028, audit-virtualized-dx-and-leaf-gates-against-real-inputs)
 *  Both gate on plain `activerecord_affected` and so run on every
 *  AR PR. The audit asked whether their real source closure is narrower
 *  than the gate. It is not, for any of them — the gates stay as they
 *  are. What each suite actually reads:
 *
 *  - trailties-tests runs `pnpm vitest run packages/trailties`.
 *    @blazetrails/activerecord is a runtime dependency
 *    (trailties/package.json) imported by src/database.ts,
 *    src/migration-loader.ts, src/commands/db.ts
 *    and the generators — all of which have their own .test.ts. The AR
 *    edge in trailties_affected is load-bearing.
 *
 *  - leaf-tests' job-level `if` is exactly the union of its per-step
 *    `if`s, none of which reads AR.
 *
 *  DX TYPE TESTS
 *  `pnpm test:types` and `pnpm test:types:virtualized` read the declarations
 *  of every package with a type test, so they are steps of Build & Type
 *  Check, after its build, and run whenever it type-checks: a list of the
 *  packages they read would only repeat the whole graph.
 *
 *  NON-SQL JOBS READING activerecord_affected
 *  Since activerecord_affected answers "some SQL-lane suite is upstream-
 *  affected" (sql-lanes.mjs), each non-SQL job reading it picks one answer:
 *  - standalone-ar-install: activerecord-cli's own closure (ar_scope ''
 *    or naming packages/activerecord-cli). run.sh packs the workspace
 *    `dependencies` of activerecord-cli, transitively; a change to a
 *    downstream suite (lexxy, turbo) reaches none of them.
 *  - system-tests: the full graph. It runs actiontext, lexxy, turbo and
 *    activestorage system tests, all SQL-lane suites, on trailties apps.
 *  - generated-app-tests: the full graph. A generated app loads every
 *    framework package and is built by trailties' thor generators.
 *  - sqlite-mem-tests: the full graph. It runs every SQL-lane suite but
 *    the CLI on in-memory SQLite.
 *
 *  EXAMPLES_RE
 *  examples_affected gates Build & Type Check's "Examples type check"
 *  step (every examples/* app, the guides and the website playground) and
 *  wakes that job on a website-only PR, which otherwise skips it. The
 *  step reuses the job's install and build instead of a job of its own.
 *  On a PR it fires on the step's own inputs only: examples/, the guides,
 *  the playground, the checker, browser-runtime, whose published
 *  types are its source, and the compilers' source. Any other package-source change does not
 *  fire it; the nightly widens it to packages/ (EXAMPLES_DEPS_RE). The step
 *  also runs, under the plan's `examples-on-types`, when the job's
 *  parity:types:unknown:ci step finds the public types changed of a package
 *  that scripts/guides-typecheck/loaded-packages.ts says a program loads.
 *  chat_affected (CHAT_RE / CHAT_DEPS_RE) does the same for the chat jobs.
 *
 *  TSE_COMPILER_RE
 *  tse_compiler_affected gates the tse-compiler step of leaf-tests.
 *  The package has
 *  no workspace dependencies today (no activesupport import), so
 *  the gate matches the package path only.
 *
 *  UNIT_TESTS_RE
 *  unit_tests_affected gates the bundled vitest run for the small
 *  leaf packages (arel/activemodel/activesupport/i18n) and the
 *  scripts/guides-typecheck self-test. Rack is excluded here — it
 *  runs in the leaf-tests job.
 *  scripts/tasks/ and scripts/guides-typecheck/ also ride on this gate:
 *  both are carved out of the infra sweep (INFRA_CARVEOUT_RE), so this
 *  clause is what keeps their tests running on a subtree-only change.
 *  The scripts/tasks/ tests are scripts/tasks-shim.test.ts and
 *  scripts/stale-story-references.test.ts; the CLI's are in the tasks repo.
 *  packages/parity/lib/pipeline/ rides on it too: the query-runner integration tests
 *  spawn dump.ts/ar_dump.ts against the fixtures, so a change to either
 *  the runners or the fixtures has to re-run them. (Their other input,
 *  packages/activerecord/, is deliberately NOT on this gate — pulling
 *  every AR PR into the leaf-package suites costs more than it catches;
 *  the label-gated query-parity-trails job covers that direction.)
 *  NO packages/activerecord/ path feeds this gate. The two suites here
 *  that import AR — scripts/test-deps/ and packages/parity/lib/pipeline/query/node/ —
 *  are re-run by sqlite-tests (activerecord_affected) instead; see the
 *  comment there.
 *  The compare tooling's suites run in that same invocation and are
 *  ALL in INFRA_CARVEOUT_RE, so without naming them here a change
 *  confined to one of them would run none of its own tests.
 *  schema-compare/ is deliberately absent — its suite parses the real
 *  vendored schema.rb, so it runs in rails-comparison (COMPARISON_RE).
 *  eslint/ rides on it because the custom rules' own RuleTester suites
 *  are in the same invocation: without this clause a PR that only
 *  touches a rule or its test would skip the only job that runs them.
 *  eslint.config.mjs is named separately (it is not under eslint/):
 *  packages/parity/eslint/rails-private-jsdoc.config.test.mjs is a drift guard between
 *  it and packages/parity/eslint/rails-private-jsdoc.config.mjs, so an isolated change
 *  to the root config must still run the guard.
 *
 *  WEBSITE_RE
 *  website_affected gates the Website build (SvelteKit + typedoc +
 *  VitePress) and the home page hero check. On a PR it is scoped to
 *  packages/website/ and examples/homepage/ — package-source changes
 *  alone don't trigger it. To run the site build on a PR that touches
 *  package sources, apply the `website` label (or the `release` label,
 *  which always runs it). It does not run on a push to main; the nightly
 *  runs it when main since the last scheduled run touched it or any package
 *  (WEBSITE_DEPS_RE): the hero, OpenAPI and site-script checks read most
 *  of the workspace.
 *
 *  COMPARISON_RE
 *  comparison_affected gates the Rails API/Test Comparison job. That
 *  job is only meaningful when Rails-port package source, the compare
 *  tooling (scripts/{api,test,fixtures,schema}-compare/ and the Rails
 *  manifest builders), or the vendored
 *  upstream Ruby sources changed — plus cross-cutting infra (INFRA_RE)
 *  below. A scripts/tasks-only, website-only, or other tooling-only
 *  change can't move any comparison output, so it skips.
 *  packages/website/ is EXCLUDED: it's the SvelteKit docs site, never
 *  one of parity.config.ts's compared packages, so the comparison
 *  never scans it — set_gate's exclusion argument drops it before
 *  the COMPARISON_RE `^packages/` clause is applied.
 *  NOTE: packages/parity/lib/conventions.ts regenerates
 *  docs/ruby-ts-conventions.md (checked by parity:api:conventions --check in
 *  the job); the packages/parity/lib/api-compare/ clause keeps that drift check
 *  gated on. As with the package gates, infra_files (which carves out
 *  the single-consumer scripts/ subtrees) feeds the INFRA_RE half of
 *  the OR.
 *  docs/ruby-ts-conventions.md is ALSO matched directly: it's the
 *  generated artifact the conventions check guards, and the docs_only
 *  logic above (`:234`) deliberately keeps a hand-edit of it
 *  non-docs-only so the drift check still runs. Mirror that here — a
 *  PR that edits ONLY that file matches neither INFRA_RE nor the
 *  package/vendor clauses, so without this it would skip the very
 *  check the docs_only exception was built to preserve.
 *  packages/parity/eslint/rails-deprecated-methods.json is matched directly for the
 *  same reason as ruby-ts-conventions.md: it is the generated artifact
 *  the `--check-deprecated` step guards, and `eslint/` appears in
 *  neither INFRA_RE nor the package/vendor clauses. Without this, the
 *  one change shape the guard exists to catch — a commit that ONLY
 *  drops manifest entries — would skip rails-comparison entirely and
 *  never run the recompute.
 *  schema-compare/ (the Schema comparison step, ci.yml:1272) and the
 *  two Rails manifest builders + their shared mixin resolver (the
 *  privates/file-structure steps, ci.yml:1279/1293) are named
 *  explicitly: all are carved out of the infra sweep
 *  (INFRA_CARVEOUT_RE), so this clause is the only thing that still
 *  runs rails-comparison on a change confined to them.
 *
 *  elif ! files
 *  Triple-dot: diff against the merge-base of $base and $head, not
 *  against the current tip of the base branch. Using `$base $head`
 *  would also include every commit merged to main since this branch
 *  diverged, inflating the changed-files list with unrelated paths
 *  and triggering gates that shouldn't fire.
 *
 *  if echo "$files" | grep -qE '^(\.prettierrc\.json|\.prettierignore|package\.json)$'; then
 *  Prettier file list for the Prettier job. A change to Prettier's
 *  config or its version pin reformats the whole tree, so fall back
 *  to `__ALL__` (check everything) in that case — there is no other
 *  full-tree check to catch the resulting drift. Otherwise emit the
 *  changed files, excluding deletions (--diff-filter=ACMR keeps
 *  added/copied/modified/renamed) since Prettier can't format a path
 *  that no longer exists. If that diff somehow fails, fall back to
 *  `__ALL__` rather than silently skipping the check.
 *
 *  if [ -z "$files" ]; then
 *  docs_only: any line NOT under `docs/`, `examples/`, and not the
 *  top-level `README.md` or a root/package `CLAUDE.md` flips the switch. README is markdown-only
 *  and only ever runs through prettier; `examples/` are standalone
 *  apps not built, type-checked, or tested by any CI job (the root
 *  `tsc --build` doesn't reference them and they have no `test`
 *  script) — so neither needs the full matrix.
 *
 *  Exception: docs/ruby-ts-conventions.md is GENERATED from
 *  conventions.ts and guarded by `parity:api:conventions --check` in the
 *  rails-comparison job. Treat a change to it as non-docs-only so a
 *  hand-edit (ignoring the file's do-not-edit banner) still runs the
 *  drift check instead of short-circuiting to a green docs-only run.
 *
 *  case "${{ github.event_name }}" in
 *  On push to main / schedule / workflow_dispatch force every
 *  package gate true. Downstream jobs still honor docs_only, so a
 *  docs-only push to main still short-circuits the matrix.
 *
 *  ADDITIVE_CANDIDATE_RE / is_additive_registration
 *  Registering a workspace package is ADDITIVE by construction: a new
 *  `packages/<pkg>` reference appended to tsconfig.json, a new alias in a
 *  vitest config, and the lockfile entries for a package nothing imports
 *  yet. That necessarily edits three paths INFRA_RE matches, yet reaches
 *  no existing package's build or test — #7319 and #7322 each ran the
 *  whole AR adapter matrix for a diff that could not affect it. A REAL
 *  config change to those SAME paths — an edited compilerOptions, a
 *  retargeted alias, a bumped shared dependency — does reach everything,
 *  which is exactly what INFRA_RE is for. So the discriminator cannot be
 *  the path: a path-only narrowing that let a real tsconfig.json edit
 *  through would be strictly worse than over-firing. It is the SHAPE of
 *  the hunk. A removed line is never additive (a registration only
 *  appends), and for tsconfig/vitest every ADDED line has to be a
 *  registration entry rather than a setting. pnpm-lock.yaml has no
 *  comparable shape to match on, so its rule is the removal rule alone:
 *  entries only ever added cannot change how an existing package
 *  resolves. Matching files are dropped from infra_files ONLY; they stay
 *  in $files, so any gate whose own regex names them still fires.
 *
 *  infra_files
 *  Drop the single-consumer scripts/ subtrees (see
 *  INFRA_CARVEOUT_RE above) from the infra sweep so a change
 *  confined to them doesn't trip INFRA_RE's blanket `scripts/`
 *  and force every package gate true (the whole Rails matrix).
 *  Per-package gates below still see the full $files list, so
 *  each carved subtree still flips its own consuming job's gate
 *  via that gate's regex.
 *
 *  thor_only
 *  True only on a pull_request whose EVERY changed path is in the thor-only
 *  set: packages/thor/ (its call-mismatch shards and parity.config.ts
 *  included) and the vendor/thor/ tree. Any other path
 *  — INFRA_RE included — leaves it false, and it is false on every
 *  push/schedule/workflow_dispatch.
 *  Thor imports nothing outside packages/thor/, but trailties imports Thor
 *  (generators/base.ts includes Thor::Actions), so the flag narrows rather
 *  than skips:
 *  - trailties-tests runs packages/thor whole, then
 *    `vitest related` over the thor sources on the `trailties` project
 *    (related mode crawls the whole include list of the project it runs).
 *  - unit-tests runs only the guards a thor file can move:
 *    stale-story-references and closing-story-references scan packages/ for
 *    story citations; unported-files and unported-overmatch read
 *    UNPORTED_FILES (thor.ts included); lint-call-mismatches and
 *    baseline-json read the committed call-mismatch shards.
 *    unported-live-test needs vendor/, so it runs in both comparison jobs.
 *    mixin-declaration-drift and
 *    non-transactional-row-writes are not kept: they read only
 *    packages/activerecord/.
 *
 *  package_only
 *  True only on a pull_request whose EVERY changed path is under packages/
 *  (packages/parity/ and packages/app-parity/ aside), examples/ or docs/ and is not a package.json,
 *  tsconfig*.json or parity.config.ts. repo-checks then runs the `tree` suites
 *  of scripts/ci/repo-checks-suites.json instead of its whole list:
 *  - `tree`: reads a package's sources, tests, dist/ or parity registers, or
 *    checks that a path under packages/ exists, so a package change can fail it. These run on every repo-checks run.
 *  - `tool`: tests its own rule or script on fixtures. It may load every
 *    parity.config.ts, package.json or tsconfig by importing the tool, which
 *    is why a change to one of those runs the whole list.
 *  The split was taken from the files each suite opens and stats (strace), not
 *  from its name. A suite in the job that is in neither list, or in both, fails the
 *  guard below. thor_only, actioncable_only and website_only narrow further
 *  and win over package_only.
 *
 *  ar_scope (scripts/ci/sql-lanes.mjs)
 *  The SQL-lane suites are activerecord plus the packages ar-shard-queue.mts
 *  runs beside it and activerecord-cli (SUITES in sql-lanes.mjs). A suite is
 *  affected when a changed package is in its upstream: the suite, its own
 *  package.json @blazetrails deps of every kind, and from there dependencies,
 *  peerDependencies and optionalDependencies transitively. devDependencies
 *  count one hop only: they serve their own package's tests, and following
 *  them further closes the graph into one cycle (actionpack -dev-> trails-tsc
 *  -> activerecord-cli -> trailties -> activestorage). If activerecord is
 *  affected ar_scope is empty and every lane runs in full; otherwise it lists
 *  the affected suites, which each database lane runs on one shard (three when
 *  it lists more than one suite). No affected suite makes activerecord_affected false. An infra
 *  file, or a change to the gate scripts, eslint or vendor/, leaves it empty.
 *  It is empty on every non-PR event, so main, the sweeps and
 *  workflow_dispatch are full.
 *  actionpack, actionview and rack (WEB_STACK) are not upstream of
 *  activerecord: five of its test files load them, and those files
 *  (WEB_TESTS) are a suite of their own. A change to the web stack, or to a
 *  package only it reaches, puts the five paths in ar_scope beside the
 *  downstream suites, and the core shards do not run. A core run includes
 *  them. sql-lanes.test.mjs fails when another activerecord test loads the
 *  web stack. CLI_TESTS does the same for the activerecord test that loads
 *  activerecord-cli: it is in ar_scope when that suite is.
 *
 *  sqlite_only (scripts/ci/sql-lanes.mjs)
 *  True when every changed package upstream of a SQL-lane suite is
 *  ruby-compat, i18n, msgpack, tzinfo, nokogiri or html-sanitizer. postgres-tests and
 *  maria-tests skip; main runs them.
 *
 *  unit_packages (scripts/ci/unit-packages.mjs)
 *  The changed packages plus their reverse closure over package.json
 *  @blazetrails dependencies, peerDependencies and devDependencies, intersected
 *  with the unit-tests list. `none` skips the job, empty runs the whole list.
 *  An INFRA_RE match leaves it empty. The closure trusts package.json, so
 *  a test below requires every unit-tests package to declare what it imports.
 *
 *  github.event.schedule (nightly)
 *  The nightly cron exists for sqlite-mem-tests alone. `changes` reports
 *  docs_only=true for it, the switch every other gated job already honours,
 *  so it runs neither Query/Schema Parity nor the rest of the sweep. Preflight
 *  has its own `if:` for the same cron.
 *
 *  actioncable_only
 *  The same check as thor_only, over its own set: packages/actioncable/, its
 *  parity.config.ts included. vendor/ is not in it, being
 *  shared with every Rails package. The two sets are disjoint, so a diff
 *  touching both is neither and runs the full matrix. When it is true:
 *  - actioncable_affected (PACKAGE_GATES) runs leaf-tests' Action Cable step.
 *  - trailties-tests runs `vitest related` over the actioncable sources, so a
 *    trailties test that imports Action Cable is selected rather than skipped.
 *  - unit-tests keeps only the thor_only guard set, for the same reasons.
 *    The ci aggregate accepts each skip only when actioncable_only is true.
 *
 *  INFRA_CARVEOUT_RE: bench, boot-graph, package-size, papers
 *  Carved out on the last 98 merged PRs' evidence: they were the only infra
 *  path on a diff that then ran every package lane. scripts/bench/ is read by
 *  release-perf.yml alone; boot-graph/ and package-size/ run in
 *  build-and-typecheck, which no package gate guards, and their tests ride
 *  UNIT_TESTS_RE's `scripts/`; papers/ has its own papers_affected gate.
 *  scripts/boot-graph/scc-map.json is in LINT_ALL_RE because
 *  packages/parity/eslint/no-node-builtins.mjs reads it.
 *
 *  INFRA_CARVEOUT_RE: generate-*.ts
 *  The table generators, by name, write committed files; no lane runs one.
 *  scripts/generate-tzinfo-data.ts is not among them: it is tzinfo's
 *  `build:data` step, so it stays infra. Their
 *  freshness tests run in rails-comparison (COMPARISON_RE's `scripts/generate-`)
 *  and repo-checks (UNIT_TESTS_RE's `scripts/`).
 *
 *  is_additive_registration: .github/workflows/ci.yml
 *  A hunk that only adds `packages/<name>` or `scripts/**.test.ts` lines is a
 *  suite joining a job's vitest filter list, the ci.yml half of registering a
 *  package. It can change only the job it joins. Every path a registration
 *  names, in any of the four files, must also be in the diff, so the gate of
 *  the job it joins fires on the PR that registers it; otherwise the file is
 *  an infra change. vitest.config.ts admits a test path only as a package's
 *  whole-suite glob.
 *
 *  the lint lane's matrix (LANES.lint)
 *  Only `rest` lints a changed-files list, so the six path shards are in the
 *  matrix only under the `__ALL__` fallback. Each one used to bill a minute
 *  on every PR to check out nothing.
 *
 *  promise_shards, sat_lanes, comparison_scope (scripts/ci/pr-scope.sh)
 *  Pull requests only; the `changes` job's outputs read "everything" on every
 *  other event and on a release PR, so push-to-main is the backstop for each.
 *  - promise_shards is the promise-counts matrix: the shards of
 *    scripts/ci/promise-shards.json holding a package promise-count.ts's
 *    `--changed` would measure. The others installed and measured nothing. A
 *    push to main runs every shard over every package, most of them served
 *    from the counts the last push saved.
 *  - sat_lanes names the satellite lanes a diff reaches: Active Storage's
 *    cloud and S3 jobs, Action Cable's Redis and PostgreSQL jobs and the
 *    playground's second (no regex modifier groups) pass. Each runs when its
 *    own package or a workspace package its package.json names (dependencies,
 *    peerDependencies, devDependencies) changed, read from package.json at
 *    run time, and ANDs with the job's existing gate. A second package whose
 *    tests a lane's job runs (rack-attack's store tests in the Redis job) is
 *    a second row for that lane. Lockfile, workspace,
 *    root package.json and .github/ changes reach all. The standalone
 *    install and generated-app smoke pack their whole closure, so they are
 *    not narrowed.
 *  - comparison_scope lists the packages rails-comparison-scoped compares
 *    with `parity comparison`, each gate scoped (`--package`,
 *    packages/parity/lib/api-compare/scope.ts) unless it reads no artifact;
 *    rails-comparison runs when it is empty. It is empty when the diff holds
 *    a COMPARISON_FULL_PKGS package (one other packages call into, or one
 *    owning a gate in SCOPED_COMPARISON_SKIPS), vendor/, a parity.config.ts
 *    or an infra path, or more than six packages. The scoped job maps each
 *    package to the units parity:changed's `plan` returns for it, so a
 *    re-keyed package (stimulus is stimulus-rails) compares under its unit
 *    names. The ratchet reseed-drift step is whole-surface only: `lint-call-mismatches.ts --write` refuses a
 *    `--package` artifact, and the scoped ratchet already reds a new row, a
 *    stale row and mark slack for the package. The naming-shape gate reads
 *    every package's pairing, so the scoped job restores (or extracts) the
 *    whole rails-api.json before it. A cross-package effect of a scoped diff
 *    surfaces on main, as it does for `pnpm parity:changed`. The vendor cache
 *    is restore-only there, so the scoped job never saves under the key
 *    rails-comparison shares.
 *
 *  case "${{ github.event_name }}" in
 *  Website label opt-in. The Website job otherwise gates only on
 *  packages/website/ paths, so PRs that need a site preview (or
 *  release PRs that must build the production site) can apply the
 *  `website` or `release` label to force the job on.
 *
 *  case "${{ github.event_name }}" in
 *  Per-adapter parity gates. Each suite is expensive (~15-20 CI
 *  minutes across 7 jobs), so plain PRs skip all parity. Run on:
 *  - push to main / schedule / workflow_dispatch → all adapters
 *  - PRs carrying a per-adapter label → only that adapter
 *  `any(.[]; ...)` guards against the `.[].name == "..."` bug where
 *  jq -e bases exit status on the last element of a stream.
 */

type GateOpts = { cwd?: string; base?: string; head?: string };

/** The SQL-lane suites trailties reaches at runtime, and so the scope of anything it carries. */
const TRAILTIES_SUITES = [
  "aasm",
  "actionmailbox",
  "actiontext",
  "activerecord-cli",
  "activestorage",
  "devise",
  "devise-invitable",
  "devise-passwordless",
  "devise-security",
  "devise-two-factor",
  "devise-webauthn",
  "geared-pagination",
  "kaminari",
  "lexxy",
  "pagy",
  "paper-trail",
  "solid-cable",
  "solid-cache",
  "solid-queue",
  "state-machines-audit-trail",
  "strong-migrations",
  "turbo",
]
  .map((p) => `packages/${p}`)
  .concat(
    "packages/activerecord/test/cases/models-dump.trails.test.ts",
    "packages/flipper/test/flipper/adapters/active-record-spec.test.ts",
  )
  .sort()
  .join(" ");

/**
 * The whole-surface comparison scripts `parity comparison --package` does not
 * run, each with why a diff confined to a scoped package (any package outside
 * COMPARISON_FULL_PKGS in scripts/ci/pr-scope.sh) cannot move its answer. The population
 * premises are asserted by packages/parity/test/api-compare/scope.test.ts: param-name-mark's
 * GATED_PACKAGES (which the block-param ratchet gates by too), and the
 * dependency rules. The receipt-audit package and the
 * method-order and test-name lint paths, which ci.yml states, are asserted by
 * the test that reads this table.
 */
const SCOPED_COMPARISON_SKIPS: Record<string, string> = {
  "packages/parity/lib/eslint-cache.ts":
    "wraps the full lane's ESLint gates; the scoped lane lints one package's src with eslint directly",
  "packages/parity/lib/api-compare/lint-deps.ts": "no dependency rule names a scoped package",
  "packages/parity/lib/api-compare/lint-bump-ledger.ts":
    "reads the ledger against the whole surface and the PR's git history",
  "packages/parity/lib/api-compare/build-rails-file-structure-manifest.ts":
    "method order: arel and activemodel only",
  "scripts/build-rails-test-names-manifest.ts": "test names: no scoped package path is enrolled",
  "packages/parity/lib/conventions-doc.ts": "generated from conventions.ts",
  "packages/parity/lib/api-compare/lint-naming-shape.ts":
    "reads every package's pairing; the scoped job runs it in its own step",
  "scripts/test-deps/rails-test-deps.ts": "reads packages/activerecord only",
  "scripts/test-deps/build-fixture-baseline.ts": "reads packages/activerecord only",
  "packages/parity/lib/test-compare/closure-cli.ts": "reads vendored activesupport tests only",
  "scripts/fixtures-compare/compare.ts": "reads activerecord fixtures and models only",
  "scripts/schema-compare/compare.ts": "reads the activerecord test schema only",
};

/**
 * The `changes` job's gate outputs for a newline-separated changed-file list on
 * a pull_request, through scripts/ci/plan.mjs `gates()`. With `opts`, an
 * additive-registration candidate is judged by its hunk in that repo's
 * `base...head` diff; without, by an empty hunk, as the job sees a file the
 * diff does not touch.
 */
async function gateRunner(
  packageGates: Record<string, string[]> = PACKAGE_GATES,
): Promise<(file: string, opts?: GateOpts) => Promise<Record<string, string>>> {
  return async (file, opts = {}) => {
    const files = file.split("\n").filter(Boolean);
    const bodies = new Map<string, string>();
    for (const f of files) {
      if (!opts.cwd) {
        bodies.set(f, "");
        continue;
      }
      const { stdout } = await execFileAsync(
        "git",
        ["diff", "--unified=0", `${opts.base}...${opts.head}`, "--", f],
        { cwd: opts.cwd },
      );
      bodies.set(f, stdout);
    }
    return gates({
      files,
      event: "pull_request",
      packageGates,
      additive: (f: string) => isAdditiveRegistration(f, bodies.get(f) ?? "", files),
    });
  };
}

/**
 * Does `filter` name `dir` itself, or an ancestor directory of it?
 *
 * A bare `dir.startsWith(filter)` is a STRING prefix, not a path prefix, so it
 * reads the `packages/rack` filter as covering `packages/rack-session` — a
 * package whose name extends another's gets its coverage for free from a job
 * that never runs one of its tests. Match on the path boundary instead.
 */
function filterCoversDir(filter: string, dir: string): boolean {
  const f = filter.replace(/\/+$/, "");
  return f === dir || dir.startsWith(`${f}/`);
}

/**
 * Gate names an `if:` expression reads out of the `changes` job, as one OR
 * group. A non-string `if:` names none — a bare `false` is handled by
 * `isDeadIf` instead, which drops the job outright. A `!=` comparison
 * (`docs_only`, `thor_only`) is dropped: it is a negative condition, and a
 * package's own test file is neither docs-only nor thor-only.
 */
function gateNames(ifText: unknown): string[] {
  if (typeof ifText !== "string") return [];
  const planned = plannedLane(ifText);
  if (planned) return LANES[planned].gate ? [LANES[planned].gate] : [];
  return [...ifText.matchAll(/needs\.changes\.outputs\.(\w+)\s*==\s*'true'/g)].map((m) => m[1]);
}

/**
 * Every `pnpm vitest run` filter in ci.yml paired with the gate groups that
 * have to fire for the step holding it to execute: the enclosing job's `if:`
 * and the step's own. Each group is an OR set; all groups must be satisfied,
 * which is how Actions evaluates a step's reachability.
 *
 * Jobs and steps come out of `parseYaml`, not an indentation scan — the file
 * already parses the workflow that way for the `if:`-linearity check below,
 * and a second hand-rolled block parser would silently mis-read a reformatted
 * ci.yml with no test needing to change to notice.
 */
/**
 * Is this `if:` the literal `false` — a job or step parked as permanently
 * disabled? `gateNames` answers `[]` for it, which the coverage check would
 * otherwise read as "unconditioned, so it always runs" and credit its filters
 * to every package they name. A dead job covers nothing.
 */
function isDeadIf(ifText: unknown): boolean {
  if (typeof ifText === "string" && LANES[plannedLane(ifText) ?? ""]?.disabled) return true;
  return ifText === false || (typeof ifText === "string" && ifText.trim() === "false");
}

/** The scripts/ci/plan.mjs lane a job's `if:` reads, if it reads one. */
function plannedLane(ifText: string): string | undefined {
  return ifText.match(/^fromJSON\(needs\.plan\.outputs\.lanes\)\['([a-z0-9-]+)'\]\.run$/)?.[1];
}

/**
 * Every plan reference in an `if:`: `['<job>'].run` and `['<job>'].steps.<name>`
 * (or `.steps['<name>']`). Each must be true for the job or step to run; any
 * other term (`!cancelled()`, `matrix.shard == 1`) is read as satisfiable.
 */
function planRefs(ifText: unknown): { job: string; step?: string }[] {
  if (typeof ifText !== "string") return [];
  return [
    ...ifText.matchAll(
      /fromJSON\(needs\.plan\.outputs\.lanes\)\['([a-z0-9-]+)'\]\.(?:run\b|steps(?:\.([\w-]+)|\['([\w-]+)'\]))/g,
    ),
  ].map((m) => ({ job: m[1], step: m[2] ?? m[3] }));
}

type CiFilter = { filter: string; refs: { job: string; step?: string }[] };

function ciFiltersWithGates(yml: string): CiFilter[] {
  const wf = parseYaml(yml) as {
    jobs: Record<string, { if?: string; steps?: { if?: string; run?: string }[] }>;
  };
  const out: CiFilter[] = [];
  for (const job of Object.values(wf.jobs)) {
    if (isDeadIf(job.if)) continue;
    for (const step of job.steps ?? []) {
      if (typeof step.run !== "string" || isDeadIf(step.if)) continue;
      const refs = [...planRefs(job.if), ...planRefs(step.if)];
      for (const filter of [...ciVitestFilters(step.run), ...ciPackageFilterDirs(step.run)]) {
        out.push({ filter, refs });
      }
    }
  }
  return out;
}

/**
 * The plans a ready pull_request and the weekly sweep get for a probe's gate
 * outputs (the sweep starts the second-pass SQL lanes), with the
 * narrowing outputs (`unit_packages`, `ar_scope`, `*_only`) un-narrowed: they
 * say which of a lane's suites a diff confined to one package needs, and a
 * package's own test file is the case they exist to keep.
 */
function plansFor(fired: Record<string, string>): ReturnType<typeof plan>["lanes"][] {
  const changes = {
    ...fired,
    unit_packages: "",
    ar_scope: "",
    sqlite_only: "false",
    thor_only: "false",
    actioncable_only: "false",
    website_only: "false",
    sat_lanes: "activestorage actioncable compat",
    promise_shards: "[]",
  };
  return [
    plan({ event: "pull_request", draft: false, changes }).lanes,
    plan({ event: "schedule", schedule: "0 6 * * 1", changes }).lanes,
  ];
}

/** Does every plan reference a filter sits behind run under these lanes? */
function filterLive(f: CiFilter, lanes: ReturnType<typeof plan>["lanes"]): boolean {
  return f.refs.every(({ job, step }) =>
    step === undefined ? lanes[job]?.run === true : lanes[job]?.steps?.[step] === true,
  );
}

/**
 * The package half of the coverage guard, as a function of a ci.yml and a
 * package-directory list so the regression test can drive it over a synthetic
 * workflow instead of only over the real one.
 *
 * `ungated` holds a package whose every covering filter sits in a job or step
 * the plan does not run for the package's own paths — the filter is dead
 * exactly when the package it points at is the thing that changed.
 */
async function packageCoverage(
  yml: string,
  dirs: string[],
  packageGates: Record<string, string[]> = PACKAGE_GATES,
): Promise<{ uncovered: string[]; ungated: string[] }> {
  const filters = ciFiltersWithGates(yml);
  const runGate = await gateRunner(packageGates);
  const uncovered: string[] = [];
  const ungated: string[] = [];
  for (const dir of dirs) {
    const covering = filters.filter((f) => filterCoversDir(f.filter, dir));
    if (covering.length === 0) {
      uncovered.push(dir);
      continue;
    }
    const plans = plansFor(await runGate(`${dir}/src/probe.test.ts`));
    if (!covering.some((f) => plans.some((lanes) => filterLive(f, lanes)))) ungated.push(dir);
  }
  return { uncovered, ungated };
}

/** Package directories that hold at least one test file. */
async function testedPackageDirs(): Promise<string[]> {
  const packagesDir = path.join(REPO_ROOT, "packages");
  const entries = await readdir(packagesDir, { withFileTypes: true });
  const dirs: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue;
    const files = await collectTestFiles(path.join(packagesDir, entry.name), []);
    if (files.length === 0) continue;
    dirs.push(`packages/${entry.name}`);
  }
  return dirs;
}

describe("CI runs every tooling test suite", () => {
  it("covers each scripts/eslint/vendor test file with a ci.yml vitest filter", async () => {
    const yml = await readFile(CI_YML, "utf8");
    const filters = ciVitestFilters(yml);
    expect(filters.length).toBeGreaterThan(0);

    const files: string[] = [];
    for (const root of TOOLING_ROOTS) {
      await collectTestFiles(path.join(REPO_ROOT, root), files);
    }
    // Sanity: the walk must actually find the suites this guard exists for.
    expect(files.length).toBeGreaterThan(30);

    const uncovered = files
      .map((f) => f.split(path.sep).join("/"))
      .filter((f) => !(f in KNOWN_UNRUN))
      .filter((f) => !filters.some((filter) => f.startsWith(filter)));
    expect(uncovered).toEqual([]);
  });

  // The package half of the same defect: packages/date held 13 files and 362
  // tests that no ci.yml job ran — the change filters named the package, so a
  // date change woke the Unit Tests job, which then ran no date test.
  it(
    "covers each package test suite with a ci.yml vitest filter",
    { timeout: 60_000 },
    async () => {
      const yml = await readFile(CI_YML, "utf8");
      const { uncovered } = await packageCoverage(yml, await testedPackageDirs());
      expect(uncovered).toEqual([]);
    },
  );

  // The companion the package half was missing, mirroring the unit-tests one
  // below: a filter only runs when the gate of the job holding it fires, so a
  // package filtered by a job its own paths cannot wake is not covered at all.
  // packages/rack-session was exactly that — RACK_PKGS_RE never matched it, so
  // leaf-tests was skipped on a rack-session-only PR.
  it(
    "matches each package filter against the gate of the job that runs it",
    { timeout: 60_000 },
    async () => {
      const yml = await readFile(CI_YML, "utf8");
      const { ungated } = await packageCoverage(yml, await testedPackageDirs());
      expect(ungated).toEqual([]);
    },
  );

  // Regression proof for both halves at once, over a synthetic ci.yml: with
  // packages/rack-session unregistered (the state this story was filed from),
  // the guard must report it. The string-prefix bug hid the gate bug — the
  // packages/rack filter "covered" packages/rack-session for free — so assert
  // the uncovered arm here and the gated arm against the repaired workflow.
  it(
    "reports a package a prefix-named sibling's filter appears to cover",
    { timeout: 60_000 },
    async () => {
      const yml = await readFile(CI_YML, "utf8");
      const dirs = ["packages/rack", "packages/rack-proxy"];

      const full =
        "run: pnpm vitest run packages/rack packages/rack-attack packages/rack-contrib packages/rack-cors packages/rack-protection packages/rack-proxy packages/rack-session packages/rack-test packages/rack-timeout packages/rackup packages/rack-cache packages/warden packages/dalli\n";
      const short =
        "run: pnpm vitest run packages/rack packages/rack-attack packages/rack-cors packages/rack-protection\n";
      const broken = yml.replace(full, short);
      const unregistered = {
        ...PACKAGE_GATES,
        rack_affected: PACKAGE_GATES.rack_affected.filter((p) => p !== "rack-proxy"),
      };
      expect(broken).not.toEqual(yml);
      expect((await packageCoverage(broken, dirs, unregistered)).uncovered).toEqual([
        "packages/rack-proxy",
      ]);

      const halfFixed = await packageCoverage(yml, dirs, unregistered);
      expect(halfFixed.uncovered).toEqual([]);
      expect(halfFixed.ungated).toEqual(["packages/rack-proxy"]);

      expect(await packageCoverage(yml, dirs)).toEqual({ uncovered: [], ungated: [] });
    },
  );

  // The infra sweep fires on `pnpm-lock.yaml`, the root `tsconfig.json` and
  // `vitest*.config.ts` because a change to any of them CAN affect everything.
  // Registering a workspace package edits all three and affects nothing, so the
  // narrowing keys on the SHAPE of the hunk. Both directions are pinned over
  // synthetic diffs in a throwaway repo — the second is the one that matters:
  // without it, a real `compilerOptions` edit would slip through silently.
  const TSCONFIG_BEFORE = [
    "{",
    '  "compilerOptions": { "strict": true },',
    '  "references": [',
    '    { "path": "packages/rack" },',
    '    { "path": "packages/actionpack" }',
    "  ]",
    "}",
    "",
  ].join("\n");
  const VITEST_BEFORE = [
    "const alias = {",
    '  "@blazetrails/rack": "packages/rack/lib/index.ts",',
    "};",
    "",
  ].join("\n");
  const INFRA_FILES = ["pnpm-lock.yaml", "tsconfig.json", "vitest.config.ts"];
  const CI_YML_BEFORE = [
    "jobs:",
    "  unit-tests:",
    "    steps:",
    "      - run: >",
    "          pnpm vitest run",
    "          packages/rack",
    "          scripts/strip-asany.test.ts",
    "",
  ].join("\n");

  /** A two-commit repo whose diff is exactly `after`, ready for the gate. */
  async function diffRepo(after: Record<string, string>): Promise<GateOpts> {
    const cwd = await mkdtemp(path.join(tmpdir(), "ci-gate-"));
    const before: Record<string, string> = {
      "pnpm-lock.yaml": "packages:\n  packages/rack: {}\n",
      "tsconfig.json": TSCONFIG_BEFORE,
      "vitest.config.ts": VITEST_BEFORE,
      ".github/workflows/ci.yml": CI_YML_BEFORE,
    };
    await mkdir(path.join(cwd, ".github/workflows"), { recursive: true });
    const git = (...args: string[]) => execFileAsync("git", args, { cwd });
    await git("init", "-q", "-b", "main");
    await git("config", "user.email", "gate@example.com");
    await git("config", "user.name", "gate");
    for (const [name, body] of Object.entries(before)) await writeFile(path.join(cwd, name), body);
    await git("add", "-A");
    await git("commit", "-qm", "before");
    const { stdout: base } = await git("rev-parse", "HEAD");
    for (const [name, body] of Object.entries(after)) await writeFile(path.join(cwd, name), body);
    await git("add", "-A");
    await git("commit", "-qm", "after");
    const { stdout: head } = await git("rev-parse", "HEAD");
    return { cwd, base: base.trim(), head: head.trim() };
  }

  it("does not sweep an additive workspace-package registration into the infra gate", async () => {
    const runGate = await gateRunner();
    const registration = await diffRepo({
      "pnpm-lock.yaml": "packages:\n  packages/rack: {}\n  packages/rack-proxy: {}\n",
      "tsconfig.json": TSCONFIG_BEFORE.replace(
        '    { "path": "packages/rack" },',
        '    { "path": "packages/rack" },\n    { "path": "packages/rack-proxy" },',
      ),
      "vitest.config.ts": VITEST_BEFORE.replace(
        '  "@blazetrails/rack": ',
        '  "@blazetrails/rack-proxy/": "packages/rack-proxy/lib/",\n  "@blazetrails/rack": ',
      ),
    });
    const fired = await runGate(
      [...INFRA_FILES, "packages/rack-proxy/package.json"].join("\n"),
      registration,
    );
    expect(fired.rack_affected).toBe("true");
    expect(fired.actionview_affected).toBe("false");
    const alone = await runGate(INFRA_FILES.join("\n"), registration);
    expect(alone.activerecord_affected).toBe("true");
    expect(fired.db_adapter_affected).toBe("false");
    expect(fired.tse_compiler_affected).toBe("false");
  });

  it("reads a test-project reference and a regex alias as a registration too", async () => {
    const runGate = await gateRunner();
    const fired = await runGate(
      [...INFRA_FILES, "packages/rack-proxy/package.json"].join("\n"),
      await diffRepo({
        "pnpm-lock.yaml": "packages:\n  packages/rack: {}\n  packages/rack-proxy: {}\n",
        "tsconfig.json": TSCONFIG_BEFORE.replace(
          '    { "path": "packages/rack" },',
          '    { "path": "packages/rack" },\n    { "path": "packages/rack-proxy/tsconfig.test.json" },',
        ),
        "vitest.config.ts": VITEST_BEFORE.replace(
          '  "@blazetrails/rack": ',
          [
            '  "@blazetrails/rack-proxy/store": path.resolve(',
            "    __dirname,",
            '    "packages/rack-proxy/lib/store.ts",',
            "  ),",
            "  {",
            "    find: /^@blazetrails\\/rack-proxy$/,",
            '    replacement: path.resolve(__dirname, "packages/rack-proxy/lib/index.ts"),',
            "  },",
            '  "packages/rack-proxy/test/**/*.test.ts",',
            '  "@blazetrails/rack": ',
          ].join("\n"),
        ),
      }),
    );
    expect(fired.actionview_affected).toBe("false");

    const excluded = await runGate(
      "vitest.config.ts\npackages/rack-proxy/package.json",
      await diffRepo({
        "vitest.config.ts": `${VITEST_BEFORE}  "packages/rack-proxy/test/store.test.ts",\n`,
      }),
    );
    expect(excluded.actionview_affected).toBe("true");
  });

  it("does not sweep a vitest path filter added to ci.yml into the infra gate", async () => {
    const runGate = await gateRunner();
    const files = ".github/workflows/ci.yml\npackages/rack-proxy/lib/index.ts";
    const registration = CI_YML_BEFORE.replace(
      "          packages/rack\n",
      "          packages/rack\n          packages/rack-proxy\n",
    );
    const alone = await runGate(
      ".github/workflows/ci.yml",
      await diffRepo({ ".github/workflows/ci.yml": registration }),
    );
    expect(alone.activerecord_affected).toBe("true");
    const added = await runGate(
      files,
      await diffRepo({ ".github/workflows/ci.yml": registration }),
    );
    const suite = await runGate(
      `${files}\nscripts/papers/cli.test.ts`,
      await diffRepo({
        ".github/workflows/ci.yml": registration.replace(
          "          scripts/strip-asany.test.ts\n",
          "          scripts/strip-asany.test.ts\n          scripts/papers/cli.test.ts\n",
        ),
      }),
    );
    expect(suite.actionview_affected).toBe("false");
    expect(added.rack_affected).toBe("true");
    expect(added.actionview_affected).toBe("false");

    for (const after of [
      CI_YML_BEFORE.replace("packages/rack\n", "packages/rack-proxy\n"),
      CI_YML_BEFORE.replace("pnpm vitest run\n", "pnpm vitest run\n          --bail=1\n"),
      `${CI_YML_BEFORE}  other:\n    runs-on: ubuntu-24.04\n`,
    ]) {
      const edited = await runGate(files, await diffRepo({ ".github/workflows/ci.yml": after }));
      expect(edited.activerecord_affected, after).toBe("true");
      expect(edited.actionview_affected, after).toBe("true");
    }
  });

  it("sweeps a real config edit to the same files into the infra gate", async () => {
    const runGate = await gateRunner();
    const fired = await runGate(
      INFRA_FILES.join("\n"),
      await diffRepo({
        "tsconfig.json": TSCONFIG_BEFORE.replace('"strict": true', '"strict": false'),
      }),
    );
    expect(fired.activerecord_affected).toBe("true");
  });

  // A job parked at `if: false` runs nothing, so its filters cover nothing.
  // `gateNames` reads a bare `false` as "names no gate", which the coverage
  // check would otherwise credit as unconditioned — the reporting-only
  // `coverage:` job was the sole "cover" for did-you-mean, nokogiri,
  // html-sanitizer and globalid that way.
  it("credits no coverage to a job parked at if: false", async () => {
    const yml = await readFile(CI_YML, "utf8");
    const live = ciFiltersWithGates(yml).map((f) => f.filter);
    const wf = parseYaml(yml) as { jobs: Record<string, { if?: unknown }> };
    expect(isDeadIf(wf.jobs.coverage.if)).toBe(true);
    expect(live).not.toContain("--coverage");

    const revived = yml.replace(
      "  coverage:\n    name: Coverage (reporting-only)\n    needs: changes\n    if: false\n",
      "  coverage:\n    name: Coverage (reporting-only)\n    needs: changes\n",
    );
    expect(revived).not.toEqual(yml);
    expect(ciFiltersWithGates(revived).map((f) => f.filter)).toContain("packages/i18n");
  });

  // A path filter in a gated job only runs when the gate fires. unit-tests is
  // gated on `unit_tests_affected`, which the changes job computes from
  // UNIT_TESTS_RE — so a filter naming a tree the regex does not match is
  // dead for any PR confined to that tree: the suite it points at is skipped
  // exactly when it is the thing that changed.
  it("matches every unit-tests filter against the gate that runs the job", async () => {
    const yml = await readFile(CI_YML, "utf8");
    const gate = gateRegex("UNIT_TESTS_RE");

    const filters = ciVitestFilters(
      jobBlock(yml, "unit-tests") + "\n" + jobBlock(yml, "repo-checks"),
    );
    expect(filters.length).toBeGreaterThan(5);

    // A filter is a path prefix, so probe it with a file that lives under it.
    const ungated = filters.filter(
      (f) => !gate.test(f.endsWith(".ts") ? f : `${f.replace(/\/?$/, "/")}probe.test.ts`),
    );
    expect(ungated).toEqual([]);
  });

  it("matches each gate against the non-test inputs its suites assert over", async () => {
    const unmatched: string[] = [];
    for (const [name, inputs] of Object.entries(GATE_INPUTS)) {
      const gate = gateRegex(name);
      unmatched.push(...inputs.filter((input) => !gate.test(input)));
    }
    expect(unmatched).toEqual([]);
  });

  // db_adapter_affected is the draft opt-IN for postgres-tests/maria-tests.
  // Under-firing only delays the PG/MySQL signal to the ready-for-review run,
  // but over-firing hands back the saving the deferral exists to capture, so
  // both directions are pinned.
  it(
    "fires db_adapter_affected for PG/MySQL adapter paths and not for backend-neutral ones",
    { timeout: 60_000 },
    async () => {
      const runGate = await gateRunner();

      const runs = [
        "packages/activerecord/lib/connection-adapters/postgresql-adapter.ts",
        "packages/activerecord/lib/connection-adapters/postgresql/column.ts",
        "packages/activerecord/lib/connection-adapters/mysql2-adapter.ts",
        "packages/activerecord/lib/connection-adapters/mysql/quoting.ts",
        "packages/activerecord/lib/connection-adapters/abstract-mysql-adapter.ts",
        "packages/activerecord/test/cases/adapters/postgresql/range.test.ts",
        // Shared substrate: breaks one backend without naming it.
        "packages/activerecord/lib/connection-adapters/abstract/quoting.ts",
        "packages/activerecord/lib/connection-adapters/abstract-adapter.ts",
        "packages/activerecord/lib/connection-adapters/sql-classification.ts",
        "packages/arel/lib/visitors/postgresql.ts",
        "packages/arel/lib/visitors/mysql.ts",
        "packages/mysql2/lib/error.ts",
        "packages/pg/lib/result.ts",
        "packages/activerecord-cli/test/__e2e__/postgres-happy-path.test.ts",
      ];
      const skips = [
        "packages/activerecord/lib/relation.ts",
        "packages/activerecord/lib/associations.ts",
        "packages/activerecord/test/cases/base.test.ts",
        "packages/activerecord/lib/connection-adapters/sqlite3-adapter.ts",
        "packages/activerecord/test/cases/adapters/sqlite3/test-helper.ts",
        "packages/arel/lib/visitors/to-sql.ts",
      ];
      const fired = await Promise.all([...runs, ...skips].map((f) => runGate(f)));
      const outcome = Object.fromEntries(
        [...runs, ...skips].map((f, i) => [f, fired[i].db_adapter_affected]),
      );
      expect(runs.filter((f) => outcome[f] !== "true")).toEqual([]);
      expect(skips.filter((f) => outcome[f] !== "false")).toEqual([]);

      // Anchor probe. Every path above starts at position 0, so none of them can
      // catch an alternation whose `^` covers only its first branch — the shape
      // a later edit to this regex is most likely to introduce.
      const gate = gateRegex("DB_ADAPTER_RE");
      expect(runs.filter((f) => gate.test(`vendor/${f}`))).toEqual([]);
    },
  );

  it("keeps the db adapter draft deferral for a ci.yml-only diff", async () => {
    const runGate = await gateRunner();
    const ciOnly = await runGate(".github/workflows/ci.yml");
    expect(ciOnly.db_adapter_affected).toBe("false");
    expect(ciOnly.activerecord_affected).toBe("true");
    const withAction = await runGate(
      ".github/workflows/ci.yml\n.github/actions/setup-pnpm/action.yml",
    );
    expect(withAction.db_adapter_affected).toBe("true");
  });

  it("gate-trace.sh reports what the filter step's gate block sets", async () => {
    const file = "packages/thor/lib/thor.ts";
    const runGate = await gateRunner();
    const { stdout } = await execFileAsync(
      "bash",
      [path.join(REPO_ROOT, "scripts/ci/gate-trace.sh"), file],
      { env: { ...process.env, GATE_TRACE_BASE: "HEAD" } },
    );
    const traced = Object.fromEntries(
      stdout
        .split("\n")
        .filter(Boolean)
        .map((l) => l.split("=") as [string, string]),
    );
    const { plan_input: planInput, diff_base: _base, ...gateOutputs } = traced;
    expect(gateOutputs).toEqual(await runGate(file));
    expect(JSON.parse(planInput).thor_only).toBe("true");
    expect(traced.thor_only).toBe("true");
    expect(traced.db_adapter_affected).toBe("false");
  });

  it("pr-lanes.sh passes its self-test", async () => {
    const { stdout } = await execFileAsync("bash", [
      path.join(REPO_ROOT, "scripts/ci/pr-lanes.sh"),
      "--self-test",
    ]);
    expect(stdout).toContain("ok");
  });

  it(
    "fires only unit_tests_affected and its dependents' gates for i18n-only changes",
    { timeout: 60_000 },
    async () => {
      const runGate = await gateRunner();

      const paths = [
        "packages/i18n/lib/config.ts",
        "packages/i18n/lib/exceptions.ts",
        "packages/i18n/lib/i18n.ts",
        "packages/i18n/lib/interpolate/ruby.ts",
      ];
      const unrelatedGates = [
        "db_adapter_affected",
        "trails_tsc_affected",
        "tse_compiler_affected",
        "website_affected",
      ];

      const fired = await Promise.all(paths.map((f) => runGate(f)));
      const ungated = paths.filter((_f, i) => fired[i].unit_tests_affected !== "true");
      expect(ungated).toEqual([]);

      const fannedOut = paths.flatMap((f, i) =>
        unrelatedGates
          .filter((gate) => fired[i][gate] !== "false")
          .map((gate) => `${f} -> ${gate}`),
      );
      expect(fannedOut).toEqual([]);
      expect(fired.every((f) => f.sqlite_only === "true")).toBe(true);
      expect(fired.every((f) => f.actionview_affected === "true")).toBe(true);

      // Anchor probe: every path above starts at position 0, so none of them can
      // catch an alternation whose `^` covers only its first branch.
      const unitGate = gateRegex("UNIT_TESTS_RE");
      expect(paths.filter((f) => unitGate.test(`vendor/${f}`))).toEqual([]);
    },
  );

  it("runs the guides typecheck for a guide-only or checker-only PR", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const job = wf.jobs["build-and-typecheck"];
    const step = job.steps.find((s: { name?: string }) => s.name === "Examples type check");
    expect(step.if).toContain("['build-and-typecheck'].steps.examples");
    expect(step.if).toContain(
      "['build-and-typecheck'].steps['examples-on-types'] && steps.loaded.outputs.changed == 'true'",
    );
    expect(step.run).toBe("pnpm examples:typecheck");
    const types = job.steps.find((s: { id?: string }) => s.id === "types");
    expect(types.run).toBe('pnpm parity:types:unknown:ci --types-changed "$GITHUB_OUTPUT"');
    const loaded = job.steps.find((s: { id?: string }) => s.id === "loaded");
    expect(loaded.env.PACKAGES).toBe("${{ steps.types.outputs.packages }}");
    expect(loaded.run).toContain("scripts/guides-typecheck/loaded-packages.ts");
    expect(job.steps.indexOf(types)).toBeLessThan(job.steps.indexOf(loaded));
    expect(job.steps.indexOf(loaded)).toBeLessThan(job.steps.indexOf(step));
    expect(wf.jobs["examples-typecheck"]).toBeUndefined();
    const examples = gateRegex("EXAMPLES_RE");
    for (const path of [
      "packages/website/docs/guides/active-record-basics.md",
      "packages/website/playground/main.ts",
      "scripts/guides-typecheck/check.ts",
      "scripts/examples-typecheck.sh",
    ]) {
      expect(examples.test(path)).toBe(true);
    }
    expect(examples.test("packages/activestorage/package.json")).toBe(false);
    expect(examples.test("docs/README.md")).toBe(false);
    const siteOnly = plan({
      event: "pull_request",
      draft: false,
      changes: { website_only: "true", examples_affected: "true" },
    }).lanes["build-and-typecheck"];
    expect(siteOnly).toMatchObject({ run: true, steps: { typecheck: false, examples: true } });
    for (const [event, examples] of [
      ["pull_request", true],
      ["push", false],
    ] as const) {
      const examplesOnly = plan({
        event,
        draft: false,
        changes: planInput(gates({ files: ["examples/chat/src/x.ts"], event })),
      }).lanes["build-and-typecheck"];
      expect(examplesOnly, event).toMatchObject({
        run: examples,
        steps: { typecheck: false, examples },
      });
    }
    const nightly = plan({
      event: "schedule",
      schedule: NIGHTLY,
      changes: planInput(gates({ files: [], event: "schedule", schedule: NIGHTLY })),
    }).lanes["build-and-typecheck"];
    expect(nightly.run).toBe(false);
  });

  // These suites import activerecord — scripts/test-deps from src (the
  // adapter-graph TDZ guard enters the graph from outside the AR vitest project
  // by design), packages/parity/lib/pipeline/query/node through the dump runners it spawns —
  // but they are bundled into unit-tests, gated on unit_tests_affected, and
  // packages/activerecord/ is deliberately off that gate for cost reasons. So
  // each has to ALSO run from a job gated on activerecord_affected, or an
  // AR-only PR reports green and the break lands on the next push to main.
  // That is how the `_arConfig` TDZ reached main red (#5647).
  //
  // scripts/mixin-declaration-drift.test.ts is the same shape from the other
  // direction: it reads the adapter sources under
  // packages/activerecord/lib/connection-adapters/ rather than importing them,
  // so an adapter-only PR — the one that introduces the drift — never ran it
  // while it lived only in the unit-tests job.
  const AR_IMPORTING_SUITES = [
    "scripts/test-deps",
    "packages/parity/test/pipeline/query/node",
    "scripts/mixin-declaration-drift.test.ts",
  ];

  it.each(AR_IMPORTING_SUITES)("runs %s from an activerecord-gated job", async (suite) => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const jobs: { if?: string; steps?: { run?: string }[] }[] = Object.values(wf.jobs);
    const covering = jobs.filter(
      (job) =>
        gateNames(job.if).includes("activerecord_affected") &&
        job.steps?.some((step) => new RegExp(`vitest run[\\s\\S]*${suite}`).test(step.run ?? "")),
    );
    expect(covering.length).toBeGreaterThan(0);
  });

  it("passes the plan step every changes output plan.mjs reads", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const env = wf.jobs.plan.steps.find((s: { id?: string }) => s.id === "plan").env;
    expect(env.CHANGES).toBe("${{ needs.changes.outputs.plan_input }}");
    expect(env.S3_PUBLIC_ROLE).toBe("${{ vars.AWS_S3_PUBLIC_ROLE_ARN != '' }}");
    const src = await readFile(path.join(REPO_ROOT, "scripts/ci/plan.mjs"), "utf8");
    const reads = new Set([
      ...Object.values(LANES).flatMap((l) => (l.gate ? [l.gate] : [])),
      ...[...src.matchAll(/\bc\.out\.(\w+)/g)].map((m) => m[1]),
      ...[...src.matchAll(/\bc\.is\("(\w+)"\)/g)].map((m) => m[1]),
      ...[...src.matchAll(/\bchanges\.([a-z_]+)\b/g)].map((m) => m[1]),
    ]);
    const outputs: Record<string, string> = wf.jobs.changes.outputs;
    const overrides = Object.entries(env as Record<string, string>).flatMap(([k, v]) => {
      if (!k.startsWith("CHANGES_")) return [];
      const key = k.slice("CHANGES_".length).toLowerCase();
      expect(v).toBe(`\${{ needs.changes.outputs.${key} }}`);
      return [key];
    });
    const fromFilter = Object.keys(planInput(gates({ files: ["packages/jwt/lib/a.ts"] })));
    const carried = (r: string) =>
      overrides.includes(r) ||
      (fromFilter.includes(r) && outputs[r] === `\${{ steps.filter.outputs.${r} }}`);
    expect([...reads].filter((r) => !carried(r))).toEqual([]);
  });

  it("keeps the draft deferral, its two jobs and the ci aggregate in agreement", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));

    expect(plannedLane(wf.jobs["postgres-tests"].if)).toBe("postgres-tests");
    expect(plannedLane(wf.jobs["maria-tests"].if)).toBe("maria-tests");

    // A draft-deferred job that never sees the ready flip would let a PR reach
    // ready with no adapter coverage and no event left to start it.
    expect(wf.on.pull_request.types).toContain("ready_for_review");

    const changes = {
      docs_only: "false",
      activerecord_affected: "true",
      ar_scope: "",
      sqlite_only: "false",
      db_adapter_affected: "false",
      release: "false",
    };
    const cases: [string, Parameters<typeof plan>[0], boolean][] = [
      ["draft", { event: "pull_request", draft: true, changes }, false],
      ["ready", { event: "pull_request", draft: false, changes }, true],
      ["push", { event: "push", changes }, true],
      [
        "draft + adapter path",
        {
          event: "pull_request",
          draft: true,
          changes: { ...changes, db_adapter_affected: "true" },
        },
        true,
      ],
      [
        "draft + label",
        { event: "pull_request", draft: true, labels: ["run-db-adapters"], changes },
        true,
      ],
      [
        "draft + release",
        { event: "pull_request", draft: true, changes: { ...changes, release: "true" } },
        true,
      ],
      [
        "draft + run-full-ci",
        { event: "pull_request", draft: true, labels: ["run-full-ci"], changes },
        true,
      ],
    ];
    for (const [label, input, runs] of cases) {
      const { lanes } = plan(input);
      const maria = runs && !["ready", "push"].includes(label);
      expect([lanes["postgres-tests"].run, lanes["maria-tests"].run], label).toEqual([runs, maria]);
    }
    for (const [label, input, runs] of [
      ["draft", { event: "pull_request", draft: true, changes }, false],
      [
        "draft + run-full-ci",
        { event: "pull_request", draft: true, labels: ["run-full-ci"], changes },
        true,
      ],
      [
        "draft + release",
        { event: "pull_request", draft: true, changes: { ...changes, release: "true" } },
        true,
      ],
      ["ready", { event: "pull_request", draft: false, changes }, true],
      ["push", { event: "push", changes }, true],
    ] as [string, Parameters<typeof plan>[0], boolean][]) {
      expect(plan(input).lanes["sqlite-tests"].run, label).toBe(runs);
    }

    const ci = wf.jobs.ci;
    expect(ci.needs).toContain("plan");
    expect(ci.steps[0].env.PLAN_LANES).toBe("${{ needs.plan.outputs.lanes }}");
    expect(ci.steps[0].run).toContain(".[$j].run == false");
  });

  it("keeps the sharded-suite draft deferral and the CI (draft) check name in agreement", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const changes = {
      docs_only: "false",
      activerecord_affected: "true",
      actionpack_affected: "true",
      trailties_affected: "true",
      rack_affected: "true",
      unit_tests_affected: "true",
      unit_packages: "",
      release: "false",
    };
    const lanes = (input: Partial<Parameters<typeof plan>[0]>) =>
      plan({ event: "pull_request", changes, ...input }).lanes;
    const draft = lanes({ draft: true });
    const deferred = Object.keys(draft)
      .filter((job) => !draft[job].run && lanes({ draft: false })[job].run)
      .filter((job) => !LANES[job].gate?.startsWith("activerecord"))
      .sort();
    expect(deferred).toEqual([
      "actionpack-tests",
      "leaf-tests",
      "playground-smoke",
      "system-tests",
      "trailties-tests",
      "unit-tests",
    ]);
    const optedIn = lanes({ draft: true, labels: ["run-full-ci"] });
    expect(deferred.filter((job) => !optedIn[job].run)).toEqual([]);
    const released = plan({
      event: "pull_request",
      draft: true,
      changes: { ...changes, release: "true" },
    });
    expect(deferred.filter((job) => !released.lanes[job].run)).toEqual([]);
    expect(wf.jobs.ci.steps[0].run).not.toContain("SUITES_DRAFT_DEFERRED");
    expect(wf.jobs.ci.name).toBe(
      "${{ (github.event_name == 'pull_request' && needs.changes.outputs.draft == 'true' && " +
        "!contains(needs.changes.outputs.labels, '\"run-full-ci\"') && " +
        "needs.changes.outputs.release != 'true') && 'CI (draft)' || 'CI' }}",
    );
  });

  it("decides the plan and the check name by the PR's draft state now, not the payload's", async () => {
    const yml = await readFile(CI_YML, "utf8");
    const wf = parseYaml(yml);
    expect(yml).not.toContain("pull_request.draft");
    expect(wf.jobs.changes.outputs.draft).toBe("${{ steps.draft.outputs.draft }}");
    const step = wf.jobs.changes.steps.find((s: { id?: string }) => s.id === "draft");
    expect(step.if).toBe("github.event_name == 'pull_request'");
    expect(step.run).toContain('gh-api-retry.sh "$PR_PATH" --jq .draft');
    const planStep = wf.jobs.plan.steps.find((s: { id?: string }) => s.id === "plan");
    expect(planStep.env.PR_DRAFT).toBe("${{ needs.changes.outputs.draft }}");
  });

  it.each([
    ["setup-pnpm", 5],
    ["activestorage-media-binaries", 10],
  ])(
    "bounds every %s step, whose hang would otherwise last until the job's limit",
    async (action, limit) => {
      const dir = path.join(REPO_ROOT, ".github/workflows");
      const unbounded: string[] = [];
      let uses = 0;
      for (const file of await readdir(dir)) {
        const wf = parseYaml(await readFile(path.join(dir, file), "utf8"));
        for (const [job, { steps = [] }] of Object.entries<{ steps?: Record<string, unknown>[] }>(
          wf.jobs,
        )) {
          for (const step of steps) {
            if (step.uses !== `./.github/actions/${action}`) continue;
            uses++;
            if (!((step["timeout-minutes"] as number) <= limit)) unbounded.push(`${file}: ${job}`);
          }
        }
      }
      expect(uses).toBeGreaterThan(0);
      expect(unbounded).toEqual([]);
    },
  );

  // The `lint` job lints only the changed files, so a rule whose INPUT changed
  // — the rule source, its exclude JSON, the eslint pin, a file a rule parses
  // for its data — would otherwise be re-run over a file set that cannot
  // contain the newly-reported violation. LINT_ALL_RE is the escape hatch, and
  // a scoped run is only as sound as this list.
  it("falls back to linting everything when a rule's own inputs change", async () => {
    const lintAll = gateRegex("LINT_ALL_RE");

    for (const input of [
      "eslint.config.mjs",
      "eslint/no-raw-sql.mjs",
      "packages/parity/eslint/rails-error-classes.json",
      "packages/parity/eslint/rails-deprecated-methods.json",
      "package.json",
      "pnpm-lock.yaml",
      "tsconfig.json",
      "tsconfig.base.json",
      // eslint/no-load-schema-with-stubbed-ddl.mjs:38 parses this array out of
      // the source, so it is rule data that happens to live in a package.
      "packages/activerecord/test/support/stubbed-ddl-methods.ts",
      // packages/parity/eslint/expected-fixtures.mjs reads the Rails-declared fixture sets.
      "vendor/rails/v8.1.4.1/activerecord/test/cases/base_test.rb",
      "scripts/ci/lint-shard-paths.mjs",
    ]) {
      expect(lintAll.test(input), `${input} must force a full lint`).toBe(true);
    }

    // Ordinary source must NOT trip the fallback, or the scoping is a no-op.
    for (const ordinary of [
      "packages/activerecord/lib/relation.ts",
      "packages/activerecord/test/cases/relation.test.ts",
      "scripts/ci-suite-coverage.test.ts",
    ]) {
      expect(lintAll.test(ordinary), `${ordinary} must not force a full lint`).toBe(false);
    }
  });

  // LINT_ALL_RE only covers a rule's declared INPUTS. A TYPE-AWARE rule's real
  // input is the whole program: narrowing a return type in one file can make an
  // assertion in a file no PR touched redundant, and the changed-files scope
  // can never see it. The standing coverage for that class is a full-tree lint
  // on every non-PR event, so `main` goes red in the run that landed the break
  // instead of only on an agent's laptop.
  it("lints the whole tree on every non-pull_request event", async () => {
    const yml = await readFile(CI_YML, "utf8");

    for (const event of ["push", "schedule", "workflow_dispatch"]) {
      expect(gates({ files: ["packages/a/lib/a.ts"], event }).lint_files, event).toBe("__ALL__");
    }

    const wf = parseYaml(yml) as { on: Record<string, unknown> };
    expect(Object.keys(wf.on)).toContain("schedule");
    expect(Object.keys(wf.on)).toContain("workflow_dispatch");
    expect((wf.on.push as { branches: string[] }).branches).toContain("main");
  });

  it("keeps the lint file filter to extensions eslint is configured for", async () => {
    const lintable = gateRegex("LINTABLE_RE");

    for (const f of ["a.ts", "a.tsx", "a.mts", "a.cts", "a.js", "a.mjs", "a.cjs", "a.jsx"]) {
      expect(lintable.test(f), `${f} is lintable`).toBe(true);
    }
    for (const f of ["a.json", "a.md", "a.yml", "a.rb", "a.sql", "a.sh"]) {
      expect(lintable.test(f), `${f} is not lintable`).toBe(false);
    }
  });

  // YAML folds a `>-` block to spaces only for continuation lines at the
  // block's established indentation (spec 8.1.3); a line indented further is
  // "more indented" and keeps its literal newline. Aligning a continuation
  // under an opening paren therefore smuggles a `\n` into the parsed
  // expression. Actions' grammar treats it as whitespace today, so nothing
  // fails — which is exactly why this needs pinning rather than watching.
  it("keeps every if: expression on a single parsed line", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const offenders: string[] = [];
    for (const [name, job] of Object.entries(
      wf.jobs as Record<string, { if?: string; steps?: { name?: string; if?: string }[] }>,
    )) {
      if (typeof job.if === "string" && job.if.includes("\n")) offenders.push(name);
      for (const step of job.steps ?? []) {
        if (typeof step.if === "string" && step.if.includes("\n")) {
          offenders.push(`${name} > ${step.name ?? "(unnamed step)"}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  // Preflight's failure report reads `toJSON(steps)`, which carries only
  // `id:`-bearing steps — so a check added without an id fails the run but
  // vanishes from the annotation that explains it, right as the cancel below
  // turns every other job grey.
  it("gives every preflight check step an id the failure report can name", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8")) as {
      jobs: { preflight: { steps: { name?: string; id?: string; uses?: string }[] } };
    };
    const unnamed = wf.jobs.preflight.steps
      .filter((s) => s.name !== undefined && s.id === undefined)
      .map((s) => s.name);
    expect(unnamed).toEqual(["Report which preflight checks failed", "Cancel the rest of the run"]);
  });

  // The cancel discards every other lane's result, which is the point on a PR
  // (push a fix, get a fresh run) and a loss everywhere else: `main`, the
  // Monday sweep and workflow_dispatch exist for the full-suite signal and the
  // timing report, and none is re-triggered by pushing.
  it("cancels a failed preflight run on pull_request events only", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8")) as {
      jobs: { preflight: { permissions: Record<string, string>; steps: { name?: string }[] } };
    };
    const cancel = wf.jobs.preflight.steps.find(
      (s) => s.name === "Cancel the rest of the run",
    ) as unknown as { if: string; run: string; "continue-on-error": boolean };

    expect(cancel.if.replace(/\s+/g, " ")).toBe(
      "${{ failure() && github.event_name == 'pull_request' }}",
    );
    expect(cancel.run).toBe("scripts/ci/cancel-run.sh Preflight");
    expect(await readFile(CANCEL_RUN, "utf8")).toContain("actions/runs/$GITHUB_RUN_ID/cancel");
    expect(cancel["continue-on-error"]).toBe(true);
    expect(wf.jobs.preflight.permissions.actions).toBe("write");
  });

  it("cancels a pull_request run whose workspace build fails, and no other red of that job", async () => {
    const job = parseYaml(await readFile(CI_YML, "utf8")).jobs["build-and-typecheck"];
    const cancel = job.steps.at(-1);
    expect(cancel.if).toBe(
      "${{ failure() && steps.build.outcome == 'failure' && github.event_name == 'pull_request' }}",
    );
    expect(job.steps.find((s: { id?: string }) => s.id === "build").run).toBe("pnpm build");
    expect(cancel.run).toMatch(/^scripts\/ci\/cancel-run\.sh /);
    expect(cancel["continue-on-error"]).toBe(true);
    expect(job.permissions).toEqual({ contents: "read", actions: "write" });
  });

  // The declared `actions: write` is a ceiling, not a floor: on a public repo
  // a fork PR and a Dependabot PR both run with a read-only GITHUB_TOKEN, so
  // the cancel 403s and those runs keep every expensive lane. That limit is
  // accepted (the alternative is a second `workflow_run` workflow), so what is
  // pinned is that it stays SAID — a `continue-on-error` step that swallowed
  // the 403 in silence would send someone hunting a phantom bug.
  it("says out loud when a read-only token blocks the preflight cancel", async () => {
    const run = await readFile(CANCEL_RUN, "utf8");

    expect(run).toMatch(/::warning::/);
    expect(run).toMatch(/read-only/);
    expect(run).toMatch(/fork PR or a Dependabot PR/);

    // Pin the discriminator itself, not just the wording it guards: the
    // read-only diagnosis is only honest for an AUTHENTICATED token missing
    // the scope. A 401 is missing/invalid auth and a 5xx is the API being
    // down; naming forks for either misdirects.
    const [, pattern] = run.match(/grep -qiE '([^']+)' <<</) ?? [];
    expect(pattern, "cancel step classifies its error with a grep -qiE").toBeDefined();
    const discriminator = new RegExp(pattern, "i");

    expect(discriminator.test("gh: Resource not accessible by integration (HTTP 403)")).toBe(true);
    expect(discriminator.test("HTTP 403: Forbidden")).toBe(true);
    expect(discriminator.test("HTTP 401: Bad credentials")).toBe(false);
    expect(discriminator.test("HTTP 503: no server is currently available")).toBe(false);
    expect(discriminator.test("HTTP 404: Not Found")).toBe(false);
  });

  it(
    "sets thor_only only when every changed path is in the thor-only set",
    { timeout: 60_000 },
    async () => {
      const runGate = await gateRunner();

      const thorOnly = await runGate(
        [
          "packages/thor/lib/actions.ts",
          "packages/thor/test/actions.test.ts",
          "packages/thor/parity.config.ts",
          "packages/thor/parity/call-mismatches-exclude/thor/actions.json",
          "packages/thor/parity/call-mismatches-unreviewed/thor/actions.json",
        ].join("\n"),
      );
      expect(thorOnly.thor_only).toBe("true");
      expect(thorOnly.trailties_affected).toBe("true");
      expect(thorOnly.unit_tests_affected).toBe("true");
      expect(thorOnly.activerecord_affected).toBe("true");
      expect(thorOnly.ar_scope).toBe(TRAILTIES_SUITES);

      const withTrailties = await runGate(
        "packages/thor/lib/actions.ts\npackages/trailties/lib/generators/base.ts",
      );
      expect(withTrailties.thor_only).toBe("false");
      expect(withTrailties.trailties_affected).toBe("true");

      const withLockfile = await runGate(
        "packages/thor/lib/actions.ts\npnpm-lock.yaml",
        await diffRepo({ "pnpm-lock.yaml": "packages: {}\n" }),
      );
      expect(withLockfile.thor_only).toBe("false");
      expect(withLockfile.activerecord_affected).toBe("true");
      expect(withLockfile.actionpack_affected).toBe("true");

      expect((await runGate("packages/thorough/src/x.ts")).thor_only).toBe("false");
    },
  );

  it(
    "a thor-only change fires the non-SQL jobs that read its graph, not the core-only ones",
    { timeout: 60_000 },
    async () => {
      const runGate = await gateRunner();
      const lanesFor = async (file: string) =>
        plan({
          event: "pull_request",
          draft: false,
          changes: { ...(await runGate(file)), sat_lanes: "activestorage actioncable compat" },
        }).lanes;

      const thor = await lanesFor("packages/thor/lib/actions.ts");
      expect(thor["build-and-typecheck"].steps?.["dx-types"]).toBe(true);
      expect(thor["standalone-ar-install"].run).toBe(true);
      expect(thor["system-tests"].run).toBe(true);
      expect(thor["generated-app-tests"].run).toBe(false);

      const turbo = await lanesFor("packages/turbo/lib/index.ts");
      expect(turbo["standalone-ar-install"].run).toBe(false);
      expect(turbo["build-and-typecheck"].steps?.["dx-types"]).toBe(true);
      expect(turbo["system-tests"].run).toBe(true);

      const mem = plan({
        event: "pull_request",
        draft: false,
        labels: ["run-sqlite-mem"],
        changes: await runGate("packages/thor/lib/actions.ts"),
      }).lanes;
      expect(mem["sqlite-mem-tests"].run).toBe(true);

      const core = await lanesFor("packages/activerecord/lib/base.ts");
      expect(core["standalone-ar-install"].run).toBe(true);
    },
  );

  it(
    "sets website_only only when every changed path is under packages/website/",
    { timeout: 60_000 },
    async () => {
      const runGate = await gateRunner();

      const siteOnly = await runGate(
        "packages/website/src/routes/+page.svelte\npackages/website/docs/guides/active-record-basics.md",
      );
      expect(siteOnly.website_only).toBe("true");
      expect(siteOnly.website_affected).toBe("true");
      expect(siteOnly.unit_packages).toBe("none");
      expect(siteOnly.activerecord_affected).toBe("false");

      const withPackage = await runGate(
        "packages/website/src/routes/+page.svelte\npackages/activerecord/src/base.ts",
      );
      expect(withPackage.website_only).toBe("false");

      expect((await runGate("packages/websites/x.ts")).website_only).toBe("false");

      expect((await runGate("examples/homepage/app/models/post.ts")).website_affected).toBe("true");
      for (const compiler of [
        "packages/trails-tsc/lib/build-views.ts",
        "packages/tse-compiler/src/index.ts",
      ]) {
        expect((await runGate(compiler)).website_affected).toBe("false");
      }
      expect((await runGate("packages/activerecord/src/base.ts")).website_affected).toBe("false");
    },
  );

  it(
    "sets actioncable_only only when every changed path is in the actioncable-only set",
    { timeout: 60_000 },
    async () => {
      const runGate = await gateRunner();
      const cable = "packages/actioncable/lib/server/base.ts";

      const cableOnly = await runGate(
        [
          cable,
          "packages/actioncable/test/server/base.test.ts",
          "packages/actioncable/parity.config.ts",
        ].join("\n"),
      );
      expect(cableOnly.actioncable_only).toBe("true");
      expect(cableOnly.thor_only).toBe("false");
      expect(cableOnly.actioncable_affected).toBe("true");
      expect((await runGate("packages/actioncable/parity.config.ts")).actioncable_affected).toBe(
        "true",
      );
      expect(cableOnly.unit_tests_affected).toBe("true");
      expect(cableOnly.activerecord_affected).toBe("true");
      expect(cableOnly.ar_scope).toBe(TRAILTIES_SUITES);
      expect(cableOnly.actionpack_affected).toBe("false");

      const withTrailties = await runGate(`${cable}\npackages/trailties/lib/generators/base.ts`);
      expect(withTrailties.actioncable_only).toBe("false");
      expect(withTrailties.trailties_affected).toBe("true");

      const withLockfile = await runGate(
        `${cable}\npnpm-lock.yaml`,
        await diffRepo({ "pnpm-lock.yaml": "packages: {}\n" }),
      );
      expect(withLockfile.actioncable_only).toBe("false");
      expect(withLockfile.activerecord_affected).toBe("true");

      const withThor = await runGate(`${cable}\npackages/thor/lib/actions.ts`);
      expect(withThor.actioncable_only).toBe("false");
      expect(withThor.thor_only).toBe("false");

      expect(
        (await runGate("vendor/rails/v8.1.4.1/actioncable/lib/action_cable.rb")).actioncable_only,
      ).toBe("false");
      expect((await runGate("packages/activesupport/lib/index.ts")).actioncable_affected).toBe(
        "true",
      );
      for (const dep of ["i18n", "nokogiri", "rack-session", "rack-test", "html-sanitizer"]) {
        expect((await runGate(`packages/${dep}/src/index.ts`)).actioncable_affected).toBe("true");
      }
      expect((await runGate("packages/trailties/lib/index.ts")).actioncable_affected).toBe("true");
      expect((await runGate(cable)).actionpack_affected).toBe("false");
    },
  );

  it("never sets thor_only outside the pull_request gate arm", () => {
    for (const event of ["push", "schedule", "workflow_dispatch"]) {
      const out = gates({ files: ["packages/thor/lib/actions.ts"], event });
      expect(out.thor_only, event).toBeUndefined();
      expect(out.actioncable_only, event).toBeUndefined();
    }
    expect(
      gates({ files: ["packages/thor/lib/actions.ts"], event: "pull_request" }).thor_only,
    ).toBe("true");
  });

  it("keeps the thor_only skips and the ci aggregate in agreement", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const base = {
      docs_only: "false",
      activerecord_affected: "false",
      trails_tsc_affected: "false",
      trailties_affected: "true",
    };
    const lanes = (over: Record<string, string | undefined>) =>
      plan({ event: "pull_request", draft: false, changes: { ...base, ...over } }).lanes;
    for (const narrowed of [{ thor_only: "true" }, { actioncable_only: "true" }]) {
      const l = lanes(narrowed);
      expect(l["build-and-typecheck"].steps?.["dx-types"]).toBe(true);
      expect(l["trailties-tests"].run, JSON.stringify(narrowed)).toBe(true);
    }
    const arms = [...wf.jobs.ci.steps[0].run.matchAll(/^\s+([a-z|-]+)\)(?: |$)/gm)].map(
      (m) => m[1],
    );
    expect(arms).toEqual(["changes|ci", "preflight"]);
  });

  it(
    "narrows the database lanes to the satellite packages a diff is confined to",
    { timeout: 60_000 },
    async () => {
      const runGate = await gateRunner();
      const storage = await runGate("packages/activestorage/lib/app/models/active-storage/blob.ts");
      expect(storage.activerecord_affected).toBe("true");
      expect(storage.ar_scope).toBe(TRAILTIES_SUITES);
      expect(storage.sqlite_only).toBe("false");
      expect((await runGate("packages/trails-tsc/lib/index.ts")).ar_scope).toBe(TRAILTIES_SUITES);
      expect((await runGate("packages/devise/lib/a.ts")).ar_scope).toBe(
        "packages/devise packages/devise-invitable packages/devise-passwordless packages/devise-security packages/devise-two-factor packages/devise-webauthn",
      );
      expect((await runGate("packages/turbo/lib/a.ts")).ar_scope).toBe(
        "packages/lexxy packages/turbo",
      );
      expect((await runGate("packages/rqrcode/lib/a.ts")).activerecord_affected).toBe("false");
      const tscCore = await runGate("packages/tsc-core/lib/build.ts");
      expect(tscCore.trails_tsc_affected).toBe("true");
      expect(tscCore.activerecord_affected).toBe("true");
      expect(tscCore.ar_scope).toBe(TRAILTIES_SUITES);
      expect(
        (await runGate("packages/solid-queue/lib/a.ts\npackages/activerecord/lib/b.ts")).ar_scope,
      ).toBe("");
      expect(
        (await runGate("packages/ruby-compat/lib/a.ts\npackages/activestorage/lib/b.ts"))
          .sqlite_only,
      ).toBe("false");
      expect(
        (
          await runGate(
            "packages/activestorage/lib/app/models/active-storage/blob.ts\npackages/parity/lib/api-compare/config.ts",
          )
        ).ar_scope,
      ).toBe(TRAILTIES_SUITES);
    },
  );

  it("classifies every repo-checks suite as reading the package tree or testing its tool", async () => {
    const suites: { tree: string[]; tool: string[] } = JSON.parse(
      await readFile(path.join(REPO_ROOT, "scripts/ci/repo-checks-suites.json"), "utf8"),
    );
    const job = parseYaml(await readFile(CI_YML, "utf8")).jobs["repo-checks"];
    const step = (name: string): { run: string; env: Record<string, string> } =>
      job.steps.find((s: { if?: string; run?: string }) => {
        return s.if?.endsWith(`.steps.${name}`) && s.run?.includes("vitest run");
      });
    const filtersOf = (run: string) => run.split("vitest run")[1].trim().split(/\s+/);
    const full = step("full");
    const filters = filtersOf(full.run);
    const excluded = full.env.OTHER_EXCLUDE.split(",");
    const files: string[] = [];
    for (const root of TOOLING_ROOTS) await collectTestFiles(path.join(REPO_ROOT, root), files);
    const ran = [...new Set(files)].filter(
      (file) => filters.some((f) => file.startsWith(f)) && !excluded.includes(file),
    );
    expect(
      [...suites.tree, ...suites.tool].sort(),
      "add a new suite to scripts/ci/repo-checks-suites.json: `tree` if it reads anything under packages/, else `tool`",
    ).toEqual(ran.sort());
    expect(suites.tree).toEqual(expect.arrayContaining(filtersOf(step("narrow").run)));
    expect(step("tree").run).toContain(".tree[]");
  });

  it("runs only the tree-reading repo-checks suites on a package-only pull request", () => {
    const steps = (files: string[], event = "pull_request") =>
      plan({ event, changes: gates({ files, event }) }).lanes["repo-checks"].steps;
    const full = { build: true, full: true, tree: false, narrow: false };
    const tree = { build: true, full: false, tree: true, narrow: false };
    const relation = "packages/activerecord/lib/relation.ts";
    expect(steps([relation])).toEqual(tree);
    expect(steps([relation, "docs/a.md", "packages/arel/parity/body-pins.json"])).toEqual(tree);
    for (const tooling of [
      "scripts/strip-asany.ts",
      "eslint/no-raw-sql.mjs",
      "vendor/sources.ts",
      "packages/parity/lib/config.ts",
      "packages/app-parity/lib/conventions.ts",
      "packages/arel/parity.config.ts",
      "packages/arel/package.json",
      "packages/arel/tsconfig.test.json",
      "vitest.config.ts",
      ".github/workflows/ci.yml",
    ]) {
      expect(steps([relation, tooling]), tooling).toEqual(full);
    }
    expect(steps([relation], "push")).toEqual(full);
    expect(steps(["packages/thor/lib/actions.ts"])).toEqual({
      build: false,
      full: false,
      tree: false,
      narrow: true,
    });
  });

  it("scopes by the same suites every database lane's shard queue runs", async () => {
    const { FLIPPER_TESTS, SUITES } = await import("./ci/sql-lanes.mjs");
    const queues = (await readFile(CI_YML, "utf8"))
      .split("\n")
      .filter((l) => l.includes("node scripts/ci/ar-shard-queue.mts"));
    expect(queues.length).toBeGreaterThanOrEqual(3);
    for (const line of queues) {
      for (const file of FLIPPER_TESTS) expect(line).toContain(` ${file} `);
      const suites = [...line.matchAll(/\bpackages\/([a-z0-9-]+)\//g)].map((m) => m[1]);
      expect([...suites, "activerecord-cli"].sort(), line).toEqual([...SUITES, "flipper"].sort());
    }
  });

  it(
    "runs the foundation packages on SQLite and leaves the adapter lanes to main",
    { timeout: 60_000 },
    async () => {
      const wf = parseYaml(await readFile(CI_YML, "utf8"));
      const runGate = await gateRunner();
      for (const pkg of ["ruby-compat", "i18n", "msgpack", "tzinfo", "nokogiri"]) {
        const fired = await runGate(`packages/${pkg}/src/a.ts`);
        expect(fired.activerecord_affected).toBe("true");
        expect(fired.actionpack_affected).toBe("true");
        expect(fired.sqlite_only).toBe("true");
      }
      const { lanes } = plan({
        event: "push",
        changes: { docs_only: "false", activerecord_affected: "true", sqlite_only: "true" },
      });
      expect(lanes["sqlite-tests"].run).toBe(true);
      for (const job of ["postgres-tests", "maria-tests"]) {
        expect(plannedLane(wf.jobs[job].if)).toBe(job);
        expect(lanes[job].run).toBe(false);
      }
    },
  );

  it("selects every package of the full Unit Tests step on a PR that changes it", async () => {
    const { jobs } = parseYaml(await readFile(CI_YML, "utf8")) as {
      jobs: Record<string, { steps: { if?: string; run?: string }[] }>;
    };
    const full = jobs["unit-tests"].steps.find(
      (s) => /unit_packages == ''$/.test(s.if ?? "") && s.run?.includes("--shard="),
    )!;
    const listed = full.run!.split(/\s+/).filter((token) => /^(packages|examples)\//.test(token));
    expect(unitPackages()).toEqual(listed);

    const runGate = await gateRunner();
    const missed: string[] = [];
    for (const dir of listed) {
      const changes = await runGate(`${dir}/test/probe.test.ts`);
      if (dir.startsWith("packages/")) {
        if (!changes.unit_packages.split(" ").includes(dir)) missed.push(dir);
        continue;
      }
      const lanes = plan({ event: "pull_request", draft: false, changes }).lanes;
      const named = jobs["chat-tests"].steps
        .filter((s) => s.if === undefined)
        .flatMap((s) => ciVitestFilters(`        run: ${s.run ?? ""}`));
      const covered = named.some((filter) => filterCoversDir(filter, dir));
      if (!covered || !lanes["chat-tests"].run) missed.push(dir);
    }
    expect(missed).toEqual([]);
  });

  it("restores the tzinfo-data cache before every step that runs build:data", async () => {
    const runsBuildData = (run: string) =>
      /\bbuild:data\b|\bplayground:build\b/.test(run) ||
      [
        ...run.matchAll(
          /\bpnpm\s+((?:-\S+\s+(?:[^-\s]\S*\s+)??|run\s+)*)(?:build|typecheck|test)\s*(?:$|[;&|])/gm,
        ),
      ].some(([, flags]) => {
        const only = /(?:-C|--dir|-F|--filter)[\s=]"?([^\s"]+)/.exec(flags)?.[1];
        return only === undefined || only.endsWith("...") || /(^|\/)tzinfo$/.test(only);
      });
    for (const run of [
      "pnpm build",
      "pnpm run build",
      "pnpm -r build",
      "pnpm -C packages/tzinfo build",
      "pnpm --filter @blazetrails/tzinfo build",
      'pnpm --filter "@blazetrails/rackup..." build',
    ]) {
      expect(runsBuildData(run), run).toBe(true);
    }
    expect(runsBuildData("pnpm --filter @blazetrails/ruby-compat build")).toBe(false);
    const RESTORES = /^\.\/\.github\/actions\/cache-(build|tzinfo-data)$/;
    const PUBLISHES_UNCACHED = "release.yml pack";
    const dir = path.dirname(CI_YML);
    const uncached: string[] = [];
    let found = 0;
    for (const file of (await readdir(dir)).filter((f) => f.endsWith(".yml"))) {
      const { jobs = {} } = parseYaml(await readFile(path.join(dir, file), "utf8")) as {
        jobs?: Record<string, { steps?: { run?: string; uses?: string }[] }>;
      };
      for (const [job, { steps = [] }] of Object.entries(jobs)) {
        const first = steps.findIndex((s) => runsBuildData(s.run ?? ""));
        if (first === -1) continue;
        found++;
        if (!steps.slice(0, first).some((s) => RESTORES.test(s.uses ?? ""))) {
          uncached.push(`${file} ${job}`);
        }
      }
    }
    expect(found).toBeGreaterThan(20);
    expect(uncached).toEqual([PUBLISHES_UNCACHED]);
    const cacheBuild = await readFile(
      path.join(REPO_ROOT, ".github/actions/cache-build/action.yml"),
      "utf8",
    );
    expect(cacheBuild).toContain("uses: ./.github/actions/cache-tzinfo-data");
  });

  it(
    "selects unit packages by reverse closure and runs everything on infra",
    { timeout: 60_000 },
    async () => {
      const runGate = await gateRunner();
      const trailties =
        "examples/chat/packages/kredis packages/actionmailer packages/app-parity packages/controller-testing packages/devise-i18n " +
        "packages/dotenv packages/ember-cli-trails " +
        "packages/flipper packages/inertia " +
        "packages/jbuilder packages/letter-opener packages/lograge packages/omniauth packages/omniauth-auth0 packages/omniauth-entra-id packages/omniauth-facebook packages/omniauth-github packages/omniauth-gitlab packages/omniauth-google-oauth2 packages/omniauth-oauth2 " +
        "packages/omniauth-openid packages/omniauth-openid-connect packages/omniauth-rails-csrf-protection packages/omniauth-saml packages/pundit " +
        "packages/responders packages/state-machines packages/state-machines-activemodel packages/state-machines-diagram packages/state-machines-graphviz packages/stimulus " +
        "packages/trails-i18n packages/vite-assets " +
        "packages/vite-plugin-trails packages/vite-trails";
      expect((await runGate("packages/trailties/lib/a.ts")).unit_packages).toBe(trailties);
      expect((await runGate("packages/zeitwerk/lib/a.ts")).unit_packages).toBe(
        `${trailties} packages/zeitwerk`,
      );
      expect((await runGate("packages/useragent/lib/a.ts")).unit_packages.split(" ")).toContain(
        "examples/chat/packages/platform-agent",
      );
      expect((await runGate("packages/nokogiri/lib/a.ts")).unit_packages.split(" ")).toContain(
        "packages/vite-plugin-trails",
      );
      expect((await runGate("scripts/tasks/a.ts")).unit_packages).toBe("none");
      expect((await runGate("packages/activemodel/lib/a.ts")).unit_packages.split(" ")).toEqual(
        expect.arrayContaining(["packages/activemodel", "packages/arel", "packages/globalid"]),
      );
      expect((await runGate("scripts/start-worktree.sh")).unit_packages).toBe("");
      expect((await runGate("scripts/ci/unit-packages.mjs")).unit_packages).toBe("");
      expect((await runGate("eslint/no-raw-sql.mjs")).unit_packages).toBe("");
      expect((await runGate("vendor/sources.ts")).unit_packages).toBe("");
      expect((await runGate("packages/solid-queue/lib/a.ts\nscripts/ci/plan.mjs")).ar_scope).toBe(
        "",
      );
    },
  );

  it(
    "keeps every unit-tests package's imports declared in its package.json",
    { timeout: 60_000 },
    async () => {
      const yml = await readFile(CI_YML, "utf8");
      const dirs = ciVitestFilters(jobBlock(yml, "unit-tests")).filter((f) =>
        f.startsWith("packages/"),
      );
      const undeclared: string[] = [];
      for (const dir of new Set(dirs)) {
        const pkg = JSON.parse(await readFile(path.join(REPO_ROOT, dir, "package.json"), "utf8"));
        const declared = new Set(
          ["dependencies", "peerDependencies", "devDependencies"].flatMap((f) =>
            Object.keys(pkg[f] ?? {}),
          ),
        );
        const { stdout } = await execFileAsync(
          "git",
          [
            "grep",
            "-hoE",
            "(from |import\\(|^import )[\"']@blazetrails/[a-z0-9-]+",
            "--",
            dir,
            ":(exclude)*.md",
          ],
          { cwd: REPO_ROOT, maxBuffer: 1 << 28 },
        ).catch(noGrepMatch);
        for (const name of new Set(stdout.split("\n").map((l) => l.replace(/^.*["']/, "")))) {
          if (name && name !== pkg.name && !declared.has(name))
            undeclared.push(`${dir} -> ${name}`);
        }
      }
      const { stdout: relative } = await execFileAsync(
        "git",
        [
          "grep",
          "-lE",
          "(from |import\\(|require\\()[\"'](\\.\\./)+[a-z0-9-]+/(src|dist)/",
          "--",
          ...new Set(dirs),
        ],
        { cwd: REPO_ROOT, maxBuffer: 1 << 28 },
      ).catch(noGrepMatch);
      expect(relative).toBe("");
      expect(undeclared).toEqual([]);
    },
  );

  it("gives sqlite-mem-tests a nightly of its own", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const crons = wf.on.schedule.map((s: { cron: string }) => s.cron);
    const nightly = crons.find((c: string) => c !== "0 6 * * 1");
    expect(crons).toHaveLength(2);
    expect(plannedLane(wf.jobs["sqlite-mem-tests"].if)).toBe("sqlite-mem-tests");
    expect(NIGHTLY).toBe(nightly);
    const mem = (input: Parameters<typeof plan>[0]) => plan(input).lanes["sqlite-mem-tests"].run;
    const changes = { docs_only: "false", activerecord_affected: "true" };
    expect(
      mem({ event: "schedule", schedule: nightly, changes: { ...changes, docs_only: "true" } }),
    ).toBe(true);
    expect(mem({ event: "schedule", schedule: nightly, changes: { docs_only: "true" } })).toBe(
      false,
    );
    expect(mem({ event: "pull_request", labels: ["run-sqlite-mem"], changes })).toBe(true);
    expect(mem({ event: "pull_request", draft: false, changes })).toBe(false);
    expect(mem({ event: "push", changes })).toBe(false);
    expect(wf.jobs.preflight.if).toBe(`github.event.schedule != '${nightly}'`);
    const filter = wf.jobs.changes.steps.find((s: { id?: string }) => s.id === "filter");
    expect(filter.env.EVENT_SCHEDULE).toBe("${{ github.event.schedule }}");
    expect(gates({ files: ["a.ts"], event: "schedule", schedule: nightly }).docs_only).toBe("true");
  });

  it("runs exactly one comparison job on either side of comparison_scope", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const flat = (x: string): string => x.replace(/\s+/g, " ").trim();
    for (const job of ["rails-comparison", "rails-comparison-scoped"]) {
      expect(plannedLane(flat(wf.jobs[job].if))).toBe(job);
      expect(wf.jobs.ci.needs).toContain(job);
    }
    const base = { docs_only: "false", comparison_affected: "true" };
    for (const scope of ["", "jwt"]) {
      const { lanes } = plan({
        event: "pull_request",
        changes: { ...base, comparison_scope: scope },
      });
      const both = [lanes["rails-comparison"].run, lanes["rails-comparison-scoped"].run];
      expect(both, scope).toEqual([scope === "", scope !== ""]);
    }
    expect(wf.jobs.changes.outputs.comparison_scope).toBe(
      "${{ steps.filter.outputs.release != 'true' && steps.pr_lanes.outputs.comparison_scope || '' }}",
    );

    const job = wf.jobs["rails-comparison-scoped"];
    expect(job.env).toEqual({ SCOPED_PACKAGES: "${{ needs.changes.outputs.comparison_scope }}" });
    const steps = job.steps as { uses?: string; run?: string }[];
    expect(steps.map((step) => step.uses)).toContain(
      "actions/cache/restore@55cc8345863c7cc4c66a329aec7e433d2d1c52a9",
    );
    expect(steps.map((step) => step.uses)).not.toContain(
      "actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9",
    );
    expect(steps.map((step) => step.run)).toContain("pnpm vendor:fetch");
    const compare = "pnpm exec parity comparison $packages";
    expect(steps.some((step) => step.run?.includes(compare))).toBe(true);
  });

  it("keeps the whole-surface comparison and its artifact on every push to main", async () => {
    const yml = await readFile(CI_YML, "utf8");
    const wf = parseYaml(yml);
    const job = wf.jobs["rails-comparison"];
    expect(job.name).toBe("Rails API/Test Comparison");
    expect(wf.jobs["rails-comparison-scoped"].name).not.toBe(job.name);
    const prLanes = wf.jobs.changes.steps.find((s: { id?: string }) => s.id === "pr_lanes");
    expect(prLanes.if).toBe("github.event_name == 'pull_request'");
    expect(wf.jobs.changes.outputs.comparison_scope).toContain("steps.pr_lanes.outputs.");
    expect(gates({ files: ["docs/a.md"], event: "push" }).comparison_affected).toBe("true");
    const steps = job.steps as {
      name?: string;
      if?: string;
      run?: string;
      with?: { name?: string };
    }[];
    const upload = steps.find((step) => step.name === "Upload parity outputs");
    expect(upload?.if).toBe("${{ !cancelled() && github.event_name == 'push' }}");
    expect(upload?.with?.name).toBe("parity-outputs-${{ github.sha }}");
    const runs = steps.map((step) => step.run ?? "");
    for (const command of [
      "packages/parity/lib/api-compare/compare.ts",
      "packages/parity/lib/api-compare/compare.ts --privates",
      "packages/parity/lib/api-compare/compare.ts --calls",
      "node scripts/ci/bg-gates.mjs wait test-compare",
    ]) {
      expect(
        runs.some((run) => run.trim().endsWith(command)),
        command,
      ).toBe(true);
    }
  });

  it("pr-scope.sh passes its self-test", { timeout: 60_000 }, async () => {
    const { stdout } = await execFileAsync("bash", [
      path.join(REPO_ROOT, "scripts/ci/pr-scope.sh"),
      "--self-test",
    ]);
    expect(stdout).toContain("ok");
  });

  it("runs pr-scope.sh in the changes job and falls back to every lane without it", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const step = wf.jobs.changes.steps.find((s: { id?: string }) => s.id === "pr_lanes");
    expect(step.if).toBe("github.event_name == 'pull_request'");
    expect(step.run).toContain('scripts/ci/pr-scope.sh "$BASE" "$HEAD" | tee -a "$GITHUB_OUTPUT"');
    const driver = await readFile(path.join(REPO_ROOT, "scripts/ci/pr-scope.sh"), "utf8");
    const lanes = [
      ...new Set(
        [...driver.matchAll(/^(?:SATELLITES=')?([a-z]+):[a-z-]+:[a-zA-Z,]+'?$/gm)].map((m) => m[1]),
      ),
    ];
    expect(lanes).toContain("compat");
    expect(wf.jobs.changes.outputs.sat_lanes).toBe(
      "${{ (github.event_name != 'pull_request' || steps.filter.outputs.release == 'true') && " +
        `'${lanes.join(" ")}' || steps.pr_lanes.outputs.sat_lanes }}`,
    );
  });

  it("keeps each satellite lane's gate and the plan in agreement", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const jobs: Record<string, string> = {
      "activestorage-cloud-tests": "activestorage",
      "activestorage-s3-public-tests": "activestorage",
      "actioncable-redis-tests": "actioncable",
      "redis-client-tests": "actioncable",
      "actioncable-postgres-tests": "actioncable",
    };
    for (const job of ["standalone-ar-install", "generated-app-tests"]) {
      expect(LANES[job].sat, job).toBeUndefined();
    }
    const changes = {
      docs_only: "false",
      activerecord_affected: "true",
      actioncable_affected: "true",
      ar_scope: "",
    };
    for (const [job, lane] of Object.entries(jobs)) {
      expect(plannedLane(wf.jobs[job].if), job).toBe(job);
      expect(LANES[job].sat, job).toBe(lane);
      const runs = (sat: string) =>
        plan({ event: "workflow_dispatch", changes: { ...changes, sat_lanes: sat } }).lanes[job]
          .run;
      expect(runs(lane), job).toBe(true);
      expect(runs("compat"), job).toBe(false);
    }
    const smoke = wf.jobs["playground-smoke"];
    expect(smoke.strategy.matrix).toBe(
      "${{ fromJSON(needs.plan.outputs.lanes)['playground-smoke'].matrix }}",
    );
    const boots = (smoke.steps as { run?: string; if?: string; env?: object }[]).filter((step) =>
      step.run?.includes("playground:smoke"),
    );
    expect(boots.map(({ if: gate, env }) => [gate, env])).toEqual([
      [undefined, expect.objectContaining({ REGEXP_MODIFIERS: "${{ matrix.regexp-modifiers }}" })],
    ]);
  });

  it("reaches a satellite job's lane from every package its vitest steps name", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const named: [string, string, string][] = [];
    for (const [job, def] of Object.entries(
      wf.jobs as Record<string, { if?: string; steps?: { run?: string }[] }>,
    )) {
      const lane = typeof def.if === "string" ? LANES[plannedLane(def.if) ?? ""]?.sat : undefined;
      if (lane === undefined) continue;
      for (const step of def.steps ?? []) {
        if (!step.run?.includes("vitest run")) continue;
        for (const m of step.run.matchAll(/packages\/([a-z0-9-]+)/g)) named.push([job, lane, m[1]]);
      }
    }
    expect(named.map(([job]) => job)).toContain("actioncable-redis-tests");
    const reached = new Map<string, string[]>();
    for (const pkg of new Set(named.map(([, , pkg]) => pkg))) {
      const { stdout } = await execFileAsync("bash", [
        path.join(REPO_ROOT, "scripts/ci/pr-scope.sh"),
        "--files",
        `packages/${pkg}/lib/a.ts`,
      ]);
      reached.set(pkg, (/^sat_lanes=(.*)$/m.exec(stdout)?.[1] ?? "").split(" "));
    }
    for (const [job, lane, pkg] of named) {
      expect(reached.get(pkg), `${job} runs packages/${pkg} tests`).toContain(lane);
    }
  });

  it("starts only the lint and promise-count shards that have work", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    expect(wf.jobs.lint.strategy.matrix).toBe(
      "${{ fromJSON(needs.plan.outputs.lanes)['lint'].matrix }}",
    );
    expect(wf.jobs.lint.env.LINT_FILES).toBe("${{ needs.changes.outputs.lint_files }}");
    const shards = (lintFiles: string) =>
      plan({ event: "pull_request", changes: { docs_only: "false", lint_files: lintFiles } }).lanes
        .lint.matrix?.shard as string[];
    expect(shards("a.ts")).toEqual(["rest"]);
    const all = shards("__ALL__");
    expect(all).toContain("rest");
    for (const shard of all) {
      await execFileAsync("node", [path.join(REPO_ROOT, "scripts/ci/lint-shard-paths.mjs"), shard]);
    }

    const promise = wf.jobs["promise-counts"];
    expect(promise.strategy.matrix).toBe(
      "${{ fromJSON(needs.plan.outputs.lanes)['promise-counts'].matrix }}",
    );
    const lane = (promiseShards: string) =>
      plan({
        event: "pull_request",
        changes: { docs_only: "false", promise_shards: promiseShards },
      }).lanes["promise-counts"];
    expect(lane("[]").run).toBe(false);
    expect(lane('[{"shard":"rest"}]')).toEqual({
      run: true,
      matrix: { include: [{ shard: "rest" }] },
    });
  });

  it("starts no CI run for a label, and re-runs CI for an opt-in one", async () => {
    const yml = await readFile(CI_YML, "utf8");
    const wf = parseYaml(yml);
    const src = await readFile(path.join(REPO_ROOT, "scripts/ci/plan.mjs"), "utf8");
    const read = new Set([
      ...[...yml.matchAll(/changes\.outputs\.labels, '"([a-z-]+)"'\)/g)].map((m) => m[1]),
      ...[...src.matchAll(/\b(?:c\.label|labels\.includes)\("([a-z-]+)"\)/g)].map((m) => m[1]),
      ...[...src.matchAll(/`(run-parity-)\$\{adapter\}`/g)].flatMap(() =>
        ["sqlite", "postgres", "mysql"].map((a) => `run-parity-${a}`),
      ),
    ]);
    expect([...read].sort()).toEqual([...OPT_IN_LABELS].sort());
    expect(wf.on.pull_request.types).toEqual([
      "opened",
      "synchronize",
      "reopened",
      "ready_for_review",
    ]);
    expect(wf.concurrency.group).toBe("ci-${{ github.workflow }}-${{ github.ref }}");
    expect(yml).not.toContain("pull_request.labels");
    expect(wf.jobs.changes.outputs.labels).toBe("${{ steps.labels.outputs.labels }}");
    expect(wf.jobs.changes.name).toBe("Detect changed paths");
    expect(wf.jobs.changes.steps.find((s: { id?: string }) => s.id === "labels").name).toBe(
      LABELS_STEP,
    );

    const dir = path.join(REPO_ROOT, ".github/workflows");
    const label = parseYaml(await readFile(path.join(dir, "ci-label.yml"), "utf8"));
    expect(label.on.pull_request.types).toEqual(["labeled"]);
    expect(Object.keys(label.jobs)).toEqual(["rerun"]);
    expect(label.jobs.rerun.name).not.toMatch(/^CI\b/);
    const listed = /^contains\(fromJSON\('(.+)'\), github\.event\.label\.name\)$/.exec(
      label.jobs.rerun.if,
    );
    expect(JSON.parse(listed![1]).sort()).toEqual([...OPT_IN_LABELS].sort());
    const ci = wf.jobs.ci;
    expect(ci.if).toBe("${{ always() }}");
  });

  it("measures every package for the paths promise-count.ts re-measures every package for", async () => {
    const driver = await readFile(path.join(REPO_ROOT, "scripts/ci/pr-scope.sh"), "utf8");
    const all = new RegExp(/^PROMISE_ALL_RE='(.+)'$/m.exec(driver)![1]);
    for (const file of [
      "eslint/no-raw-sql.mjs",
      "packages/parity/eslint/no-swallowed-rejection.mjs",
      "eslint.config.mjs",
      "package.json",
      "pnpm-lock.yaml",
      "packages/parity/lib/promise-count.ts",
      "packages/parity/lib/promise-count/rules.ts",
      "packages/jwt/parity/promise-count-mark.json",
      "parity/promise-count-mark.json",
      "tsconfig.json",
      "packages/jwt/tsconfig.json",
      "packages/jwt/tsconfig.test.json",
      "packages/jwt/package.json",
      "packages/jwt/lib/jwt.ts",
      "packages/parity/lib/config.ts",
      "scripts/papers/cli.ts",
      "docs/x.md",
    ]) {
      expect(all.test(file), file).toBe(changesEveryPackage(file));
    }
  });

  it("starts the promise shards of the packages promise-count.ts measures", async () => {
    const packages = [...(await readdir(path.join(REPO_ROOT, "packages"))), "scripts"].sort();
    const closureOf = await workspaceClosures(path.join(REPO_ROOT, "packages"));
    for (const files of [
      ["packages/jwt/lib/jwt.ts", "scripts/papers/cli.ts", "docs/x.md"],
      ["packages/jwt/parity/promise-count-mark.json"],
      ["packages/jwt/tsconfig.test.json"],
      ["packages/jwt/tsconfig.json"],
      ["packages/redis/tsconfig.json"],
      ["packages/jbuilder/tsconfig.key-formatter.json"],
      ["packages/trails-tsc/test/plugins/fixtures/tsconfig.json"],
    ]) {
      const { stdout } = await execFileAsync("bash", [
        path.join(REPO_ROOT, "scripts/ci/pr-scope.sh"),
        "--print-promise-packages",
        files.join("\n"),
      ]);
      expect(stdout.split("\n").filter(Boolean).sort(), files.join()).toEqual(
        changedScope(files, packages, closureOf).packages,
      );
    }
  });

  it("puts every package in exactly one promise shard, a new one included", async () => {
    const packages = [...(await readdir(path.join(REPO_ROOT, "packages"))), "scripts", "brand-new"];
    const filters = PROMISE_SHARDS.map(({ filter }) => filter);
    const holds = filters.map((filter) => {
      const [flag, list] = filter.split(" ");
      return (pkg: string) => list.split(",").includes(pkg) === (flag === "--only");
    });
    for (const pkg of packages) expect(holds.filter((h) => h(pkg)).length, pkg).toBe(1);
    const named = filters.flatMap((filter) => filter.split(" ")[1].split(","));
    expect(named.filter((pkg) => !packages.includes(pkg))).toEqual([]);
  });

  it("hands the scoped job's naming-shape gate the whole rails-api.json", async () => {
    type Step = {
      id?: string;
      name?: string;
      run?: string;
      uses?: string;
      with?: { path?: string; key?: string };
    };
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const restoreOf = (job: string): Step =>
      (wf.jobs[job].steps as Step[]).find((step) => step.id === "ruby-extraction")!;
    const keyOf = (job: string): Step =>
      (wf.jobs[job].steps as Step[]).find((step) => step.id === "ruby-extraction-key")!;
    const steps = wf.jobs["rails-comparison-scoped"].steps as Step[];
    const whole = restoreOf("rails-comparison");
    const scoped = restoreOf("rails-comparison-scoped");
    expect(scoped.uses).toMatch(/^actions\/cache\/restore@/);
    expect(scoped.with).toEqual(whole.with);
    expect(keyOf("rails-comparison-scoped").run).toBe(keyOf("rails-comparison").run);
    const gate = steps.findIndex((step) => step.name === "Naming-shape gate");
    expect(steps.indexOf(scoped)).toBeLessThan(gate);
    expect(steps.findIndex((step) => step.name === "Scoped comparison")).toBeLessThan(
      steps.indexOf(scoped),
    );
    const run = steps[gate].run!;
    expect(run).toMatch(
      /if \[ "\$RUBY_EXTRACTION_HIT" != true \]; then\s+node packages\/parity\/bin\/parity\.js api:ruby-extract\s+fi\s+pnpm parity:api:naming-shape/,
    );
  });

  it("sends a shared, re-keyed or uncompared package to the right comparison job", async () => {
    const { stdout } = await execFileAsync("bash", [
      path.join(REPO_ROOT, "scripts/ci/pr-scope.sh"),
      "--print-comparison-full-packages",
    ]);
    const full = stdout.trim().split(" ");
    const config = await loadParityConfig(REPO_ROOT);
    const enrolled = new Set(Object.keys(libPathsFromConfig(config, REPO_ROOT)));
    const keys = new Map<string, string[]>();
    for (const unit of config.packages) {
      if (!enrolled.has(unit.name)) continue;
      const dir = path.basename(packageDir(unit));
      keys.set(dir, [...(keys.get(dir) ?? []), unit.name]);
    }
    const rekeyed = [...keys].filter(([dir, names]) => names.join() !== dir).map(([dir]) => dir);
    expect(rekeyed.filter((dir) => !full.includes(dir))).toContain("stimulus");
    expect(changedPlan(["packages/stimulus/package.json"], enrolled).run).toEqual([
      "stimulus-rails",
    ]);
    expect(changedPlan(["packages/turbo/package.json"], enrolled).run).toEqual(["turbo-rails"]);
    expect(changedPlan(["examples/chat/package.json"], enrolled).run).toEqual(["chat"]);
    expect(changedPlan(["examples/chat/packages/surfguard/package.json"], enrolled).run).toEqual([
      "surfguard",
    ]);
    const dirsOf = async (parent: string) =>
      (await readdir(path.join(REPO_ROOT, parent), { withFileTypes: true }))
        .filter((e) => e.isDirectory())
        .map((e) => e.name);
    const examples = "examples/chat/packages";
    const dirs = [
      ...(await dirsOf("packages")),
      ...(await dirsOf(examples)).map((dir) => `${examples}/${dir}`),
    ];
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const scoped = wf.jobs["rails-comparison-scoped"].steps.find(
      (step: { name?: string }) => step.name === "Scoped comparison",
    ).run as string;
    expect(scoped).toContain(
      "import { plan, scopedPlanFiles } from './packages/parity/lib/changed.ts';",
    );
    expect(scoped).toContain("pnpm exec parity comparison $packages");
    expect(full.filter((d) => !dirs.includes(d))).toEqual([]);
  });

  it("accounts for every whole-surface comparison script in the scoped driver", async () => {
    const wf = parseYaml(await readFile(CI_YML, "utf8"));
    const steps = wf.jobs["rails-comparison"].steps as { run?: string }[];
    const scripts = new Set(
      steps.flatMap(
        (step) => (step.run ?? "").match(/(?:scripts|packages\/parity\/lib)\/[\w/-]+\.ts/g) ?? [],
      ),
    );
    const { GATES } = await import("../packages/parity/lib/api-compare/post-compare-gates.js");
    for (const [name] of GATES) scripts.add(`packages/parity/lib/api-compare/${name}`);
    const { GATES: STACK } = await import("../packages/parity/lib/comparison.js");
    const driver = STACK.filter((gate) => gate.in !== "whole")
      .flatMap((gate) => gate.runs.map((command) => command.split(" ")))
      .flatMap(([file, ...args]) => [file, ...args.map((arg) => `api-compare/${arg}`)]);

    const run = [...scripts].filter((s) => driver.includes(s.replace("packages/parity/lib/", "")));
    const skipped = Object.keys(SCOPED_COMPARISON_SKIPS);

    expect(scripts.size).toBeGreaterThan(30);
    expect([...scripts].filter((s) => !run.includes(s) && !skipped.includes(s))).toEqual([]);
    expect(skipped.filter((s) => !scripts.has(s) || run.includes(s))).toEqual([]);

    const lines = steps.flatMap((step) => (step.run ?? "").split("\n").map((l) => l.trim()));
    for (const pkg of ["activerecord", "activemodel"]) {
      expect(lines.some((l) => l.includes(`receipt-audit.ts --package ${pkg} --gate`))).toBe(true);
    }
    const { stdout } = await execFileAsync("bash", [
      path.join(REPO_ROOT, "scripts/ci/pr-scope.sh"),
      "--print-comparison-full-packages",
    ]);
    const full = stdout.trim().split(" ");
    for (const pkg of ["activerecord", "activemodel"]) expect(full).toContain(pkg);
    for (const id of ["method-order", "test-names"]) {
      const lint = lines.filter((l) => l.startsWith(`${id} after `));
      expect(lint).toHaveLength(1);
      const linted = [...lint[0].matchAll(/ packages\/([a-z0-9-]+)\//g)].map((m) => m[1]);
      expect(linted.length).toBeGreaterThan(0);
      expect(linted.filter((pkg) => !full.includes(pkg))).toEqual([]);
    }
  });

  it("keeps comparison_affected off for website-only changes", async () => {
    const runGate = await gateRunner();
    expect((await runGate("packages/website/src/app.ts")).comparison_affected).toBe("false");
    expect((await runGate("examples/chat/app/models/room.ts")).comparison_affected).toBe("true");
    expect((await runGate("packages/activerecord/lib/relation.ts")).comparison_affected).toBe(
      "true",
    );
  });

  const withGh = async (gh: string, script: string, env: Record<string, string>) => {
    const dir = await mkdtemp(path.join(tmpdir(), "ci-gh-"));
    await writeFile(path.join(dir, "gh"), `#!/bin/bash\n${gh}`, { mode: 0o755 });
    const output = path.join(dir, "output");
    await writeFile(output, "");
    const result = await execFileAsync("bash", ["-e", "-c", script], {
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        GITHUB_OUTPUT: output,
        GITHUB_REPOSITORY: "o/r",
        GITHUB_RUN_ID: "1",
        GITHUB_RUN_ATTEMPT: "1",
        GITHUB_SERVER_URL: "https://github.com",
        ...env,
      },
    }).then(
      ({ stdout }) => ({ code: 0, stdout }),
      ({ code, stdout }) => ({ code, stdout }),
    );
    return { ...result, output: await readFile(output, "utf8") };
  };

  const SUPERSEDED =
    "Canceling since a higher priority waiting request for ci-CI-refs/pull/1/merge exists";
  const TIMED_OUT = "The job has exceeded the maximum execution time of 20m0s";
  const BY_HAND = "The run was canceled by @someone.";

  it.each([
    ["a superseded draft", true, { lint: "cancelled" }, [SUPERSEDED], 0, true],
    ["a superseded ready PR", false, { lint: "cancelled" }, [SUPERSEDED], 1, false],
    [
      "a superseded draft with a failure",
      true,
      { lint: "failure", a: "cancelled" },
      [SUPERSEDED],
      1,
      true,
    ],
    [
      "a superseded draft with a timeout",
      true,
      { lint: "cancelled" },
      [SUPERSEDED, TIMED_OUT],
      1,
      true,
    ],
    ["a draft job past its time limit", true, { lint: "cancelled" }, [TIMED_OUT], 1, false],
    [
      "a draft job cancelled for no known reason",
      true,
      { lint: "cancelled" },
      ["The operation was canceled."],
      1,
      false,
    ],
    ["a draft run cancelled by hand", true, { lint: "cancelled" }, [BY_HAND], 1, true],
    ["a cancelled draft GitHub says nothing of", true, { lint: "cancelled" }, null, 1, false],
    ["a green draft", true, { lint: "success" }, [], 0, false],
    ["a draft lane skipped off the plan", true, { lint: "skipped" }, [], 1, false],
  ] as const)("the CI roll-up on %s", async (_, draft, needs, annotations, code, runCancelled) => {
    const { steps } = parseYaml(await readFile(CI_YML, "utf8")).jobs.ci;
    const step = steps.find((s: { id?: string }) => s.id === "verdict");
    const gh =
      annotations === null
        ? "exit 1\n"
        : `case "$*" in
  *check-runs/*) id=$(sed 's|.*check-runs/\\([0-9]*\\)/.*|\\1|' <<<"$*"); sed -n "\${id}p" <<'EOF'
${annotations.join("\n")}
EOF
  ;;
  *) seq ${annotations.length} ;;
esac
`;
    const result = await withGh(gh, step.run, {
      NEEDS_JSON: JSON.stringify(
        Object.fromEntries(Object.entries(needs).map(([job, result]) => [job, { result }])),
      ),
      PLAN_LANES: "{}",
      DOCS_ONLY: "false",
      DRAFT: String(draft),
      GITHUB_EVENT_NAME: "pull_request",
    });
    expect(result.code, result.stdout).toBe(code);
    expect(result.output).toBe(`run_cancelled=${runCancelled ? "true" : ""}\n`);
  });

  it("lets only the check named `CI (draft)` pass when superseded", async () => {
    const { name, steps } = parseYaml(await readFile(CI_YML, "utf8")).jobs.ci;
    const { env } = steps.find((s: { id?: string }) => s.id === "verdict");
    const draft = env.DRAFT.replace(/^\$\{\{ | \}\}$/g, "");
    expect(name).toBe(`\${{ (${draft}) && 'CI (draft)' || 'CI' }}`);
  });

  it.each([
    ["ci.yml", "ci", "Nightly CI failed"],
    ["compat-fuzz.yml", "fuzz", "Scheduled compat-fuzz failed"],
  ])("%s keeps one issue for its red scheduled runs", async (file, job, title) => {
    const yml = await readFile(path.join(REPO_ROOT, ".github/workflows", file), "utf8");
    const { steps } = parseYaml(yml).jobs[job];
    const step = steps.find((s: { env?: { TITLE?: string } }) => s.env?.TITLE === title);
    const calls = async (STATUS: string, open: string) => {
      const gh = `[ "$2" = list ] && { printf '${open}'; exit; }\necho "$2 $3"\n`;
      const { stdout } = await withGh(gh, step.run, { TITLE: title, STATUS });
      return stdout.trim();
    };
    expect(await calls("failure", "")).toBe("create -R");
    expect(await calls("failure", "7\\n5\\n")).toBe("comment 7");
    expect(await calls("success", "7\\n5\\n")).toBe("close 7\nclose 5");
    expect(await calls("success", "")).toBe("");
  });

  it("a cancelled nightly neither opens nor closes the issue", async () => {
    const { steps } = parseYaml(await readFile(CI_YML, "utf8")).jobs.ci;
    const step = steps.find((s: { env?: { TITLE?: string } }) => s.env?.TITLE);
    expect(step.if).toContain("github.event.schedule == '0 7 * * *'");
    expect(step.if).toContain("job.status != 'cancelled'");
    expect(step.if).toContain("steps.verdict.outputs.run_cancelled != 'true'");
  });

  it("keeps KNOWN_UNRUN free of entries CI already runs", async () => {
    const yml = await readFile(CI_YML, "utf8");
    const filters = ciVitestFilters(yml);
    const stale = Object.keys(KNOWN_UNRUN).filter((f) =>
      filters.some((filter) => f.startsWith(filter)),
    );
    expect(stale).toEqual([]);
  });

  it("keeps KNOWN_UNRUN free of entries that no longer exist", async () => {
    const files = new Set(
      (
        await TOOLING_ROOTS.reduce(
          async (acc, root) => collectTestFiles(path.join(REPO_ROOT, root), await acc),
          Promise.resolve<string[]>([]),
        )
      ).map((f) => f.split(path.sep).join("/")),
    );
    const gone = Object.keys(KNOWN_UNRUN).filter((f) => !files.has(f));
    expect(gone).toEqual([]);
  });
});
