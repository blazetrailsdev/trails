#!/usr/bin/env -S pnpm exec tsx
/**
 * Ratcheting gate for the call-set parity dimension (RFC 0047).
 *
 * Ratchets output/call-mismatches.json, produced when compare.ts runs with
 * `--calls` / `API_COMPARE_CALLS=1` (SIGNIFICANT_CALLS — every
 * ported call name except `super` and the NO_JS_CALL_FORM names).
 *
 * This is the only call-set gate. RFC 0084 folded in the narrow RFC 0044 gate,
 * which ratcheted a second artifact over a curated SIGNIFICANT_CALLS allowlist:
 * this population strictly subsumed it, so the narrow gate cost a duplicate
 * artifact, a second CI step and a two-artifact `API_COMPARE_FORCE` trap for no
 * signal not already here. Its reviewed reasons live in this baseline.
 *
 * Same only-shrink contract: a committed baseline lists the currently-known
 * mismatches keyed by `package + tsFile + rubyName + call`, each with a
 * one-line `reason`, and CI fails on:
 *
 *   - any NEW mismatch absent from the baseline (the ratchet);
 *   - any STALE baseline entry that no longer flags (only-shrink);
 *   - any STALE `@missingRailsCall` tag whose call no longer flags (RFC 0083 —
 *     the tag is the OTHER place a deviation can be justified, and it
 *     shrinks by the same rule; see missing-rails-call-tags.ts);
 *   - any source file carrying more entries with the seeded {@link DEFAULT_REASON}
 *     than its committed high-water mark under call-mismatches-unreviewed/
 *     (RFC 0083 — see unreviewed-ratchet.ts for why that is a second ratchet,
 *     and why the mark is sharded per source file like the baseline itself);
 *   - a high-water mark left ABOVE what a clean reseed would write (RFC 0083 —
 *     see unreviewed-ratchet.ts#slackByPath). The other arms all pass on a
 *     stale-HIGH mark, so drift used to surface only when the next story
 *     reseeded and found its own before-value was never reproducible. It is a
 *     GATE, not advisory: the mark only shrinks, so tightening is always safe,
 *     and `pnpm parity:api:calls:tighten [<shard>...]` fixes it in one command,
 *     writing ONLY the stale shards. That narrowness is the point: the usual way
 *     to land here is converging a call and retiring its baseline row by hand,
 *     and the whole-tree `--write` reseed CLAUDE.md forbids would bury that one
 *     row — and sweep in any concurrent drift — to clear it. Baseline ROW
 *     drift needs no separate arm — a gating run regenerates the artifact
 *     itself (see below), so a row set that a clean reseed would change already
 *     fails as NEW or STALE entries.
 *
 * The population excludes calls the extractor marked `weakCalls` — a qualified
 * call whose receiver was, at every occurrence, a local variable or a literal
 * (`xs.first`, `opts.fetch`). Those collide by NAME with an unrelated ported
 * method and say nothing about the port (RFC 0083; see
 * extract-ruby-api.rb#walk_for_calls and compare.ts#dropWeakCalls).
 *
 * The population is large and dominated by bucket-(b) confirmed
 * equivalents and bucket-(c) tooling noise (see RFC 0047 README). The baseline
 * seeds with the whole current population and shrinks as the per-cluster
 * convergence stories land — removing an entry is how a converged call drops out.
 *
 * ── Split baseline layout ───────────────────────────────────────────────────
 * The baseline is NOT one file: it is a directory (call-mismatches-exclude/)
 * that mirrors the source tree, one JSON file per `tsFile`, at
 * `<dir>/<package>/<tsFile with .ts→.json>`. Each file is a JSON array of
 * exactly that source file's entries, sorted by the code-unit `compareKeys`
 * order (see call-mismatch-baseline.ts) so a reseed rewrites only the files whose
 * entries actually changed. This makes the merge-conflict
 * boundary match the unit of work: an agent converging relation.ts only touches
 * activerecord/relation.json, not a shared 47k-line monolith. The loader globs
 * and concatenates every file; `--write` partitions the reseed back out by
 * (package, tsFile), creating files for newly-flagged sources, and DELETING a
 * file (plus any emptied parent dirs) once all its entries converge — an empty
 * `[]` file is never left behind, so a post-reseed git diff shows only real
 * baseline changes.
 *
 * `--set-reason <category>` (RFC 0092) applies one cluster-vetted reason text to
 * every baseline row a named category matches — the bulk-clearance shape the
 * parity:api:calls triage audit asked for, since hand-editing the shard JSON is
 * forbidden (serializeBaseline owns the encoding) and `--write` PRESERVES
 * existing reasons rather than setting them. See {@link REASON_CATEGORIES} for
 * the category table, why each one's population is what it is, and why a
 * call-name-only predicate is unsafe.
 *
 * Usage:
 *   pnpm tsx packages/parity/lib/api-compare/lint-call-mismatches.ts           # gate (CI)
 *   pnpm tsx packages/parity/lib/api-compare/lint-call-mismatches.ts --set-reason <cat> [--dry-run] [--force]
 *   pnpm tsx packages/parity/lib/api-compare/lint-call-mismatches.ts --tighten [<shard>...]  # stale marks only
 *   pnpm tsx packages/parity/lib/api-compare/lint-call-mismatches.ts --write   # reseed baseline
 *   pnpm tsx packages/parity/lib/api-compare/lint-call-mismatches.ts --report  # read-only grouping
 *   pnpm tsx packages/parity/lib/api-compare/lint-call-mismatches.ts --no-regen # gate the artifact on disk
 *
 * A plain gating run first regenerates output/call-mismatches.json itself
 * by shelling out to `pnpm parity:api --calls` (RFC 0083). Gating a stale
 * artifact is what makes a sibling PR's deleted TS method surface here as
 * `STALE baseline entr(ies)` on a branch that never touched it, and the fix was
 * always "re-extract, then re-run". It goes through `pnpm parity:api` rather than
 * compare.ts so the extraction manifests compare.ts reads are refreshed first.
 * `--write` regenerates first too, unless API_COMPARE_FORCE is set, which is
 * how parity:api:calls:reseed signals it already ran the forced regeneration.
 * Opt out with `--no-regen`, API_COMPARE_SKIP_REGEN=1, or any CI value —
 * CI runs the extraction step separately and must not pay for it twice. The
 * partial-scope determinism guard runs unchanged either way.
 *
 * That regeneration is FORCED (RFC 0106): a cached one is a PARTIAL one, and a
 * partly-cached artifact both invents rows and hides real ones (see
 * gate-regen.ts for the measured case). When regeneration is opted out of, the
 * gate REFUSES to run against an artifact older than the compared sources
 * rather than print rows off a tree that has since moved.
 *
 * The unreviewed high-water marks are sharded the same way, under
 * call-mismatches-unreviewed/ with the identical
 * `<package>/<tsFile .ts→.json>` key, so reviewing a seeded reason rewrites one
 * small file instead of a repo-wide counter every concurrent PR conflicts on.
 *
 * `--report` (RFC 0083) groups the baselined population by package, source
 * file, Ruby call name, and derived cause bucket, so a burndown story can be
 * scoped off a coherent slice instead of a 4794-line flat list. It never writes
 * the baseline and always exits 0. `--unreviewed` prints just the count of
 * entries whose `reason` is still the seeded {@link DEFAULT_REASON}.
 *
 * `--write` regenerates the baseline from the current artifact, preserving
 * the `reason` of entries that still flag and dropping stale rows, then
 * repartitions it across the split files (adding/removing files as needed). It
 * reports the rows it dropped so the author can tell a converged port from a
 * widened resolution gate: reviewed rows are listed individually, seeded rows
 * are counted, and `--show-dropped-seeded` lists the seeded keys too.
 *
 * Hard rules: no node:* imports, no process.* in the library surface (the CLI
 * entry guard is the sole exception), async fs.
 */

