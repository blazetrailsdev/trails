/**
 * Only-shrink counter for UNREVIEWED ratchet baseline entries (RFC 0083).
 *
 * The call-mismatch ratchet (lint-call-mismatches.ts) counts ENTRIES:
 * it moves only when a call converges and the row disappears. But 92.7% of the
 * baseline still carries the verbatim `DEFAULT_REASON` seed written when the
 * ratchet landed — those rows have never been looked at, and an agent who reads
 * one and writes a real reason for it makes no measurable progress against the
 * entry ratchet.
 *
 * This is the second ratchet: a committed high-water mark on the number of
 * entries whose `reason` is still the seed string. Replacing a seeded reason
 * with a reviewed one lowers the count; `--write` lowers the mark to match and
 * never raises it.
 *
 * ── The mark is SHARDED, one file per source ────────────────────────────────
 * It is not one number: it mirrors the split exclude baseline exactly, at
 * `call-mismatches-unreviewed/<package>/<tsFile with .ts→.json>`, each
 * file holding `{"max": N}` for that ONE source file. A single repo-wide
 * `{"max": N}` made every PR that reviewed a reason rewrite the same file, so
 * any two concurrent PRs conflicted on it — a serialization point for the whole
 * repo. Sharded, a PR converging relation.ts touches only relation.json's mark.
 *
 * Every rule below binds PER FILE: each source's count is compared against its
 * own mark, `--write` lowers each mark independently, and a source whose mark
 * reaches 0 has its file deleted rather than left as `{"max": 0}` (same rule as
 * the exclude tree, so a post-reseed diff shows only real changes). The
 * aggregate the gate reports is the SUM of the shards.
 *
 * ── Why newly-seeded rows are held out ──────────────────────────────────────
 * A reseed gives every genuinely-new mismatch the default reason. If those
 * counted toward the lowered mark, an agent could reseed a batch of fresh
 * unreviewed rows into the mark and the counter would report progress that
 * never happened. So `--write` lowers each file's mark using only the rows that
 * were ALREADY in that file's baseline, and lists the newly-seeded keys
 * separately. The gate then fails on the excess until those rows carry a real
 * reason.
 *
 * ── What the gate actually enforces (and what it does not) ──────────────────
 * The gate arm is aggregate WITHIN each source file: it compares one number per
 * file, that file's unreviewed count, against that file's mark. It holds no
 * record of WHICH keys were seeded when the mark was set — that would mean
 * committing a second ~270KB mirror of the seeded keys, duplicating data the
 * baseline already carries. (Sharding tightens the old repo-wide arm: a review
 * in one file can no longer pay for a seeded row added in another.)
 *
 * The per-key rule therefore binds only through `--write`, which does have both
 * states in hand: reseeding after adding a mismatch lowers the mark by the
 * newly-seeded rows, so the gate goes red until they are given real reasons.
 * A HAND-EDITED baseline is caught only in aggregate: adding one row with the
 * seed string while reviewing one old row OF THE SAME SOURCE FILE leaves that
 * file's count unchanged, and the gate passes. That swap is a strictly-neutral
 * trade (unreviewed debt is conserved, never grown), which is the contract to
 * rely on — not "every new entry is individually forced to carry a real
 * reason". The reviewer of the baseline diff is what enforces the stronger
 * rule; this counter guarantees only that no file's total ever rises.
 *
 * Hard rules: no node:* imports, no process.*, async fs.
 */
import * as fs from "fs/promises";
import parityConfig from "../../../../parity.config.js";
import type { ParityConfig } from "../config.js";
import * as path from "path";
import {
  listRegisterFiles,
  pruneEmptyDirs,
  registerDirFor,
  serializeBaseline,
} from "./baseline-json.js";
import { keyOf, type CallMismatchKey, type ExcludeEntry } from "./call-mismatch-baseline.js";
import { ROOT_DIR } from "./config.js";

export interface UnreviewedMark {
  max: number;
}

/**
 * The sharded mark: one `{"max": N}` per source file, keyed by the SAME
 * relative path the split exclude baseline uses (`<package>/<tsFile .ts→.json>`).
 * Sources with no unreviewed rows are absent from the map — and from disk.
 */
export type MarkSet = Map<string, number>;

/** One source file's standing against its own shard, as the gate arms report it. */
export interface MarkDelta {
  /** The shard's `<package>/<tsFile .ts→.json>` path. */
  file: string;
  /** Baselined entries in that source still carrying the seed reason. */
  count: number;
  /** That source's committed high-water mark; 0 when it has no shard. */
  mark: number;
}

