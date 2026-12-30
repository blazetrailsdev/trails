#!/usr/bin/env -S pnpm exec tsx
/**
 * Read-only arm-parity report over the skeleton artifact (RFC 0113 Phase 1),
 * mirroring the shape of `report-call-args.ts --report`.
 *
 *   pnpm tsx packages/parity/lib/api-compare/report-arms.ts --report [--top=N]
 *
 * Reads output/call-skeletons.json, which compare.ts writes for EVERY compared
 * (Ruby, TS) pair under `--calls`. Report-only and staying that way until
 * `measure-arm-mismatch-noise-floor` has a figure: nothing gates, no baseline is
 * seeded, and call-mismatches.json / call-arg-mismatches.json and their two
 * ratchets read exactly what they read before.
 */
import { receiptCounts } from "./invented-arm-tags.js";
import * as path from "path";
import { readFile } from "fs/promises";
import { fileURLToPath } from "url";
import { OUTPUT_DIR, ROOT_DIR } from "./config.js";
import type { CallSkeleton, UnpairedWriter } from "./compare.js";
import { bodyNameOf } from "./include-graph.js";

import { parseTop, section, tally } from "./lint-call-mismatches.js";

export const description = "report arm-parity rows off the skeleton artifact (--report, --sample)";

export { parseTop };

const ARTIFACT_PATH = path.join(OUTPUT_DIR, "call-skeletons.json");

/** One row of output/call-skeletons.json: a {@link CallSkeleton} plus the
 *  package the flattening writer prefixes onto it (compare.ts:skeletonsFlat). */
export interface SkeletonRow extends CallSkeleton {
  package: string;
}

interface UncomparedReceipt {
  package: string;
  tsFile: string;
  tsName: string;
  tsWriter?: true;
  call: string;
}

export interface SkeletonArtifact {
  packages: string[];
  skeletons: SkeletonRow[];
  /** `@inventedArm` tags on a declaration no skeleton row was written for. */
  uncomparedArmTags?: UncomparedReceipt[];
  /** The same for `@missingRailsRaise`. */
  uncomparedRaiseTags?: UncomparedReceipt[];
  /** Ruby writers with a body whose `set` accessor no skeleton row was written for. */
  unpairedWriters?: ({ package: string } & UnpairedWriter)[];
}

/**
 * The skeleton stream's CONTROL tokens — the arms. Both extractors emit exactly
 * these five (`extract-ruby-api.rb#walk_for_skeleton`,
 * `extract-ts-api.ts#extractSkeleton`); everything else in a stream is a
 * `ref:<name>` / `new:<Ctor>` reach. `rescue` is the per-CLAUSE arm of a
 * `begin`/`rescue` chain, sitting after the `try` its `:bodystmt` emits, so a
 * two-clause Ruby `rescue` reads against the two `instanceof` arms of its TS
 * `catch` rather than against one opaque `try` apiece.
 *
 * A `throw` arrives from either extractor as `throw:<Class>` when the raise
 * names one, so membership is tested against the class-ERASED token; the class
 * itself is what the `raise-class` verdict reads (see {@link ArmVerdict}).
 */
export const CONTROL_TOKENS: ReadonlySet<string> = new Set([
  "if",
  "loop",
  "try",
  "rescue",
  "throw",
]);