import * as fs from "fs/promises";
import { parityConfig } from "../root.js";
import type { ParityConfig } from "../config.js";
import * as path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import { OUTPUT_DIR, ROOT_DIR, registerLabel } from "./config.js";
import { inScope, scopeMismatch, scopeOf } from "./scope.js";
import { loadLedgerScope, renderSkipped, skipLedgered } from "./bump-ledger.js";
import {
  type Artifact,
  type CallMismatchKey,
  type TagReceipt,
  type ExcludeEntry,
  compareKeys,
  compareShardKeys,
  diffAgainstBaseline,
  findDuplicateKeys,
  flattenArtifact,
  missingScope,
  reseed,
  rowsOfKind,
  type StaleTag,
} from "./call-mismatch-baseline.js";
import {
  listRegisterFiles,
  packageRegisterDirs,
  registerDirFor,
  pruneEmptyDirs,
  reportEmptyBaselines,
  reportNonCanonicalBaselines,
  serializeBaseline,
} from "./baseline-json.js";
import {
  NO_REGEN_FLAG,
  artifactIsStale,
  regenerateArtifact,
  shouldRegenerate,
  staleArtifactMessage,
} from "./gate-regen.js";
import {
  excessByPath,
  heldOutCounts,
  loadMarks,
  newlySeeded,
  nextMarks,
  renderExcess,
  droppedReviewed,
  droppedSeeded,
  renderDroppedReviewed,
  renderDroppedSeeded,
  DROPPED_SEEDED_KEYS_ARG,
  partitionSlack,
  renderAutoTightened,
  renderSlack,
  renderWriteSummary,
  slackByPath,
  tightenMarks,
  TIGHTEN_ARG,
  totalMark,
  unreviewedCounts,
  unreviewedEntries,
  writeMarks,
} from "./unreviewed-ratchet.js";
import { rubyMethodToTsIgnoringSkip, snakeToCamel } from "@blazetrails/parity/conventions";
import {
  DEFAULT_REASON,
  TAG,
  claimsPermanenceButNamesOwner,
  classifyReason,
} from "./missing-rails-call-tags.js";
import type { ApiManifest, ClassInfo, MethodInfo } from "@blazetrails/parity/types";

// The baseline is a directory of per-source-file JSON arrays (see header),
// not a single file. Each entry lives at packages/<pkg>/parity/call-mismatches-exclude/<package>/<tsFile
// with .ts→.json>.
/** Exported so the call-ARGUMENT gate reads the SAME tree (RFC 0095). */
export const BASELINE_DIRS: readonly string[] = packageRegisterDirs(
  "call-mismatches-exclude",
  parityConfig,
);
/** How a message names the baseline tree. */
export const BASELINE_LABEL = registerLabel("call-mismatches-exclude");

// Relative baseline path (under BASELINE_DIRS) for an entry, mirroring its
// source tree: <package>/<tsFile with .ts→.json>. Every artifact tsFile ends in
// `.ts`; guard anyway, because a path that kept a non-`.json` extension would be
// written but then skipped by the `.json` glob on reload — a silent round-trip
// data loss rather than a loud failure.
export function relPathFor(k: CallMismatchKey): string {
  if (!k.tsFile.endsWith(".ts")) {
    throw new Error(
      `call-mismatches baseline: tsFile ${JSON.stringify(k.tsFile)} does not end in ` +
        `".ts" (package ${k.package}); the split baseline maps <tsFile .ts→.json> and ` +
        "cannot place a non-.ts source.",
    );
  }
  return path.join(k.package, k.tsFile.replace(/\.ts$/, ".json"));
}
// Gates the full-surface artifact only — privates are advisory-only
// throughout the compare tooling.
const ARTIFACT_PATH = path.join(OUTPUT_DIR, "call-mismatches.json");

// Committed high-water marks for the unreviewed-reason counter (RFC 0083),
// sharded per source file exactly like the baseline above so the two trees
// share one merge-conflict boundary; see unreviewed-ratchet.ts.
export const MARK_DIRS: readonly string[] = packageRegisterDirs(
  "call-mismatches-unreviewed",
  parityConfig,
);
/** How a message names the unreviewed-mark tree. */
export const MARK_LABEL = registerLabel("call-mismatches-unreviewed");