/** Sum of the shards: the one number the console reports as the total. */
export function totalMark(marks: MarkSet): number {
  let sum = 0;
  for (const n of marks.values()) sum += n;
  return sum;
}

/**
 * Unreviewed rows per source file, keyed like {@link MarkSet}. `pathFor` is
 * injected rather than imported so this module stays free of the gate that
 * consumes it (lint-call-mismatches.ts owns `relPathFor`).
 */
export function unreviewedCounts(
  entries: ExcludeEntry[],
  defaultReason: string,
  pathFor: (k: CallMismatchKey) => string,
): MarkSet {
  const counts: MarkSet = new Map();
  for (const e of unreviewedEntries(entries, defaultReason)) {
    const rel = pathFor(e);
    counts.set(rel, (counts.get(rel) ?? 0) + 1);
  }
  return counts;
}

export function unreviewedEntries(entries: ExcludeEntry[], defaultReason: string): ExcludeEntry[] {
  return entries.filter((e) => e.reason === defaultReason);
}

// Rows the reseed just created carrying the seed reason: unreviewed in `next`
// and absent from the baseline that was on disk before the reseed.
export function newlySeeded(
  next: ExcludeEntry[],
  prior: ExcludeEntry[],
  defaultReason: string,
): CallMismatchKey[] {
  const before = new Set(prior.map(keyOf));
  return unreviewedEntries(next, defaultReason).filter((e) => !before.has(keyOf(e)));
}

/**
 * Baseline rows this reseed DROPPED that carried a human-written reason (i.e.
 * not the seed string). A drop means the row stopped flagging — usually a real
 * convergence, but a widened gate (RFC 0083's same-file closure, the delegate
 * union) can also resolve a call for a reason unrelated to the divergence a
 * reviewer recorded. Those rows are the ones whose loss actually costs
 * information, so `--write` lists them for the PR author to spot-check instead
 * of trusting the diff wholesale. Reporting only: it never fails the gate.
 */
export function droppedReviewed(
  next: ExcludeEntry[],
  prior: ExcludeEntry[],
  defaultReason: string,
): ExcludeEntry[] {
  const kept = new Set(next.map(keyOf));
  return prior.filter((e) => e.reason !== defaultReason && !kept.has(keyOf(e)));
}

export function renderDroppedReviewed(dropped: ExcludeEntry[]): string {
  if (dropped.length === 0) return "";
  return [
    ``,
    `${dropped.length} reviewed entr(ies) (reason written by hand) no longer flag and were dropped.`,
    `Spot-check each: a gate that widened — not a port that converged — can also clear a row.`,
    ...dropped.map((e) => `  - ${e.package}  ${e.tsFile}  ${e.rubyName}  ${e.call}`),
  ].join("\n");
}

/**
 * Baseline rows this reseed dropped that still carried the seed reason. These
 * are the same two-cause ambiguity as {@link droppedReviewed} — converged port
 * vs. widened gate — but nobody ever wrote prose for them, so listing every key
 * would bury the reviewed listing (seeded rows are the overwhelming majority of
 * the baseline). They are reported as a COUNT by default, with the keys behind
 * a flag: a widened gate that silently clears hundreds of rows shows up as a
 * number nobody expected, which is the signal that was missing in PR #5869.
 */
export function droppedSeeded(
  next: ExcludeEntry[],
  prior: ExcludeEntry[],
  defaultReason: string,
): ExcludeEntry[] {
  const kept = new Set(next.map(keyOf));
  return unreviewedEntries(prior, defaultReason).filter((e) => !kept.has(keyOf(e)));
}

export const DROPPED_SEEDED_KEYS_ARG = "--show-dropped-seeded";

export function renderDroppedSeeded(dropped: ExcludeEntry[], showKeys: boolean): string {
  if (dropped.length === 0) return "";
  const lines = [
    ``,
    `${dropped.length} seeded entr(ies) (reason never reviewed) no longer flag and were dropped.`,
    `A widened resolution gate clears rows exactly like a converged port does; if that count is ` +
      `larger than the change you made, it is the gate, not the port.`,
  ];
  if (showKeys) {
    lines.push(...dropped.map((e) => `  - ${e.package}  ${e.tsFile}  ${e.rubyName}  ${e.call}`));
  } else {
    lines.push(`  Re-run with \`${DROPPED_SEEDED_KEYS_ARG}\` to list the keys.`);
  }
  return lines.join("\n");
}