/**
 * THE MERGE RULE (RFC 0113 open question 3, decided here): project each stream
 * onto its control tokens, then take the multiset difference; only when the two
 * multisets agree does the ORDER of the projection decide. So a pair is
 * `count` (the multisets differ — arms Rails has that the port does not, or the
 * reverse) or `order` (same arms, different sequence), and never both, which is
 * what lets this RFC's `missing-arm` / `invented-arm` and `arm-order` clusters
 * burn down separately.
 *
 * The two rejected options, and why:
 *
 * - **Strict sequence equality over the whole stream.** The interleaved `ref:`
 *   reaches are already the population of RFC 0084 and RFC 0095, so including
 *   them re-reports that debt here and buries the arm signal under it. Worse,
 *   they arrive here with none of the forgiveness the call gate applies to
 *   them: `effectiveTsCalls`' same-file-helper and delegate unions are set
 *   operations that a sequence cannot take WHOLE, so a faithful port that merely
 *   extracts a helper — the single most common false positive the call gate was
 *   built to absorb — would flag on every one of its moved reaches. The
 *   same-file half of that forgiveness IS taken here, at the reach rather than
 *   over the stream: see {@link spliceHelperSkeletons}.
 * - **Multiset equality over the whole stream plus a `reordered` verdict** (the
 *   retired prism-codegen scorer's `matched` / `reordered` split, and
 *   `catalog.ts:skeletonDiff`'s two-directional difference). The verdict split
 *   is the good half and is kept; taking it over the reaches as well is the
 *   same contamination — one call reach moved past another reports as
 *   `arm-order` when no arm moved at all.
 * - **Control-token SUBSEQUENCE only** (option 3 as literally posed). Right
 *   projection, wrong comparison: a subsequence test is directional, so it
 *   answers "does the port contain Rails' arms" and collapses an invented arm
 *   into a pass, or — run the other way — collapses a missing one. This RFC's
 *   clusters need those told apart, so the multiset difference is taken in both
 *   directions instead.
 *
 * Predicate semantics are NOT compared, per this RFC's Non-goals: an `if` is an
 * `if` regardless of what it tests, which is what keeps this out of RFC 0108's
 * territory.
 */
/**
 * `raise-class` is the third verdict (RFC 0113): the two arm multisets agree
 * only once the raised CLASS is erased, so the port raises where Rails raises
 * but names a different error — RFC 0111's "same error class" rows, surfaced
 * here without a second extractor. It is taken AFTER `count` and `order`,
 * which both read the class-erased projection so that this story leaves their
 * row population exactly where it was.
 */
export type ArmVerdict = "count" | "order" | "raise-class";

export interface ArmMismatch extends SkeletonRow {
  kind: ArmVerdict;
  /** The projections the verdict was taken over. */
  rubyArms: string[];
  tsArms: string[];
  /** Multiset difference, both directions — empty on an `order` row. */
  missing: string[];
  invented: string[];
  /** `Foo -> Bar` per divergent raise; only a `raise-class` row carries any. */
  raiseClasses?: string[];
}

/**
 * The raised class a `throw:Foo` token carries, or undefined for the classless
 * `throw` both extractors emit for a bare `raise` / a rethrow.
 */
function throwClass(token: string): string | undefined {
  return token.startsWith("throw:") ? token.slice("throw:".length) : undefined;
}

/** `throw:Foo` erased to the plain `throw` token {@link CONTROL_TOKENS} carries. */
function eraseThrowClass(token: string): string {
  return throwClass(token) === undefined ? token : "throw";
}

export function controlArms(skeleton: readonly string[]): string[] {
  return skeleton.filter((token) => CONTROL_TOKENS.has(eraseThrowClass(token)));
}

/**
 * The stream's SHORT-CIRCUIT tokens, which both extractors emit per operator
 * family — `or` for Ruby `||` / `or` / `||=` and TS `||` / `||=` / `??` / `??=`,
 * `and` for `&&` / `and` / `&&=` (extract-ts-api.ts#skeletonLogicalOpToken,
 * extract-ruby-api.rb:SKELETON_LOGICAL_OPS).
 *
 * Kept OUT of {@link CONTROL_TOKENS} deliberately (RFC 0113): a short-circuit is
 * not an arm in the sense this RFC's clusters use — a `missing-arm` row is about
 * a dropped `elsif`, never a dropped `||` — and folding the two together spent
 * most of the invented-`if` total on `??`, which has no Ruby operator to be
 * missing from. Projected separately instead, so a genuinely dropped `||` guard
 * is still visible: reported, never counted as an arm.
 */
export const SHORT_CIRCUIT_TOKENS: ReadonlySet<string> = new Set(["or", "and"]);

export function shortCircuitOps(skeleton: readonly string[]): string[] {
  return skeleton.filter((token) => SHORT_CIRCUIT_TOKENS.has(token));
}

export interface ShortCircuitMismatch extends SkeletonRow {
  rubyOps: string[];
  tsOps: string[];
  missing: string[];
  invented: string[];
}

/**
 * The short-circuit verdict for one pair, or undefined when the two projections
 * agree as multisets. Order is NOT read: `a || b` and `b || a` are the same
 * fallback whichever operand a port hoists, and the arm projection is where
 * sequence is compared. Taken twice, like {@link compareArms}, so an extracted
 * same-file helper discharges the flag.
 */
