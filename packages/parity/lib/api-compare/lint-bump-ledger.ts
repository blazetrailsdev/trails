#!/usr/bin/env -S pnpm exec tsx
/**
 * CI gate for the bump ledger (RFC 0191 § 3), run in `rails-comparison` after
 * the API comparison writes output/body-hashes.json. Reds on:
 *
 *   - a row whose pin matches the active digest (stale: the pair was re-pinned);
 *   - a row with no matched pair (no pin, or a kind its pair no longer has);
 *   - a row added by a PR that does not change its source's `ref` in
 *     `vendor/sources.lock.json`;
 *   - on a PR that does change a `ref`, any difference from the seed: the
 *     base's pins diffed against the head's digests (the dry run's
 *     `pairSeed`), less what the PR re-pinned or pruned. The base's pins were
 *     taken at the old ref, so no old tree is fetched;
 *   - a PR forked before the `ref` it is tested against that edits
 *     `packages/<pkg>/parity/body-pins.json`: its pins were taken at the old ref.
 *
 * The artifact, pins and ledger are the tested tree's; which rows and pins the
 * PR adds is read between the revisions `resolveRevisions` names, and a
 * merge base it cannot resolve is red.
 *
 * Hard rules: no node:* imports, no process.* outside the entry guard, async
 * fs only, no third-party runtime deps.
 */

import { execFile } from "child_process";
import * as path from "path";
import { fileURLToPath } from "url";
import { promisify } from "util";
import { SOURCES } from "../vendored.js";
import { OUTPUT_DIR, ROOT_DIR, registerLabel } from "./config.js";
import { unreadableArtifactMessage } from "./gate-regen.js";
import { manifestPaths, keyOf, loadArtifact, loadManifest, loadManifestAt } from "./body-pins.js";
import {
  type LedgerProblem,
  type LedgerRow,
  type Lock,
  addedRows,
  carrySeed,
  forkedBeforeRef,
  bumpOf,
  resolveRevisions,
  checkRows,
  ledgerDir,
  liveRows,
  loadLedgers,
  seedDiff,
  sourceOf,
  summaryLine,
} from "./bump-ledger.js";

export const description =
  "gate the bump ledger: a touched unit with a ledger row must be re-pinned";

const LOCK = "vendor/sources.lock.json";

async function git(args: string[]): Promise<string | null> {
  try {
    const { stdout } = await promisify(execFile)("git", args, {
      cwd: ROOT_DIR,
      maxBuffer: 1 << 28,
    });
    return stdout;
  } catch {
    return null;
  }
}

async function showJson<T>(rev: string, file: string, fallback: T): Promise<T> {
  const text = await git(["show", `${rev}:${file}`]);
  return text === null ? fallback : (JSON.parse(text) as T);
}

async function showLedger(rev: string, source: string): Promise<LedgerRow[]> {
  const dir = path.relative(ROOT_DIR, ledgerDir(source));
  const listing = await git(["ls-tree", "--name-only", `${rev}:${dir}`]);
  if (listing === null)
    return showJson<LedgerRow[]>(rev, `${path.dirname(dir)}/${source}.json`, []);
  const files = listing.split("\n").filter((f) => f.endsWith(".json"));
  const shards = await Promise.all(files.map((f) => showJson<LedgerRow[]>(rev, `${dir}/${f}`, [])));
  return shards.flat();
}

function describe(p: LedgerProblem): string {
  const where = `${p.row.package}  ${p.row.rubyFile}:${p.row.rubyName}`;
  switch (p.problem) {
    case "stale":
      return `  stale      ${where} — its pin matches the active digest; delete the row`;
    case "unmatched":
      return `  unmatched  ${where} — no pin names this pair`;
    case "kind":
      return `  kind       ${where} — kind "${p.row.kind}" does not match the pair`;
    case "unbumped":
      return `  added      ${where} — this PR does not change ${sourceOf(p.row.package)}'s ref in ${LOCK}`;
    case "seed":
      return `  seed       ${where} (${p.row.kind} ${p.row.from} → ${p.row.to}) — differs from the recomputed seed`;
  }
}