export { DEFAULT_REASON } from "./missing-rails-call-tags.js";

/** What a new finding is told to do; `parity explain` prints it too. */
export const FIX =
  "A ported TS body omits a call Rails makes (population). Implement the " +
  "call, or — if it is satisfied by a different path — add it (with a " +
  "one-line reason) to its per-source baseline file under\n  " +
  `${BASELINE_LABEL}/  (<package>/<tsFile .ts→.json>).\n`;

export const description = "gate the call-set ratchet (--report, --unreviewed, --write, --tighten)";

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await fs.readFile(file, "utf-8")) as T;
}

// Concatenate every per-file baseline array under `dir` into one merged,
// deterministically-sorted list. Duplicate-key and partial-scope guards then
// run across the merged set exactly as they did against the monolith.
export async function loadSplitBaseline(dirs: readonly string[]): Promise<ExcludeEntry[]>;
export async function loadSplitBaseline(
  dirs: readonly string[],
  root: string,
  config: ParityConfig,
): Promise<ExcludeEntry[]>;
export async function loadSplitBaseline(
  dirs: readonly string[],
  root: string = ROOT_DIR,
  config: ParityConfig = parityConfig,
): Promise<ExcludeEntry[]> {
  const merged: ExcludeEntry[] = [];
  for (const { file } of await listRegisterFiles(dirs, config, root)) {
    merged.push(...(await readJson<ExcludeEntry[]>(file)));
  }
  return sortKeys(merged);
}

/** The committed CALL-SET baseline, merged across its split files. A shard also
 *  holds the same file's call-argument rows (RFC 0095), which would read as
 *  stale here; RFC 0084's debt metric is exactly what this filter keeps.
 *  @internal */
export async function loadBaseline(): Promise<ExcludeEntry[]> {
  return rowsOfKind(await loadSplitBaseline(BASELINE_DIRS), "calls");
}

/** The other dimensions' rows, which a reseed must write back untouched:
 *  `--write` rebuilds each shard from this gate's population alone, so without
 *  them the first call-set reseed would delete every call-argument (RFC 0095)
 *  and ruby-compat (RFC 0129) row. */
export async function loadForeignRows(): Promise<ExcludeEntry[]> {
  const all = await loadSplitBaseline(BASELINE_DIRS);
  return [...rowsOfKind(all, "args"), ...rowsOfKind(all, "rubyCompat")];
}

// Repartition the reseeded baseline back across the split files under `dir`.
// Writes one sorted array per (package, tsFile), creating parent dirs and
// brand-new files for newly-flagged sources; deletes any pre-existing baseline
// file whose entries all converged to zero (never leaving a `[]`), then prunes
// parent directories emptied by those deletions. A post-reseed git diff
// therefore reflects only real baseline changes.
export async function writeSplitBaseline(
  entries: ExcludeEntry[],
  dirs: readonly string[],
): Promise<void>;
export async function writeSplitBaseline(
  entries: ExcludeEntry[],
  dirs: readonly string[],
  root: string,
  config: ParityConfig,
): Promise<void>;
export async function writeSplitBaseline(
  entries: ExcludeEntry[],
  dirs: readonly string[],
  root: string = ROOT_DIR,
  config: ParityConfig = parityConfig,
): Promise<void> {
  const byFile = new Map<string, ExcludeEntry[]>();
  for (const e of entries) {
    const rel = relPathFor(e);
    (byFile.get(rel) ?? byFile.set(rel, []).get(rel)!).push(e);
  }

  const existing = new Set((await listRegisterFiles(dirs, config, root)).map((f) => f.file));

  for (const [rel, arr] of byFile) {
    const dest = path.join(registerDirFor(rel, dirs, config, root), rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, serializeBaseline([...arr].sort(compareShardKeys)));
    existing.delete(dest);
  }

  // Whatever remains in `existing` no longer has any entries — delete it.
  for (const file of existing) await fs.rm(file);
  for (const dir of dirs) await pruneEmptyDirs(dir);
}

async function loadArtifact(): Promise<Artifact> {
  const exists = await fs.access(ARTIFACT_PATH).then(
    () => true,
    () => false,
  );
  if (!exists) {
    throw new Error(
      `Missing ${path.relative(ROOT_DIR, ARTIFACT_PATH)} — run \`pnpm exec tsx ` +
        "packages/parity/lib/api-compare/compare.ts --calls` (or `pnpm parity:api --calls`) first to write it.",
    );
  }
  return readJson<Artifact>(ARTIFACT_PATH);
}

// Emission order for every baseline file (and every console listing): the
// shared code-unit `compareKeys` order documented in call-mismatch-baseline.ts.
function sortKeys<T extends CallMismatchKey>(entries: T[]): T[] {
  return [...entries].sort(compareKeys);
}

const TS_API_PATH = path.join(OUTPUT_DIR, "ts-api.json");

export type CauseBucket =
  | "same-file candidate takes args"
  | "same-file zero-arg member"
  | "candidate elsewhere in package"
  | "candidate not in package";

export interface MemberSite {
  file: string;
  takesArgs: boolean;
}

export type TsMemberIndex = Map<string, Map<string, MemberSite[]>>;

function addSite(index: Map<string, MemberSite[]>, m: MethodInfo, fallbackFile: string): void {
  // On a synthesized mixin pseudo-module the member is usually declared in a
  // different file than the one the pseudo-module is keyed under, so
  // `declaredIn` — when present — is the only correct attribution.
  const file = m.declaredIn ?? m.file ?? fallbackFile;
  if (!file) return;
  const sites = index.get(m.name) ?? index.set(m.name, []).get(m.name)!;
  sites.push({ file, takesArgs: m.params.length > 0 });
}