export function parseMark(text: string): number {
  const parsed = JSON.parse(text) as unknown;
  const max = (parsed as UnreviewedMark | null)?.max;
  if (typeof max !== "number" || !Number.isInteger(max) || max < 0) {
    throw new Error(
      `unreviewed high-water mark: expected {"max": <non-negative integer>}, got ${text.trim()}`,
    );
  }
  return max;
}

/**
 * Read every shard under `dir`. A source with no shard reads as 0 — the strict
 * direction, so a deleted shard reds the gate on its file's first unreviewed
 * row rather than silently granting headroom.
 *
 * A missing or empty tree is therefore NOT an error, which is a change the
 * split earns. The monolithic mark needed a loud ENOENT guard because deleting
 * one file silently disarmed the whole ratchet; here, deleting the tree makes
 * every seeded row in the baseline exceed a mark of 0, so `excessByPath` reds
 * the gate maximally and names each file. Keeping the guard would instead make
 * the ratchet throw on its own SUCCESS state: the last shard is deleted when
 * the last seeded reason is reviewed, and an empty tree cannot survive a clone
 * anyway (git does not track empty directories).
 */
export async function loadMarks(dirs: readonly string[]): Promise<MarkSet>;
export async function loadMarks(
  dirs: readonly string[],
  root: string,
  config: ParityConfig,
): Promise<MarkSet>;
export async function loadMarks(
  dirs: readonly string[],
  root: string = ROOT_DIR,
  config: ParityConfig = parityConfig,
): Promise<MarkSet> {
  const marks: MarkSet = new Map();
  for (const { rel, file } of await listRegisterFiles(dirs, config, root)) {
    marks.set(rel, parseMark(await fs.readFile(file, "utf-8")));
  }
  return marks;
}

/**
 * Per-file unreviewed counts with the rows THIS reseed seeded subtracted, which
 * is what `--write` lowers each mark to: a reseed can never buy headroom for the
 * source it just seeded rows into (see the held-out rationale in the header).
 */
export function heldOutCounts(
  counts: MarkSet,
  newly: CallMismatchKey[],
  pathFor: (k: CallMismatchKey) => string,
): MarkSet {
  const held = new Map(counts);
  for (const k of newly) {
    const rel = pathFor(k);
    held.set(rel, (held.get(rel) ?? 0) - 1);
  }
  return held;
}

/**
 * Only-shrink, per file: a source's stored mark never rises, so a reseed that
 * adds unreviewed rows cannot buy headroom — in that file or any other. A
 * source that reached 0, or is absent from `counts` entirely, drops out of the
 * result rather than carrying `{"max": 0}`.
 */
export function nextMarks(counts: MarkSet, marks: MarkSet): MarkSet {
  const next: MarkSet = new Map();
  for (const [rel, count] of counts) {
    const max = Math.min(count, marks.get(rel) ?? Number.POSITIVE_INFINITY);
    if (max > 0) next.set(rel, max);
  }
  return next;
}

export const TIGHTEN_ARG = "--tighten";

/**
 * The narrow remedy for a STALE high-water mark (RFC 0084).
 *
 * Converging a real divergence retires its baseline row by hand, which lowers
 * that ONE source's count below its shard and reds {@link slackByPath}. The
 * whole-tree `--write` reseed clears it, but it also rewrites every other shard
 * and every exclude row — the operation CLAUDE.md forbids, because the row you
 * meant to retire disappears into an unreviewable diff and any concurrent drift
 * gets swept into your PR.
 *
 * A mark only shrinks, so tightening one file is always safe on its own. This
 * lowers the selected shards to their current counts and leaves every other one
 * byte-identical, so {@link writeMarks} rewrites only what moved. `only` selects
 * by `<package>/<tsFile .ts→.json>` path; omitted, every slack shard tightens.
 * It never RAISES a mark, and never touches a file at or above its mark — that
 * is the excess arm's job, and no write can clear it.
 */
export function tightenMarks(counts: MarkSet, marks: MarkSet, only?: string[]): MarkSet {
  const selected = only === undefined ? undefined : new Set(only);
  const next: MarkSet = new Map(marks);
  for (const [file, mark] of marks) {
    if (selected !== undefined && !selected.has(file)) continue;
    const count = counts.get(file) ?? 0;
    if (count < mark) next.set(file, count);
  }
  return next;
}