export async function main(argv: string[]): Promise<number> {
  const i = argv.indexOf("--base");
  const baseBranch = i >= 0 ? argv[i + 1] : "origin/main";
  const unreadable = await unreadableArtifactMessage(
    "bump-ledger gate",
    path.join(OUTPUT_DIR, "body-hashes.json"),
    process.env,
  );
  if (unreadable !== null) {
    console.error(unreadable);
    return 1;
  }
  const ledgers = await loadLedgers();
  for (const s of SOURCES) console.log(summaryLine(s.name, ledgers.get(s.name) ?? []));
  const revs = await resolveRevisions(git, baseBranch);
  if ("error" in revs) {
    console.error(`\n${revs.error}\n`);
    return 1;
  }
  const empty: Lock = { sources: {} };
  const [forkLock, baseLock, headLock] = await Promise.all(
    [revs.fork, revs.base, revs.head].map((rev) => showJson<Lock>(rev, LOCK, empty)),
  );
  const errors: string[] = [];
  const pinsDiff = await git([
    "diff",
    "--name-only",
    revs.fork,
    revs.head,
    "--",
    ...manifestPaths(),
  ]);
  const moved = forkedBeforeRef(forkLock, baseLock, (pinsDiff ?? "").trim() !== "");
  if (moved.length > 0) {
    errors.push(
      `body-pins: this PR edits ${registerLabel("body-pins.json", "*")} but forked before ${moved.join(", ")} moved its ref ` +
        `in ${LOCK}. Its pins were taken at the old ref: rebase onto main and re-pin.`,
    );
  }

  const artifact = await loadArtifact();
  const pins = await loadManifest();
  const problems: LedgerProblem[] = [];
  for (const rows of ledgers.values()) problems.push(...checkRows(rows, pins, artifact.hashes));

  const { pairSeed } = await import("../bump-dry-run/ledger.js");
  for (const s of SOURCES) {
    const [fork, base, head] = await Promise.all(
      [revs.fork, revs.base, revs.head].map((rev) => showLedger(rev, s.name)),
    );
    const bump = bumpOf(s.name, forkLock, baseLock, headLock);
    if (bump.kind === "none") {
      for (const row of addedRows([...fork, ...base], head))
        problems.push({ row, problem: "unbumped" });
      continue;
    }
    if (bump.kind === "rebase") {
      errors.push(
        `bump-ledger gate: this PR moves ${s.name}'s ref, which main also moved since the ` +
          "fork. Rebase onto main and recompute the ledger seed.",
      );
      continue;
    }
    const { from, to } = bump;
    const names = new Set(s.packages.map((p) => p.name));
    const basePins = (await loadManifestAt(git, revs.base)).filter((p) => names.has(p.package));
    const hashes = artifact.hashes.filter((h) => names.has(h.package));
    const current = new Map(hashes.map((h) => [keyOf(h), h.digest]));
    const seed = liveRows(pairSeed(basePins, hashes, from, to), pins, current);
    const bodyRows = (ledgers.get(s.name) ?? []).filter(
      (r) => r.kind !== "signature" && r.kind !== "constant" && r.kind !== "member",
    );
    problems.push(...seedDiff(bodyRows, carrySeed(seed, base)));
  }

  if (problems.length > 0) {
    errors.push(
      `bump-ledger gate: ${problems.length} problem row(s) in vendor/<source>/bump-ledger/pairs/<package>.json:\n` +
        problems.map(describe).join("\n"),
    );
  }
  if (errors.length > 0) {
    console.error(`\n${errors.join("\n\n")}\n`);
    return 1;
  }
  const total = [...ledgers.values()].reduce((n, r) => n + r.length, 0);
  console.log(`bump-ledger gate: OK (${total} ledger row(s))`);
  return 0;
}

async function runAsScript(): Promise<void> {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : "";
  if (path.resolve(self) !== invoked) return;
  process.exit(await main(process.argv.slice(2)));
}

runAsScript().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