export function indexTsMembers(manifest: ApiManifest): TsMemberIndex {
  const out: TsMemberIndex = new Map();
  for (const [pkg, info] of Object.entries(manifest.packages)) {
    const byName = new Map<string, MemberSite[]>();
    const containers: ClassInfo[] = [
      ...Object.values(info.classes ?? {}),
      ...Object.values(info.modules ?? {}),
    ];
    for (const c of containers) {
      for (const m of [...c.instanceMethods, ...c.classMethods]) addSite(byName, m, c.file ?? "");
    }
    for (const [file, fns] of Object.entries(info.fileFunctions ?? {})) {
      for (const m of fns) addSite(byName, m, file);
    }
    out.set(pkg, byName);
  }
  return out;
}

export function tsCandidatesFor(call: string): string[] {
  return [...new Set([...(rubyMethodToTsIgnoringSkip(call) ?? []), snakeToCamel(call)])];
}

export function bucketFor(key: CallMismatchKey, index: TsMemberIndex): CauseBucket {
  const byName = index.get(key.package);
  const sites = byName ? tsCandidatesFor(key.call).flatMap((n) => byName.get(n) ?? []) : [];
  if (sites.length === 0) return "candidate not in package";
  const sameFile = sites.filter((s) => s.file === key.tsFile);
  if (sameFile.length === 0) return "candidate elsewhere in package";
  return sameFile.some((s) => s.takesArgs)
    ? "same-file candidate takes args"
    : "same-file zero-arg member";
}

export function tally<T>(items: readonly T[], keyFn: (item: T) => string): [string, number][] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = keyFn(item);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

export function section(title: string, rows: [string, number][], top?: number): string {
  const shown = top === undefined ? rows : rows.slice(0, top);
  const head =
    rows.length > shown.length
      ? `${title} (top ${shown.length} of ${rows.length})`
      : `${title} (${rows.length})`;
  const width = Math.max(0, ...shown.map(([k]) => k.length));
  return [
    `\n${head}`,
    ...shown.map(([k, n]) => `  ${k.padEnd(width)}  ${String(n).padStart(5)}`),
  ].join("\n");
}

/** The STALE-tag half of the only-shrink contract, rendered for the console;
 *  null when every `@missingRailsCall` tag still suppresses a live flag. */
export function renderStaleTags(staleTags: StaleTag[]): string | null {
  if (staleTags.length === 0) return null;
  return [
    `\ncall-mismatches ratchet: ${staleTags.length} STALE ${TAG} tag(s) whose call is ` +
      "no longer flagged.",
    "A justification only shrinks, exactly like a baseline entry: the TS body now makes " +
      "the call, so delete the tag from its JSDoc block (or run `pnpm parity:api:build --package " +
      "<pkg>`, which drops it for you).\n",
    ...staleTags.map((t) => `  - ${t.package}  ${t.tsFile}  ${t.tsName}  ${t.call}`),
  ].join("\n");
}

/** One baseline row, identified without its `call`. */
export interface RowRef {
  package: string;
  tsFile: string;
  rubyName: string;
}

export interface ReasonCategory {
  /** `--set-reason <name>`. */
  name: string;
  /** The reason text written to every matched row. */
  reason: string;
  /** Ruby call names in the class. */
  calls: string[];
  /** When present, the rows the category applies to, named outright. */
  rows?: RowRef[];
  /** The audit evidence that vetted the class — printed by `--dry-run`. */
  note: string;
}

/**
 * The `--set-reason` category table: each entry is a NAMED PREDICATE over
 * baseline rows plus the one reason text a cluster audit vetted for it. The
 * table lives in the source, not on the command line, so the rationale is
 * reviewable in a diff instead of lost in a shell history.
 *
 * A call-name-only predicate is UNSAFE for any name that also exists on
 * `Relation` or an association proxy: `except`, `merge!`, `size`, `first` and
 * `any?` all flag both as Ruby Hash/Array idioms and as real query-modifier
 * drops, so a class reason keyed on the name alone would bless dropping a
 * query modifier. A category therefore either restricts itself to the rows it
 * names outright (`rows`) or records in `note` that its call has no such
 * homonym.
 */
export const REASON_CATEGORIES: ReasonCategory[] = [
  {
    name: "mutex-sync-body",
    calls: ["synchronize"],
    reason:
      "Ruby guards the body with Mutex#synchronize; the ported body is fully " +
      "synchronous — it has no yield point, so run-to-completion supplies what the " +
      "mutex supplies and the port has no analogue call.",
    note:
      "2026-08-08 mutex/monitor audit, Tier 1. All 32 Ruby call sites in the class " +
      "were read and every one is a Mutex/Monitor/MonitorMixin; these rows are the " +
      "subset whose TS body was then re-checked and found to contain no `await`. " +
      "`synchronize` has no Relation homonym, but the rows are named outright anyway " +
      "because the tiering splits the call three ways and only Tier 1's warrant is " +
      "this text: Tier 2 (flush, discard!, clear_reloadable_connections, " +
      "discard_pool!) awaits AFTER a synchronous core mutation — same conclusion, " +
      "different warrant; Tier 3 awaits INSIDE the critical section, where the reason " +
      "is false (0084-wide-call-set-burndown/" +
      "port-async-critical-sections-for-mutex-guarded-lifecycle); and the queue.ts " +
      "rows converge instead, since queue.ts already defines a faithful pass-through " +
      "`synchronize(_queue, block)` that nothing calls.",
    rows: [
      {
        package: "activerecord",
        tsFile: "attribute-methods.ts",
        rubyName: "define_attribute_methods",
      },
      {
        package: "activerecord",
        tsFile: "attribute-methods.ts",
        rubyName: "undefine_attribute_methods",
      },
      { package: "activerecord", tsFile: "model-schema.ts", rubyName: "load_schema" },
      { package: "activerecord", tsFile: "relation/delegation.ts", rubyName: "generate_method" },
      {
        package: "activerecord",
        tsFile: "connection-adapters/abstract/connection-pool/reaper.ts",
        rubyName: "register_pool",
      },
      ...["checkin", "checkout", "disconnect", "reap", "remove", "stat"].map((rubyName) => ({
        package: "activerecord",
        tsFile: "connection-adapters/abstract/connection-pool.ts",
        rubyName,
      })),
    ],
  },
  {
    name: "mutex-sync-core-async-drain",
    calls: ["synchronize"],
    reason:
      "Ruby guards the body with Mutex#synchronize; the ported body mutates pool " +
      "state in a fully synchronous core and only then awaits the drains that " +
      "core returns, so no other body observes an intermediate state and the " +
      "mutex has no analogue call. The invariant a later refactor must not break " +
      "is that every state mutation precedes the first await.",
    note:
      "2026-08-08 mutex/monitor audit, Tier 2 (addendum). Tier 1's text is false " +
      "here: these four bodies DO have yield points. Each was re-read against its " +
      "Rails counterpart (connection_pool.rb flush / discard! / " +
      "clear_reloadable_connections, pool_config.rb discard_pool!) and is an " +
      "`await Promise.all(<sync core>())` one-liner over a private core " +
      "(`_flush`, `_discardBang`, `_clearReloadableConnections`, " +
      "`_discardPoolBangSync`) that performs the whole mutation before returning " +
      "the pending async `driver.close()` drains. Named outright rather than keyed " +
      "on the call name, which the tiering splits three ways — see " +
      "mutex-sync-body's note.",
    rows: [
      ...["flush", "discard!", "clear_reloadable_connections"].map((rubyName) => ({
        package: "activerecord",
        tsFile: "connection-adapters/abstract/connection-pool.ts",
        rubyName,
      })),
      {
        package: "activerecord",
        tsFile: "connection-adapters/pool-config.ts",
        rubyName: "discard_pool!",
      },
    ],
  },
];