export function compareShortCircuits(row: SkeletonRow): ShortCircuitMismatch | undefined {
  const verdict = (ruby: readonly string[], ts: readonly string[]) => {
    const rubyOps = shortCircuitOps(ruby);
    const tsOps = shortCircuitOps(ts);
    const missing = multisetDifference(rubyOps, tsOps);
    const invented = multisetDifference(tsOps, rubyOps);
    if (missing.length === 0 && invented.length === 0) return undefined;
    return { ...row, rubyOps, tsOps, missing, invented };
  };
  const plain = verdict(row.ruby, row.ts);
  if (plain === undefined) return undefined;
  const spliced = verdict(
    spliceHelperSkeletons(row.ruby, row.rubyHelpers),
    spliceHelperSkeletons(row.ts, row.tsHelpers),
  );
  return spliced === undefined ? undefined : plain;
}

/**
 * `skeleton` with every `ref:<helper>` reach that resolves to a SAME-FILE
 * method replaced, in place, by that method's own skeleton — the sequence
 * analogue of the union `effectiveTsCalls` (`compare.ts`) already takes over
 * call SETS, and taken on the same terms: only a same-file reach splices, so a
 * cross-file delegation still cannot credit an arm, and the resolution itself
 * was done by compare.ts (`sameFileHelperSkeletons`), which owns the
 * per-(file, name) scoping.
 *
 * `ArmVerdict`'s rejected option 1 rejected a union over the WHOLE stream
 * because a set operation cannot be taken over a sequence. It can be taken at
 * the reach: the splice is positional, so the `order` verdict survives it. Once
 * per reach and one hop deep — the spliced skeletons carry their own reaches
 * unresolved, so mutual recursion terminates by construction.
 *
 * Resolved as an OWN property: a reach is a method name, so `ref:constructor`
 * and `ref:toString` would otherwise resolve against Object.prototype.
 */
export function spliceHelperSkeletons(
  skeleton: readonly string[],
  sameFileSkeletons: Readonly<Record<string, readonly string[]>> | undefined,
): string[] {
  if (sameFileSkeletons === undefined) return [...skeleton];
  const out: string[] = [];
  for (const token of skeleton) {
    const name = token.startsWith("ref:") ? token.slice("ref:".length) : undefined;
    const helper =
      name !== undefined && Object.hasOwn(sameFileSkeletons, name)
        ? sameFileSkeletons[name]
        : undefined;
    if (helper === undefined) out.push(token);
    else out.push(...helper);
  }
  return out;
}

/** The multiset difference `a - b`, in `a`'s own order. */
function multisetDifference(a: readonly string[], b: readonly string[]): string[] {
  const remaining = new Map<string, number>();
  for (const token of b) remaining.set(token, (remaining.get(token) ?? 0) + 1);
  const out: string[] = [];
  for (const token of a) {
    const n = remaining.get(token) ?? 0;
    if (n > 0) remaining.set(token, n - 1);
    else out.push(token);
  }
  return out;
}

/**
 * The `Foo -> Bar` pairs the two class-bearing throw streams disagree on,
 * taken positionally: the `count` and `order` verdicts have already passed, so
 * the two projections are the same sequence of arms and the Nth throw on one
 * side is the Nth throw on the other. A classless `throw` on EITHER side pairs
 * with nothing — Ruby's bare `raise` and a TS rethrow name no class, so there
 * is no divergence to report.
 */
function raiseClassPairs(ruby: readonly string[], ts: readonly string[]): string[] {
  const rubyThrows = controlArms(ruby).map(throwClass);
  const tsThrows = controlArms(ts).map(throwClass);
  const pairs: string[] = [];
  for (const [i, rubyClass] of rubyThrows.entries()) {
    const tsClass = tsThrows[i];
    if (rubyClass === undefined || tsClass === undefined || rubyClass === tsClass) continue;
    pairs.push(`${rubyClass} -> ${tsClass}`);
  }
  return pairs;
}