/**
 * Write the sharded mark under `dir`: one `{"max": N}` per source, deleting the
 * shards of sources that reached 0 and pruning the directories those deletions
 * emptied. A non-positive entry is never written — `{"max": 0}` would be churn
 * and a negative one would fail {@link parseMark} on the next read — so its
 * file falls to the deletion pass instead.
 */
export async function writeMarks(dirs: readonly string[], marks: MarkSet): Promise<void>;
export async function writeMarks(
  dirs: readonly string[],
  marks: MarkSet,
  root: string,
  config: ParityConfig,
): Promise<void>;
export async function writeMarks(
  dirs: readonly string[],
  marks: MarkSet,
  root: string = ROOT_DIR,
  config: ParityConfig = parityConfig,
): Promise<void> {
  const existing = new Set((await listRegisterFiles(dirs, config, root)).map((f) => f.file));
  for (const [rel, max] of marks) {
    if (max <= 0) continue;
    const dest = path.join(registerDirFor(rel, dirs, config, root), rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, serializeBaseline({ max } satisfies UnreviewedMark));
    existing.delete(dest);
  }
  for (const file of existing) await fs.rm(file);
  for (const dir of dirs) await pruneEmptyDirs(dir);
}

function compareFiles(a: MarkDelta, b: MarkDelta): number {
  return a.file < b.file ? -1 : a.file > b.file ? 1 : 0;
}

/**
 * Sources whose unreviewed count sits ABOVE their own mark, worst overshoot
 * first, ties broken by shard path so the listing is stable run to run.
 */
export function excessByPath(counts: MarkSet, marks: MarkSet): MarkDelta[] {
  const out: MarkDelta[] = [];
  for (const [file, count] of counts) {
    const mark = marks.get(file) ?? 0;
    if (count > mark) out.push({ file, count, mark });
  }
  return out.sort((a, b) => b.count - b.mark - (a.count - a.mark) || compareFiles(a, b));
}

export function renderExcess(excess: MarkDelta[], markDir: string): string {
  const total = excess.reduce((n, d) => n + d.count - d.mark, 0);
  return (
    `\ncall-mismatches unreviewed ratchet: ${total} baselined entr(ies) across ` +
    `${excess.length} source file(s) carry the seeded default reason beyond that file's ` +
    "committed high-water mark.\n" +
    `That means ${total} row(s) gained the placeholder reason since the mark was set — either ` +
    "newly seeded by a reseed, or a reviewed reason reverted to the seed. A baseline entry must " +
    "be reviewed as it is added, not inherited as unreviewed debt: replace each placeholder " +
    `\`reason\` with a real one-line explanation, then re-run \`--write\` to lower ${markDir}/.\n` +
    "(Each mark only shrinks; reseeding can never raise one.)\n" +
    excess.map((d) => `  + ${d.file}  ${d.count} unreviewed, mark ${d.mark}`).join("\n")
  );
}

/**
 * Slack between a committed shard and what a clean reseed would write for it: a
 * mark that sits ABOVE that source's current unreviewed count (RFC 0083).
 *
 * The excess arm above only fires when a count RISES past its mark, so a mark
 * left stale-HIGH — rows converged out of the baseline, or reasons were
 * reviewed, without a reseed to lower it — never surfaces: the ratchet passes
 * either way. That silence is what makes the next story's measured delta wrong,
 * because its "before" value is a number no clean tree produces. Slack is
 * therefore gated, not advisory: a mark is a measurement, and one that only
 * shrinks is always safe to tighten. `--write` tightens it for you, and any
 * change that drops rows already has to reseed for the STALE-entry arm, so a
 * legitimately-reseeded tree has zero slack by construction.
 *
 * A file whose count sits ABOVE its mark is the excess arm's job, not this one.
 *
 * Sharded, this also covers the ORPHAN shard: a mark whose source has no
 * unreviewed rows left — or no baseline file at all — is a count of 0 under a
 * positive mark, i.e. pure slack, and the next `--write` deletes it.
 */
export function slackByPath(counts: MarkSet, marks: MarkSet): MarkDelta[] {
  const out: MarkDelta[] = [];
  for (const [file, mark] of marks) {
    const count = counts.get(file) ?? 0;
    if (mark > count) out.push({ file, count, mark });
  }
  return out.sort((a, b) => b.mark - b.count - (a.mark - a.count) || compareFiles(a, b));
}