export function findCategory(name: string): ReasonCategory | undefined {
  return REASON_CATEGORIES.find((c) => c.name === name);
}

export function matchesCategory(cat: ReasonCategory, key: CallMismatchKey): boolean {
  if (!cat.calls.includes(key.call)) return false;
  if (cat.rows === undefined) return true;
  return cat.rows.some(
    (r) => r.package === key.package && r.tsFile === key.tsFile && r.rubyName === key.rubyName,
  );
}

export interface SetReasonResult {
  next: ExcludeEntry[];
  /** Rows whose reason this run rewrote. */
  matched: ExcludeEntry[];
  /** Rows the predicate matched but that already carry a reviewed reason. */
  skipped: ExcludeEntry[];
}

/**
 * Rewrite the reason of every row `cat` matches. A row already carrying a
 * non-default reason is SKIPPED unless `force`: that reason is someone's
 * per-entry finding and must not be flattened into a class reason by accident.
 * A row already carrying this category's own text is neither matched nor
 * skipped — re-running the mode is a no-op.
 */
export function applyReason(
  entries: ExcludeEntry[],
  cat: ReasonCategory,
  force: boolean,
  defaultReason: string = DEFAULT_REASON,
): SetReasonResult {
  const matched: ExcludeEntry[] = [];
  const skipped: ExcludeEntry[] = [];
  const next = entries.map((e) => {
    if (!matchesCategory(cat, e) || e.reason === cat.reason) return e;
    if (e.reason !== defaultReason && !force) {
      skipped.push(e);
      return e;
    }
    const rewritten = { ...e, reason: cat.reason };
    matched.push(rewritten);
    return rewritten;
  });
  return { next, matched, skipped };
}

export function renderSetReason(
  cat: ReasonCategory,
  result: SetReasonResult,
  dryRun: boolean,
): string {
  const byShard = tally(result.matched, (e) => relPathFor(e));
  const lines = [
    `call-mismatches --set-reason ${cat.name}: ${result.matched.length} row(s) ` +
      `${dryRun ? "would be rewritten" : "rewritten"} across ${byShard.length} shard(s)`,
    `  evidence: ${cat.note}`,
    `  reason:   ${cat.reason}`,
    ...byShard.map(([rel, n]) => `  ${rel}  ${n}`),
  ];
  if (result.skipped.length > 0) {
    lines.push(
      `\n  skipped ${result.skipped.length} row(s) already carrying a reviewed reason ` +
        "(pass --force to overwrite):",
      ...sortKeys(result.skipped).map(
        (e) => `  ~ ${e.package}  ${e.tsFile}  ${e.rubyName}  ${e.call}`,
      ),
    );
  }
  return lines.join("\n");
}

export function unreviewedCount(entries: ExcludeEntry[]): number {
  return unreviewedEntries(entries, DEFAULT_REASON).length;
}

/**
 * The call-site receipts (`@missingRailsCall` / `@missingRailsArgs`), grouped
 * by the permanence claim their reason opens with — the report half of the
 * receipt contract (RFC 0099).
 *
 * A receipt takes its deviation off the baseline, so it leaves the row count
 * the baselines are measured by. Without this section a CONVERGEABLE receipt is
 * as invisible as a PERMANENT one and never surfaces as work again, which is
 * exactly the failure `parity:api:extra` fixed for `@noRailsEquivalent` by
 * printing its own permanence tally (extra-surface.ts).
 */
export function receiptsSection(title: string, receipts: readonly TagReceipt[]): string {
  const claim = (r: TagReceipt): string => classifyReason(r.reason ?? "");
  return (
    section(title, tally(receipts, claim)) +
    "\n" +
    section(
      `${title} — CONVERGEABLE by file`,
      tally(
        receipts.filter((r) => claim(r) === "convergeable"),
        (r) => `${r.package}/${r.tsFile} ${r.tsName} ${r.call}`,
      ),
    ) +
    "\n" +
    section(
      `${title} — PERMANENT but names a convergence owner`,
      tally(
        receipts.filter((r) => claimsPermanenceButNamesOwner(r.reason ?? "")),
        (r) => `${r.package}/${r.tsFile} ${r.tsName} ${r.call}`,
      ),
    )
  );
}