function armVerdict(
  row: SkeletonRow,
  ruby: readonly string[],
  ts: readonly string[],
): ArmMismatch | undefined {
  const rubyArms = controlArms(ruby).map(eraseThrowClass);
  const tsArms = controlArms(ts).map(eraseThrowClass);
  const missing = multisetDifference(rubyArms, tsArms);
  const invented = multisetDifference(tsArms, rubyArms);
  if (missing.length > 0 || invented.length > 0) {
    return { ...row, kind: "count", rubyArms, tsArms, missing, invented };
  }
  if (rubyArms.join(" ") !== tsArms.join(" ")) {
    return { ...row, kind: "order", rubyArms, tsArms, missing: [], invented: [] };
  }
  const raiseClasses = raiseClassPairs(ruby, ts);
  if (raiseClasses.length === 0) return undefined;
  return { ...row, kind: "raise-class", rubyArms, tsArms, missing: [], invented: [], raiseClasses };
}

/**
 * The verdict for one pair, or undefined when its arms agree exactly.
 *
 * Taken TWICE: once over the two bodies' own streams, and — only if that
 * flagged — again over the streams with their same-file helpers spliced in
 * ({@link spliceHelperSkeletons}). The splice can only DISCHARGE a flag, never
 * raise one, which is the contract `effectiveTsCalls`' union carries by being a
 * set union: unioning a helper's calls in can satisfy a Rails call the body
 * omitted but can never invent one. A sequence splice has no such guarantee —
 * it charges the helper's own arms to every caller, so one divergent helper
 * would report once on its own row and again on each of its callers — so the
 * one-directional reading is imposed here instead. The verdict reported is the
 * body's OWN, for the same reason: the helper's divergence is the helper row's.
 */
export function compareArms(row: SkeletonRow): ArmMismatch | undefined {
  const verdict = unreceiptedArms(row);
  if (verdict?.kind !== "count" || row.inventedArms === undefined) return verdict;
  const receipts = receiptCounts(row.inventedArms);
  const invented = verdict.invented.filter((token) => {
    const left = receipts.get(token) ?? 0;
    if (left === 0) return true;
    receipts.set(token, left - 1);
    return false;
  });
  if (verdict.missing.length === 0 && invented.length === 0) return undefined;
  return { ...verdict, invented };
}

function unreceiptedArms(row: SkeletonRow): ArmMismatch | undefined {
  const plain = armVerdict(row, row.ruby, row.ts);
  if (plain === undefined) return undefined;
  const spliced = armVerdict(
    row,
    spliceHelperSkeletons(row.ruby, row.rubyHelpers),
    spliceHelperSkeletons(row.ts, row.tsHelpers),
  );
  return spliced === undefined ? undefined : plain;
}

/**
 * The `@inventedArm` receipts on `row` that receipt nothing: a control token
 * receipted more times than the pair files it as invented (one tag per arm), or a call name the TS body does not
 * reach or the Ruby body reaches too. A receipt is debt the gate must be able
 * to retire, so one that outlives its arm is an error rather than a no-op.
 */
export function staleArmReceipts(row: SkeletonRow): string[] {
  if (row.inventedArms === undefined) return [];
  const invented = receiptCounts(unreceiptedArms(row)?.invented ?? []);
  return row.inventedArms.filter((token) => {
    if (!CONTROL_TOKENS.has(token)) {
      return !row.ts.includes(`ref:${token}`) || row.ruby.includes(`ref:${token}`);
    }
    const left = invented.get(token) ?? 0;
    invented.set(token, left - 1);
    return left <= 0;
  });
}

/**
 * The receipts of `rows` that explain nothing in any pair of their declaration, `unusedOf`
 * answering a row's own: one TS declaration can port two Ruby methods, and a receipt either
 * pair needs is live. A row `unusedOf` answers undefined for carries no receipt.
 */
export function staleByDeclaration(
  rows: readonly SkeletonRow[],
  unusedOf: (row: SkeletonRow) => string[] | undefined,
): string[] {
  const unused = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const own = unusedOf(row);
    if (own === undefined) continue;
    const declaration = `${row.package}/${row.receiptSite ?? row.tsFile} ${bodyNameOf(row)}`;
    const left = receiptCounts(own);
    const seen = unused.get(declaration) ?? left;
    unused.set(
      declaration,
      new Map([...seen].map(([name, n]) => [name, Math.min(n, left.get(name) ?? 0)])),
    );
  }
  return [...unused].flatMap(([declaration, left]) =>
    [...left].flatMap(([name, n]) => Array<string>(n).fill(`${declaration}: ${name}`)),
  );
}