/**
 * Split a slack set into the shards this branch's own diff already rewrote and
 * the rest (RFC 0106).
 *
 * A mark only shrinks, so tightening is always safe in the abstract — but the
 * STALE report is also the SIGNAL that a row retired, and silently swallowing
 * it for a shard nobody on this branch touched would hide a rebase that
 * restored someone else's higher copy. So the auto arm is scoped exactly the
 * way RFC 0083's `api-build-lower-unreviewed-marks-on-drop` scopes its own:
 * lower only what you know you rewrote. `touched` holds shard paths
 * (`<package>/<tsFile .ts→.json>`) reached from the diff — a deleted exclude
 * row is the usual way in — and everything else stays a hard failure.
 */
export function partitionSlack(
  slack: MarkDelta[],
  touched: ReadonlySet<string>,
): { auto: MarkDelta[]; blocked: MarkDelta[] } {
  const auto: MarkDelta[] = [];
  const blocked: MarkDelta[] = [];
  for (const d of slack) (touched.has(d.file) ? auto : blocked).push(d);
  return { auto, blocked };
}

/**
 * The auto arm's report. It is printed, not swallowed: the write lands in the
 * working tree and has to be COMMITTED, or CI re-derives the same slack from
 * the committed shard and fails on it.
 */
export function renderAutoTightened(auto: MarkDelta[], markDir: string): string {
  return (
    `\ncall-mismatches unreviewed ratchet: auto-tightened ${auto.length} shard(s) under ` +
    `${markDir}/ that this branch's own diff already rewrites (a mark only shrinks, so ` +
    "lowering one you rewrote is safe — this is the `--tighten` you would have run by " +
    "hand). COMMIT the rewritten shard(s); CI reads the committed value:\n" +
    auto.map((d) => `  ~ ${d.file}  mark ${d.mark} -> ${d.count}`).join("\n")
  );
}

export function renderSlack(slack: MarkDelta[], markDir: string): string {
  const total = slack.reduce((n, d) => n + d.mark - d.count, 0);
  return (
    `\ncall-mismatches unreviewed ratchet: STALE high-water mark — ${slack.length} file(s) ` +
    `under ${markDir}/ claim more unreviewed entr(ies) than the baseline still carries ` +
    `(${total} of slack).\n` +
    "A mark is a measurement of remaining unreviewed debt; left high it hands the next " +
    "story a “before” value no clean tree produces, and the drift is discovered only " +
    "when someone reseeds. A mark only shrinks, so tightening is always safe — and it is " +
    "narrow: this writes ONLY the shards below, never the exclude tree (converging a row and " +
    "retiring it by hand is exactly what lands you here, and a whole-tree reseed would bury " +
    "it):\n" +
    `${tightenCommand(slack)}\n` +
    slack.map((d) => `  - ${d.file}  mark ${d.mark}, only ${d.count} unreviewed`).join("\n") +
    `\n${REBASE_NOTE}`
  );
}

/**
 * The copy-pasteable remedy for a slack shard set, naming each shard explicitly
 * rather than the `[<shard>...]` placeholder: this text is what an author reads
 * out of a CI log, and a placeholder there costs a round of re-deriving which
 * shards moved.
 */
export function tightenCommand(slack: MarkDelta[]): string {
  return `  pnpm parity:api:calls:tighten ${slack.map((d) => d.file).join(" ")}`;
}

/**
 * A rebase is the second way into a slack shard, and the one that reads as an
 * unrelated failure: a branch that deleted an exclude row and tightened has a
 * LOWERED mark, so when `main` advances over the same shard the rebase takes
 * main's higher copy with no conflict and nothing in its output. The deletion
 * still stands, so the shard is stale again on a diff that never touched it —
 * which is why both this gate and the mark unit test say so out loud.
 */
export const REBASE_NOTE =
  "If your branch already ran --tighten, a rebase restored main's copy of the shard " +
  "(git takes main's side with no conflict when your commit did not touch it) — re-run " +
  "the command above after every rebase.";

export function renderWriteSummary(
  count: number,
  newly: CallMismatchKey[],
  marks: MarkSet,
  markDir: string,
): string {
  const lines = [
    `Wrote ${markDir}/: ${marks.size} per-file unreviewed high-water mark(s) totalling ` +
      `${totalMark(marks)} (${count} entr(ies) carry the seeded default reason).`,
  ];
  if (newly.length > 0) {
    lines.push(
      `${newly.length} of those were seeded by THIS reseed and are held out of the mark — ` +
        "give each a real reason (the gate fails until you do):",
    );
    for (const k of newly) lines.push(`  ~ ${k.package}  ${k.tsFile}  ${k.rubyName}  ${k.call}`);
  }
  return lines.join("\n");
}