export function renderReport(
  entries: ExcludeEntry[],
  index: TsMemberIndex | undefined,
  top: number,
  mark?: number,
  receipts: readonly TagReceipt[] = [],
): string {
  const files = new Set(entries.map((e) => `${e.package} ${e.tsFile}`)).size;
  const parts = [
    `call-mismatches report: ${entries.length} entr(ies) across ${files} file(s)`,
    `  unreviewed (reason still the seeded default): ${unreviewedCount(entries)} of ${entries.length}` +
      (mark === undefined ? "" : ` — high-water mark ${mark}`),
    section(
      "By package",
      tally(entries, (e) => e.package),
    ),
    section(
      "By file",
      tally(entries, (e) => `${e.package}/${e.tsFile}`),
      top,
    ),
    section(
      "By Ruby call name",
      tally(entries, (e) => e.call),
      top,
    ),
  ];
  parts.push(receiptsSection("Call-site receipts by permanence claim", receipts));
  parts.push(
    index === undefined
      ? `\nBy cause bucket: SKIPPED — ${path.relative(ROOT_DIR, TS_API_PATH)} is missing ` +
          "(run `pnpm parity:api` first)."
      : section(
          "By cause bucket",
          tally(entries, (e) => bucketFor(e, index)),
        ),
  );
  return parts.join("\n");
}