/** The RFC 0113 cluster a `count` row belongs to; an `order` row is `arm-order`. */
export function cluster(row: ArmMismatch): string {
  if (row.kind === "order") return "arm-order";
  if (row.kind === "raise-class") return "raise-class";
  if (row.missing.length > 0 && row.invented.length > 0) return "missing-arm + invented-arm";
  return row.missing.length > 0 ? "missing-arm" : "invented-arm";
}

/**
 * The two slices a burndown story asks for and the whole-artifact tallies
 * cannot express: one DIRECTION of the multiset difference, and one package.
 * Read by both modes, so `--report` and `--sample` narrow identically.
 */
export interface ArmRowFilter {
  /** `missing` keeps rows that drop an arm; `invented` the mirror. */
  direction?: "missing" | "invented";
  package?: string;
  /**
   * One control TOKEN, which is the stratum the noise floor turned out to
   * differ across: `if` is 1,891 of the 2,141 rows and IS the floor, while the
   * missing-`throw` stratum measured 88.4% real. A whole-population sample
   * cannot answer either question, so the audit that gated `throw` was drawn
   * with this flag and has to stay re-drawable.
   *
   * Read against the direction the filter already names: `--direction=missing`
   * keeps rows whose `missing` carries the token, `--direction=invented` the
   * mirror, and no direction keeps a row carrying it on either side.
   */
  token?: string;
}

export function filterRows(rows: readonly ArmMismatch[], filter: ArmRowFilter = {}): ArmMismatch[] {
  return rows.filter((r) => {
    if (filter.package !== undefined && r.package !== filter.package) return false;
    if (filter.direction === "missing" && r.missing.length === 0) return false;
    if (filter.direction === "invented" && r.invented.length === 0) return false;
    if (filter.token !== undefined) {
      const sides =
        filter.direction === "missing"
          ? [r.missing]
          : filter.direction === "invented"
            ? [r.invented]
            : [r.missing, r.invented];
      if (!sides.some((side) => side.includes(filter.token!))) return false;
    }
    return true;
  });
}

/** The stratum the per-token re-measurement found highest-yield: arms dropped
 *  and none invented, so the port-added-a-guard lowering artefact cannot apply. */
function isMissingOnly(row: ArmMismatch): boolean {
  return row.missing.length > 0 && row.invented.length === 0;
}

/**
 * Per control token, within one package: how many tokens are missing, how many
 * are invented, and how many ROWS carry at least one of each. The token counts
 * and the row counts answer different questions — one method dropping four
 * `if`s is four tokens on one row — and the noise-floor read needs both.
 */
export function packageTokenTable(pkg: string, rows: readonly ArmMismatch[]): string {
  const own = rows.filter((r) => r.package === pkg);
  const tokens = [...CONTROL_TOKENS].sort();
  const header = ["token", "missing", "invented", "rows-missing", "rows-invented"];
  const body = tokens.map((t) => [
    t,
    own.reduce((n, r) => n + r.missing.filter((m) => m === t).length, 0),
    own.reduce((n, r) => n + r.invented.filter((m) => m === t).length, 0),
    own.filter((r) => r.missing.includes(t)).length,
    own.filter((r) => r.invented.includes(t)).length,
  ]);
  const widths = header.map((h, i) =>
    Math.max(h.length, ...body.map((cells) => String(cells[i]).length)),
  );
  const line = (cells: (string | number)[]): string =>
    "  " +
    cells
      .map((c, i) => String(c).padEnd(widths[i]))
      .join("  ")
      .trimEnd();
  return [`\nArm tokens — ${pkg} (${own.length} row(s))`, line(header), ...body.map(line)].join(
    "\n",
  );
}

function pairLine(row: ArmMismatch): string {
  const delta = [
    ...row.missing.map((t) => `-${t}`),
    ...row.invented.map((t) => `+${t}`),
    ...(row.kind === "order" ? [`${row.rubyArms.join(" ")} -> ${row.tsArms.join(" ")}`] : []),
    ...(row.raiseClasses ?? []),
  ].join(" ");
  return `${row.package}/${row.tsFile}#${bodyNameOf(row)}  ${row.kind}  ${delta}`;
}