async function readJsonIfPresent<T>(file: string): Promise<T | undefined> {
  try {
    return await readJson<T>(file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw e;
  }
}

/**
 * Map repo-relative paths out of a `git diff` onto mark shard paths
 * (`<package>/<tsFile .ts→.json>`).
 *
 * Both trees are keyed the same way, so a diff that rewrites the EXCLUDE shard
 * (deleting a converged row — the usual way into a stale mark) names the same
 * shard as one that rewrites the mark itself. Anything outside the two trees
 * is not a shard and is dropped.
 */
export function shardsFromDiffPaths(paths: readonly string[]): Set<string> {
  const roots = [...BASELINE_DIRS, ...MARK_DIRS].map((d) => `${path.relative(ROOT_DIR, d)}/`);
  const out = new Set<string>();
  for (const p of paths) {
    const root = roots.find((r) => p.startsWith(r));
    if (root !== undefined && p.endsWith(".json")) out.add(p.slice(root.length));
  }
  return out;
}

/**
 * Repo-relative paths this branch's diff touches: everything since the
 * merge-base with `origin/main`, plus the uncommitted working tree (a converged
 * row is usually deleted but not yet committed when the gate first runs).
 *
 * Every failure mode — no git, no `origin/main`, a shallow clone — resolves to
 * an EMPTY set, which auto-tightens nothing and leaves the gate exactly as it
 * was. This must never be the reason a gate passes.
 */
async function gitChangedPaths(): Promise<string[]> {
  const run = (args: string[]): Promise<string> =>
    new Promise((resolve) => {
      const child = spawn("git", args, { cwd: ROOT_DIR, stdio: ["ignore", "pipe", "ignore"] });
      let out = "";
      child.stdout.on("data", (c: Buffer) => (out += c.toString()));
      child.on("error", () => resolve(""));
      child.on("close", (code) => resolve(code === 0 ? out : ""));
    });
  const [committed, working] = await Promise.all([
    run(["diff", "--name-only", "--merge-base", "origin/main", "HEAD"]),
    run(["diff", "--name-only", "HEAD"]),
  ]);
  return `${committed}\n${working}`.split("\n").filter((l) => l.length > 0);
}

/**
 * `autoTighten` runs {@link partitionSlack}'s auto arm: a stale high-water mark
 * whose shard this branch's own diff already rewrites is lowered here instead of
 * costing a round on the one-command manual re-run. Every other stale shard
 * still fails. Callers pass `false` under CI, where the checkout is throwaway —
 * a write there would pass the gate over a stale COMMITTED mark and hand the
 * failure to whoever touches that shard next.
 */
export async function gate(
  write: boolean,
  showSeededKeys: boolean,
  autoTighten: boolean,
  scope: string | null = null,
): Promise<number> {
  const ledger = await loadLedgerScope();
  const allBaseline = await loadBaseline();
  const artifact = await loadArtifact();
  const { counted: current, skipped: skippedCurrent } = skipLedgered(
    flattenArtifact(artifact),
    ledger.ts,
  );
  const { counted: baseline, skipped: ledgeredBaseline } = skipLedgered(allBaseline, ledger.ts);
  const { counted: staleTags, skipped: skippedTags } = skipLedgered(
    artifact.staleTags ?? [],
    ledger.tsName,
  );
  console.log(
    renderSkipped(
      "call-mismatches ratchet",
      skippedCurrent.length + ledgeredBaseline.length + skippedTags.length,
    ),
  );

  const dups = findDuplicateKeys(allBaseline);
  if (dups.length > 0) {
    console.error(
      `\ncall-mismatches ratchet: ${dups.length} duplicate baseline key(s):\n` +
        dups.map((d) => `  ${d}`).join("\n"),
    );
    return 1;
  }

  // Determinism guard (RFC 0044): same partial-scope coverage check as the
  // shared machinery (see call-mismatch-baseline.ts header).
  if (scope !== null) {
    const mismatch = scopeMismatch("call-mismatches ratchet", artifact.packages, scope);
    if (mismatch !== null) {
      console.error(mismatch);
      return 1;
    }
  }
  const absent = scope === null ? missingScope(artifact) : [];
  if (absent.length > 0) {
    console.error(
      `\ncall-mismatches ratchet: artifact compared a PARTIAL scope — missing ` +
        `${absent.length} package(s): ${absent.join(", ")}.\n` +
        "It covers fewer packages than CI (an unfetched vendor source, a " +
        "`--package`-filtered run, or a stale artifact); reseeding or gating " +
        "from it would desync local vs CI. Regenerate the full surface:\n" +
        "  pnpm parity:api:calls:reseed   (or `API_COMPARE_FORCE=1 pnpm " +
        "parity:api --calls` then re-run this).\n",
    );
    return 1;
  }

  if (write) {
    const next = sortKeys([...reseed(current, baseline, DEFAULT_REASON), ...ledgeredBaseline]);
    await writeSplitBaseline([...next, ...(await loadForeignRows())], BASELINE_DIRS);
    console.log(`Wrote ${BASELINE_LABEL}/: ${next.length} baselined call mismatches`);

    const count = unreviewedCount(next);
    const newly = sortKeys(newlySeeded(next, allBaseline, DEFAULT_REASON));
    // Rows this reseed just seeded are held out of their own file's mark, so a
    // reseed can never buy unreviewed headroom (see unreviewed-ratchet.ts).
    const counts = unreviewedCounts(next, DEFAULT_REASON, relPathFor);
    const marks = nextMarks(heldOutCounts(counts, newly, relPathFor), await loadMarks(MARK_DIRS));
    await writeMarks(MARK_DIRS, marks);
    console.log(renderWriteSummary(count, newly, marks, MARK_LABEL));
    const dropped = renderDroppedReviewed(droppedReviewed(next, allBaseline, DEFAULT_REASON));
    if (dropped) console.log(dropped);
    const seeded = renderDroppedSeeded(
      droppedSeeded(next, allBaseline, DEFAULT_REASON),
      showSeededKeys,
    );
    if (seeded) console.log(seeded);
    return 0;
  }

  // The marks are committed and `--write`-generated like the split baseline
  // files, so they are held to the same canonical form.
  const files = [
    ...(await listRegisterFiles(BASELINE_DIRS, parityConfig)),
    ...(await listRegisterFiles(MARK_DIRS, parityConfig)),
  ].map((f) => f.file);
  if (await reportNonCanonicalBaselines(files, "call-mismatches ratchet")) return 1;
  if (await reportEmptyBaselines(files, "call-mismatches ratchet")) return 1;

  const { added, stale } = diffAgainstBaseline(current, inScope(baseline, scope));
  const staleTagReport = renderStaleTags(staleTags);
  if (staleTagReport) console.error(staleTagReport);

  const unreviewed = unreviewedCount(allBaseline);
  const counts = unreviewedCounts(allBaseline, DEFAULT_REASON, relPathFor);
  const marks = await loadMarks(MARK_DIRS);
  const markDir = MARK_LABEL;
  // Both arms are PER FILE: a review in one source can no longer pay for a
  // seeded row added in another, and one stale-high shard is enough to fail.
  const excess = excessByPath(counts, marks);
  if (excess.length > 0) console.error(renderExcess(excess, markDir));
  let slack = slackByPath(counts, marks);
  if (slack.length > 0 && autoTighten) {
    const { auto, blocked } = partitionSlack(slack, shardsFromDiffPaths(await gitChangedPaths()));
    if (auto.length > 0) {
      const next = tightenMarks(
        counts,
        marks,
        auto.map((d) => d.file),
      );
      await writeMarks(MARK_DIRS, next);
      for (const [file, max] of next) marks.set(file, max);
      console.error(renderAutoTightened(auto, markDir));
    }
    slack = blocked;
  }
  if (slack.length > 0) console.error(renderSlack(slack, markDir));

  if (added.length === 0 && stale.length === 0 && staleTags.length === 0) {
    if (excess.length > 0 || slack.length > 0) return 1;
    console.log(
      `call-mismatches ratchet: OK (${baseline.length} baselined, ` +
        `${unreviewed} unreviewed, ${marks.size} per-file mark(s) totalling ` +
        `${totalMark(marks)} tight)`,
    );
    return 0;
  }

  if (added.length > 0) {
    console.error(
      `\ncall-mismatches ratchet: ${added.length} NEW mismatch(es) not in the baseline.`,
    );
    console.error(FIX);
    for (const k of sortKeys(added)) {
      console.error(`  + ${k.package}  ${k.tsFile}  ${k.rubyName}  ${k.call}  (${relPathFor(k)})`);
    }
  }

  if (stale.length > 0) {
    console.error(
      `\ncall-mismatches ratchet: ${stale.length} STALE baseline entr(ies) that no longer flag.`,
    );
    console.error(
      "The baseline only shrinks. Remove the converged entr(ies) (or run " +
        "`--write` to reseed):\n",
    );
    for (const e of sortKeys(stale)) {
      console.error(`  - ${e.package}  ${e.tsFile}  ${e.rubyName}  ${e.call}`);
    }
  }

  return 1;
}

async function reportMain(top: number, unreviewedOnly: boolean): Promise<number> {
  const baseline = await loadBaseline();
  if (unreviewedOnly) {
    console.log(
      `call-mismatches: ${unreviewedCount(baseline)} of ${baseline.length} baselined ` +
        `entr(ies) still carry the seeded default reason (unreviewed); per-file high-water ` +
        `marks total ${totalMark(await loadMarks(MARK_DIRS))}.`,
    );
    return 0;
  }

  const entries = [...baseline];
  const artifact = await readJsonIfPresent<Artifact>(ARTIFACT_PATH);
  if (artifact === undefined) {
    console.log("(baseline only — the artifact is missing; run `pnpm parity:api --calls`)");
  } else {
    // Not-yet-baselined mismatches carry no reason, so they are reported in the
    // groupings without inflating the unreviewed-but-seeded count.
    const { added } = diffAgainstBaseline(flattenArtifact(artifact), baseline);
    entries.push(...added.map((k) => ({ ...k, reason: "" })));
    if (added.length > 0) console.log(`(including ${added.length} not-yet-baselined mismatch(es))`);
  }

  const manifest = await readJsonIfPresent<ApiManifest>(TS_API_PATH);
  console.log(
    renderReport(
      sortKeys(entries),
      manifest && indexTsMembers(manifest),
      top,
      totalMark(await loadMarks(MARK_DIRS)),
      artifact?.suppressed ?? [],
    ),
  );
  return 0;
}

/**
 * `--set-reason <category>`: rewrite the matched rows' reason through the
 * ordinary writeSplitBaseline/serializeBaseline path, then RESEED the sharded
 * unreviewed marks — every reason set lowers a shard's unreviewed count, which
 * `slackByPath` gates as a stale HIGH mark, so a mode that skipped the reseed
 * would leave the gate red by construction. It regenerates no artifact: the
 * mode rewrites reasons only, never the row set, so the gate's own run is what
 * re-derives the keys.
 */
async function setReasonMain(name: string, dryRun: boolean, force: boolean): Promise<number> {
  const cat = findCategory(name);
  if (cat === undefined) {
    console.error(
      `call-mismatches --set-reason: unknown category ${JSON.stringify(name)}. Defined:\n` +
        REASON_CATEGORIES.map((c) => `  ${c.name}`).join("\n"),
    );
    return 2;
  }

  const baseline = await loadBaseline();
  const result = applyReason(baseline, cat, force);
  console.log(renderSetReason(cat, result, dryRun));
  if (dryRun || result.matched.length === 0) return 0;

  await writeSplitBaseline(result.next, BASELINE_DIRS);
  const counts = unreviewedCounts(result.next, DEFAULT_REASON, relPathFor);
  const marks = nextMarks(counts, await loadMarks(MARK_DIRS));
  await writeMarks(MARK_DIRS, marks);
  console.log(
    `\nWrote ${BASELINE_LABEL}/ and reseeded ` +
      `${MARK_LABEL}/: ${unreviewedCount(result.next)} unreviewed, ` +
      `${marks.size} per-file mark(s) totalling ${totalMark(marks)}.`,
  );
  return 0;
}

/**
 * `--tighten [<shard>...]`: the narrow remedy for a STALE high-water mark.
 *
 * Lowers the named shards (all slack ones when none are named) to the
 * unreviewed count the CURRENT baseline carries, and writes nothing else — no
 * exclude row, no untouched shard. That is what an agent who converged a call
 * and deleted its baseline row by hand needs; `--write` is for a genuine
 * reseed, and CLAUDE.md forbids reaching for it here. It reads the baseline
 * only — the marks count baselined rows, so there is no artifact to regenerate.
 */
async function tightenMain(only: string[]): Promise<number> {
  const baseline = await loadBaseline();
  const counts = unreviewedCounts(baseline, DEFAULT_REASON, relPathFor);
  const marks = await loadMarks(MARK_DIRS);
  const markDir = MARK_LABEL;

  const unknown = only.filter((f) => !marks.has(f));
  if (unknown.length > 0) {
    console.error(`call-mismatches --tighten: no such shard under ${markDir}/: ${unknown}`);
    return 2;
  }

  const next = tightenMarks(counts, marks, only.length > 0 ? only : undefined);
  const lowered = [...next].filter(([file, max]) => max !== marks.get(file));
  if (lowered.length === 0) {
    console.log(`call-mismatches --tighten: nothing to tighten (${markDir}/ is already tight).`);
    return 0;
  }

  await writeMarks(MARK_DIRS, next);
  console.log(
    `Tightened ${lowered.length} shard(s) under ${markDir}/ ` +
      `(now ${next.size} mark(s) totalling ${totalMark(next)}):\n` +
      lowered
        .map(([file, max]) => `  - ${file}  mark ${marks.get(file)} → ${max}`)
        .sort()
        .join("\n"),
  );
  return 0;
}

/** Shard paths after `--tighten`, stopping at the next flag; none = every stale shard. */
export function parseTighten(argv: string[]): string[] {
  const i = argv.indexOf(TIGHTEN_ARG);
  if (i === -1) return [];
  const rest = argv.slice(i + 1);
  const end = rest.findIndex((a) => a.startsWith("--"));
  return end === -1 ? rest : rest.slice(0, end);
}

/**
 * The `--set-reason <cat>` / `--set-reason=<cat>` category name, or undefined
 * when the mode was not asked for. A missing value reads as `""`, which names
 * no category, so the caller lists the table instead of silently consuming the
 * following flag as a name.
 */
export function parseSetReason(argv: string[]): string | undefined {
  const inline = argv.find((a) => a.startsWith("--set-reason="));
  if (inline !== undefined) return inline.slice("--set-reason=".length);
  const i = argv.indexOf("--set-reason");
  if (i === -1) return undefined;
  const next = argv[i + 1];
  return next === undefined || next.startsWith("--") ? "" : next;
}

export function parseTop(argv: string[], fallback: number): number {
  const raw = argv.find((a) => a.startsWith("--top="))?.slice("--top=".length);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`--top expects a positive integer, got ${JSON.stringify(raw)}`);
  }
  return n;
}

export async function main(argv: string[] = []): Promise<number> {
  const unreviewed = argv.includes("--unreviewed");
  if (argv.includes(TIGHTEN_ARG)) return await tightenMain(parseTighten(argv));
  const setReason = parseSetReason(argv);
  if (setReason !== undefined) {
    return await setReasonMain(setReason, argv.includes("--dry-run"), argv.includes("--force"));
  }
  if (!argv.includes("--report") && !unreviewed) {
    if (shouldRegenerate(argv, process.env)) {
      console.log("Regenerating output/call-mismatches.json (compare.ts --calls)…");
      try {
        await regenerateArtifact(process.env, ["--calls"]);
      } catch (e) {
        console.error(
          `\ncall-mismatches ratchet: could not regenerate the artifact: ${
            (e as Error).message
          }\n` + `Re-run with ${NO_REGEN_FLAG} to gate against the artifact already on disk.\n`,
        );
        return 2;
      }
    } else if (await artifactIsStale(ARTIFACT_PATH)) {
      console.error(staleArtifactMessage("call-mismatches ratchet", ARTIFACT_PATH));
      return 2;
    }
    return await gate(
      argv.includes("--write"),
      argv.includes(DROPPED_SEEDED_KEYS_ARG),
      !process.env.CI,
      scopeOf(argv),
    );
  }
  let top: number;
  try {
    top = parseTop(argv, 20);
  } catch (e) {
    console.error(`call-mismatches report: ${(e as Error).message}`);
    return 2;
  }
  return await reportMain(top, unreviewed);
}

if (path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1] ?? "")) {
  process.exit(await main(process.argv.slice(2)));
}