export function renderReport(
  artifact: SkeletonArtifact,
  top: number,
  filter: ArmRowFilter = {},
): string {
  const skeletons =
    filter.package === undefined
      ? artifact.skeletons
      : artifact.skeletons.filter((s) => s.package === filter.package);
  const rows = filterRows(
    skeletons.flatMap((s) => compareArms(s) ?? []),
    filter,
  );
  const shortCircuits = skeletons.flatMap((s) => compareShortCircuits(s) ?? []);
  const unpaired = (artifact.unpairedWriters ?? []).filter(
    (w) => filter.package === undefined || w.package === filter.package,
  );
  const files = new Set(rows.map((r) => `${r.package} ${r.tsFile}`)).size;
  return [
    `call-skeleton arms report: ${rows.length} mismatched pair(s) across ${files} file(s), ` +
      `${skeletons.length} pair(s) compared` +
      " — report-only, nothing gates on this (RFC 0113)",
    `short-circuit projection: ${shortCircuits.length} mismatched pair(s) over the ` +
      "`or` / `and` tokens, which the arm verdicts above do not read",
    section(
      "By verdict",
      tally(rows, (r) => r.kind),
    ),
    section(
      "By cluster",
      tally(rows, (r) => cluster(r)),
    ),
    section(
      "By package",
      tally(rows, (r) => r.package),
    ),
    section(
      "By file",
      tally(rows, (r) => `${r.package}/${r.tsFile}`),
      top,
    ),
    section(
      "Missing-only rows by package",
      tally(rows.filter(isMissingOnly), (r) => r.package),
    ),
    section(
      "Missing arms by token",
      tally(
        rows.flatMap((r) => r.missing),
        (t) => t,
      ),
    ),
    section(
      "Invented arms by token",
      tally(
        rows.flatMap((r) => r.invented),
        (t) => t,
      ),
    ),
    section(
      "Raise class mismatches",
      rows.flatMap((r) => (r.raiseClasses ?? []).map((p): [string, number] => [p, 1])),
      top,
    ),
    section(
      "Short-circuit mismatches",
      shortCircuits.map((r): [string, number] => [
        `${r.package}/${r.tsFile}#${bodyNameOf(r)}  ` +
          [...r.missing.map((t) => `-${t}`), ...r.invented.map((t) => `+${t}`)].join(" "),
        r.missing.length + r.invented.length,
      ]),
      top,
    ),
    ...[...new Set(rows.map((r) => r.package))].sort().map((pkg) => packageTokenTable(pkg, rows)),
    section(
      "Mismatched pairs",
      rows.map((r): [string, number] => [pairLine(r), r.missing.length + r.invented.length]),
      top,
    ),
    section(
      "Writers no `set` accessor was compared for",
      unpaired.map((w): [string, number] => [
        `${w.package}/${w.rubyFile} ${w.rubyModule}#${w.rubyName} -> ${w.tsFile}: ${w.reason}`,
        1,
      ]),
      top,
    ),
  ].join("\n");
}

/**
 * A seeded 32-bit PRNG (mulberry32), so a stated `--seed` reproduces the exact
 * sample a later reader has to be able to re-draw. `Math.random()` cannot: the
 * audit's per-row verdicts are only checkable against the rows they were taken
 * over.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `size` rows drawn uniformly without replacement from the mismatch population,
 * under `seed`. The population is sorted first so the draw does not inherit the
 * artifact's own row order, which moves with extraction.
 */
export function sampleRows(
  rows: readonly ArmMismatch[],
  size: number,
  seed: number,
): ArmMismatch[] {
  const pool = [...rows].sort((a, b) =>
    `${a.package}/${a.tsFile}#${bodyNameOf(a)}`.localeCompare(
      `${b.package}/${b.tsFile}#${bodyNameOf(b)}`,
    ),
  );
  const random = mulberry32(seed);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, size);
}

export function renderSample(
  artifact: SkeletonArtifact,
  size: number,
  seed: number,
  filter: ArmRowFilter = {},
): string {
  const rows = filterRows(
    artifact.skeletons.flatMap((s) => compareArms(s) ?? []),
    filter,
  );
  const drawn = sampleRows(rows, size, seed);
  const stratum = [
    filter.direction === undefined ? "" : `, ${filter.direction} direction`,
    filter.package === undefined ? "" : `, package ${filter.package}`,
    filter.token === undefined ? "" : `, token ${filter.token}`,
  ].join("");
  return [
    `call-skeleton arms sample: ${drawn.length} of ${rows.length} mismatched pair(s), ` +
      `seed ${seed}${stratum}`,
    ...drawn.map((r, i) =>
      [
        ``,
        `[${i + 1}] ${pairLine(r)}`,
        `    ruby ${r.rubyFile}#${r.rubyName}`,
        `    ruby-skeleton ${r.ruby.join(" ")}`,
        `    ts-skeleton   ${r.ts.join(" ")}`,
      ].join("\n"),
    ),
  ].join("\n");
}

async function readArtifact(): Promise<SkeletonArtifact | undefined> {
  try {
    return JSON.parse(await readFile(ARTIFACT_PATH, "utf8")) as SkeletonArtifact;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    console.error(
      `call-skeleton arms report: ${path.relative(ROOT_DIR, ARTIFACT_PATH)} is missing — ` +
        "run `pnpm parity:api --calls` first.",
    );
    return undefined;
  }
}

async function reportMain(top: number, filter: ArmRowFilter): Promise<number> {
  const artifact = await readArtifact();
  if (artifact === undefined) return 2;
  console.log(renderReport(artifact, top, filter));
  return 0;
}

async function sampleMain(size: number, seed: number, filter: ArmRowFilter): Promise<number> {
  const artifact = await readArtifact();
  if (artifact === undefined) return 2;
  console.log(renderSample(artifact, size, seed, filter));
  return 0;
}

/** `--direction=missing|invented`, `--package=<name>` and `--token=<arm>`,
 *  shared by both modes. */
export function parseFilter(argv: readonly string[]): ArmRowFilter {
  const filter: ArmRowFilter = {};
  const directionArg = argv.find((a) => a.startsWith("--direction="));
  if (directionArg !== undefined) {
    const direction = directionArg.slice("--direction=".length);
    if (direction !== "missing" && direction !== "invented") {
      throw new Error("--direction takes `missing` or `invented`.");
    }
    filter.direction = direction;
  }
  const packageArg = argv.find((a) => a.startsWith("--package="));
  if (packageArg !== undefined) filter.package = packageArg.slice("--package=".length);
  const tokenArg = argv.find((a) => a.startsWith("--token="));
  if (tokenArg !== undefined) {
    const token = tokenArg.slice("--token=".length);
    if (!CONTROL_TOKENS.has(token)) {
      throw new Error(`--token takes one of ${[...CONTROL_TOKENS].sort().join(", ")}.`);
    }
    filter.token = token;
  }
  return filter;
}

export async function main(argv: string[] = []): Promise<number> {
  let filter: ArmRowFilter;
  try {
    filter = parseFilter(argv);
  } catch (e) {
    console.error(`call-skeleton arms: ${(e as Error).message}`);
    return 2;
  }
  const sampleArg = argv.find((a) => a.startsWith("--sample="));
  if (sampleArg !== undefined) {
    const size = Number(sampleArg.slice("--sample=".length));
    const seedArg = argv.find((a) => a.startsWith("--seed="));
    const seed = seedArg === undefined ? 0 : Number(seedArg.slice("--seed=".length));
    if (!Number.isInteger(size) || size <= 0 || !Number.isInteger(seed)) {
      console.error("call-skeleton arms sample: --sample=N and --seed=S take integers.");
      return 2;
    }
    return await sampleMain(size, seed, filter);
  }
  if (!argv.includes("--report")) {
    console.error(
      "call-skeleton arms: the modes are `--report` and `--sample=N [--seed=S]`, " +
        "each narrowable with `--direction=missing|invented`, `--package=<name>` " +
        "and `--token=<arm>` " +
        "(RFC 0113 Phase 1 is advisory).",
    );
    return 2;
  }
  let top: number;
  try {
    top = parseTop(argv, 20);
  } catch (e) {
    console.error(`call-skeleton arms report: ${(e as Error).message}`);
    return 2;
  }
  return await reportMain(top, filter);
}

if (path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1] ?? "")) {
  process.exit(await main(process.argv.slice(2)));
}
