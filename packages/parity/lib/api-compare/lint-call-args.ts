#!/usr/bin/env -S pnpm exec tsx
/**
 * Ratcheting gate for the call-ARGUMENT parity dimension (RFC 0095).
 *
 * `parity:api:calls` compares the SET OF CALL NAMES a ported body makes, so a body can
 * call `where` where Rails calls `where`, hand it a completely different
 * argument list, and stay green. This gate ratchets
 * output/call-arg-mismatches.json — written by compare.ts under `--calls`.
 *
 * Same only-shrink contract as lint-call-mismatches.ts, which is the template
 * throughout: the baseline lists the currently-known mismatches keyed by
 * `package + tsFile + rubyName + call + rubyArgs`, each with a one-line
 * `reason`, and CI fails on a NEW mismatch absent from it (the ratchet) or a
 * STALE entry that no longer flags (only-shrink — a converged call site must be
 * REMOVED). Rows live in the EXISTING call-mismatches-exclude/ shards next to
 * the call-set rows for the same source file, discriminated by `kind: "args"`;
 * each gate filters the shard to its own kind, and the two only-shrink arms
 * stay independent — an args row going stale never reds the call-set gate.
 *
 * Per RFC 0095 §4 the gate ratchets `shape` rows only — argument count, order,
 * literal values, kwarg keys. `naming` rows (differing only in how a `ref:`
 * identifier is spelled) are the local/parameter-identifier dimension surfacing
 * through the argument comparison rather than an argument defect, and are never
 * baselined. They are gated per package instead (RFC 0153): in every package of
 * the AR require-closure `ar-closure.ts` resolves, and in any other package
 * listed in {@link NAMING_ENROLLED_PACKAGES}, every differing identifier is
 * renamed away or carries an `@missingRailsName` receipt, and a receipt is
 * legal only on a pair `classifyPair` files as permanent. Elsewhere they are
 * report-only.
 *
 * A call the port makes optionally (`x?.()`, `x?.m()`) where Ruby makes it
 * unconditionally is counted per Ruby file in each package's
 * `optional-call-mark.json`, on the contract of lint-param-names.ts: no
 * increase, no mark left above the measurement, and `--tighten` only narrows. A
 * package without the file is held at zero. `@missingRailsArgs` receipts one.
 *
 * A plain gating run first regenerates the artifact itself by shelling out to
 * `pnpm parity:api --calls` (see gate-regen.ts): gating a stale artifact is
 * what makes a sibling PR's deleted method surface as a STALE row on a branch
 * that never touched it. CI opts out — it runs the extraction step separately
 * and must not pay for it twice. When it is opted out of, the gate REFUSES to
 * run against an artifact older than the compared sources.
 *
 * Usage: no flag gates (CI); `--write` reseeds; `--tighten` narrows the optional-call marks; `--report` groups read-only;
 * `--no-regen` gates the artifact already on disk.
 *
 * Hard rules: no node:* imports, no process.* in the library surface (the CLI
 * entry guard is the sole exception, matching lint-call-mismatches.ts), async fs.
 */

import type { Manifests } from "./manifests.js";
import { parityConfig } from "../root.js";
import { enrolledUnits } from "../config.js";
import * as fs from "fs/promises";
import * as path from "path";
import { fileURLToPath } from "url";
import { type ArClosure, DATA_LAYER_PACKAGES } from "./ar-closure.js";
import { OUTPUT_DIR, ROOT_DIR } from "./config.js";
import { inScope, scopeMismatch, scopeOf } from "./scope.js";
import { loadLedgerScope, renderSkipped, skipLedgered } from "./bump-ledger.js";
import { TAG as ARGS_TAG } from "./missing-rails-args-tags.js";
import { TAG as NAME_TAG } from "./missing-rails-name-tags.js";
import { NAMING_CLASSES, classifyPair, differingRefPairs } from "./naming-taxonomy.js";
import {
  type CallArgArtifact,
  type CallArgExcludeEntry,
  type CallArgKey,
  diffAgainstBaseline,
  findDuplicateKeys,
  gatedRows,
  reseed,
  sortKeys,
} from "./call-args-baseline.js";
import {
  type CallMismatchKey as CallMismatchKeyed,
  missingScope,
  rowsOfKind,
} from "./call-mismatch-baseline.js";
import {
  listRegisterFiles,
  reportEmptyBaselines,
  reportNonCanonicalBaselines,
  writePackageMarks,
} from "./baseline-json.js";
import {
  type ParamNameMarks,
  exceedances,
  ledgeredMeasure,
  loadMarks,
  measure,
  staleMarkFailure,
  staleMarks,
  tightened,
} from "./param-name-mark.js";
import {
  NO_REGEN_FLAG,
  artifactIsStale,
  regenerateArtifact,
  shouldRegenerate,
  staleArtifactMessage,
} from "./gate-regen.js";
import {
  BASELINE_DIRS,
  BASELINE_LABEL,
  loadBaseline as loadCallSetRows,
  relPathFor,
  writeSplitBaseline,
} from "./lint-call-mismatches.js";
import {
  type TsApi,
  parseTop,
  renderReport,
  thisTypedFunctionsByPackage,
} from "./report-call-args.js";

export const FIX =
  "A ported TS call site passes a different argument list than Rails' — a different " +
  "count, order, literal value or kwarg key. Pass what Rails passes, or — if the " +
  "deviation is justified — add it (with a one-line reason) to its per-source " +
  `baseline file under\n  ${BASELINE_LABEL}/  ` +
  "(<package>/<tsFile .ts→.json>).\n";

/** The same, for a `naming` row, which no baseline holds. */
export const NAMING_FIX =
  "Rename the TS identifier to the Rails one (camelCased). A pair no rename can close takes " +
  `\`${NAME_TAG} <ruby_identifier> — PERMANENT\` on the enclosing declaration; a receipt on ` +
  "a convergeable pair is rejected, and a receipt matching no row must be deleted.\n";

export const description = "gate the call-argument ratchet (--report groups, --write reseeds)";

const ARTIFACT_PATH = path.join(OUTPUT_DIR, "call-arg-mismatches.json");
const TS_API_PATH = path.join(OUTPUT_DIR, "ts-api.json");
const AR_CLOSURE_PATH = path.join(OUTPUT_DIR, "ar-closure.json");

/**
 * The packages whose `naming` rows are gated (RFC 0153 §2): every one its
 * config does not exempt. {@link namingGatedPackages} adds the AR closure,
 * which is gated whatever a config says. An exempt package joins in the PR that
 * renamed its convergeable rows away and receipted its permanent ones, and none
 * is exempted to turn a red run green.
 */
export const NAMING_ENROLLED_PACKAGES: readonly string[] = enrolledUnits(
  parityConfig,
  "callArgsNaming",
);

/**
 * The packages whose `naming` rows gate: the AR require-closure — the data
 * layer plus every support gem the closure resolves a file into, read from the
 * `ar-closure.json` compare.ts regenerates from vendor/rails — together with
 * the enrollment set. A `require` that moves a gem into the closure moves it
 * into the gate with no edit here.
 */
export function namingGatedPackages(closure: ArClosure): string[] {
  return [
    ...new Set([
      ...NAMING_ENROLLED_PACKAGES,
      ...DATA_LAYER_PACKAGES,
      ...Object.keys(closure.files),
    ]),
  ].sort();
}

export interface NamingFinding {
  package: string;
  tsFile: string;
  tsName: string;
  call: string;
  /** The Ruby identifier at issue; absent for a row with no differing `ref:` pair. */
  identifier?: string;
  problem: "unreceipted" | "receipt-on-convergeable" | "stale-receipt";
}

/**
 * Every naming-gate failure in the enrolled packages. The receipt check
 * classifies with the package's `thisTypedFunctions` — the mixin-aware arm — so
 * a `module-mixin-call` receipt is never rejected as `burndown`.
 */
export function namingFindings(
  artifact: CallArgArtifact,
  thisTyped: ReadonlyMap<string, ReadonlySet<string>>,
  enrolled: readonly string[] = NAMING_ENROLLED_PACKAGES,
): NamingFinding[] {
  const permanent = new Set(NAMING_CLASSES.filter((c) => c.permanent).map((c) => c.name));
  const out: NamingFinding[] = [];
  for (const m of artifact.mismatches) {
    if (m.class !== "naming" || !enrolled.includes(m.package)) continue;
    const at = { package: m.package, tsFile: m.tsFile, tsName: m.tsName, call: m.call };
    let pairs = 0;
    for (const [r, t] of differingRefPairs(m.rubyArgs, m.tsArgs)) {
      pairs++;
      if (!m.receipts?.includes(r)) {
        out.push({ ...at, identifier: r, problem: "unreceipted" });
      } else if (
        !permanent.has(
          classifyPair(r, t, thisTyped.get(m.package), undefined, `${m.package} ${m.tsFile}`),
        )
      ) {
        out.push({ ...at, identifier: r, problem: "receipt-on-convergeable" });
      }
    }
    if (pairs === 0) out.push({ ...at, problem: "unreceipted" });
  }
  for (const t of artifact.staleNameTags ?? []) {
    if (!enrolled.includes(t.package)) continue;
    out.push({
      package: t.package,
      tsFile: t.tsFile,
      tsName: t.tsName,
      call: t.call,
      identifier: t.call,
      problem: "stale-receipt",
    });
  }
  return out;
}

export function renderNamingFindings(findings: NamingFinding[]): string {
  return [
    `\ncall-args naming gate: ${findings.length} failure(s) in the AR closure / NAMING_ENROLLED_PACKAGES.`,
    NAMING_FIX,
    ...findings.map(
      (f) =>
        `  ${f.problem}  ${f.package}  ${f.tsFile}  ${f.tsName}  ${f.call}` +
        (f.identifier !== undefined ? `  (${f.identifier})` : ""),
    ),
  ].join("\n");
}

/** The gate key of each package's `optional-call-mark.json`. */
export const OPTIONAL_CALL_GATE = "optional-call";

export const OPTIONAL_CALL_FIX =
  "The port skips a call (`x?.()` / `x?.m()`) Ruby makes unconditionally, so an absent receiver " +
  "is a silent skip where Ruby raises. Make the call unconditional, or receipt it with " +
  `\`${ARGS_TAG} <ruby call> — PERMANENT | CONVERGEABLE <story-id>\` on the enclosing ` +
  "declaration.\n";

/** Each package's committed mark, zero where it commits none. */
export function optionalCallMarks(
  committed: ParamNameMarks,
  packages: readonly string[],
): ParamNameMarks {
  return Object.fromEntries(
    packages.map((name) => [name, committed[name] ?? { total: 0, byFile: {} }]),
  );
}

/** The optional-call gate's failure text, or null when it passes. */
export function optionalCallFailure(
  rows: NonNullable<CallArgArtifact["optionalCalls"]>,
  committed: ParamNameMarks,
  packages: readonly string[],
  isLedgered: (row: { package: string; rubyFile: string; rubyName: string }) => boolean = () =>
    false,
): string | null {
  const marks = optionalCallMarks(committed, packages);
  const { current, measured, counted } = ledgeredMeasure(rows, isLedgered, packages);
  const grew = exceedances(marks, current, packages);
  if (grew.length > 0) {
    return [
      `\noptional-call gate: ${grew.length} dimension(s) GREW past the committed mark.`,
      OPTIONAL_CALL_FIX,
      ...grew.flatMap((v) => [
        `  + ${v.package}  ${v.dimension}: mark ${v.mark} → current ${v.current}`,
        ...counted
          .filter((r) => r.package === v.package && r.rubyFile === v.dimension)
          .map((r) => `      ${r.tsFile}  ${r.tsName}  ${r.call}`),
      ]),
    ].join("\n");
  }
  return staleMarkFailure(
    "optional-call gate",
    "parity:api:calls:args:tighten",
    staleMarks(marks, measured, packages),
  );
}

export const DEFAULT_REASON = "TODO: unreviewed — replace with a one-line justification";

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await fs.readFile(file, "utf-8")) as T;
}

/** This gate's rows — the `kind: "args"` half of the shared shards; the
 *  call-set rows in the same files would read as stale here. @internal */
export async function loadBaseline(
  dirs: readonly string[] = BASELINE_DIRS,
): Promise<CallArgExcludeEntry[]> {
  const files = (await listRegisterFiles(dirs, parityConfig)).map((f) => f.file);
  const merged: CallMismatchKeyed[] = [];
  for (const f of files) merged.push(...(await readJson<CallMismatchKeyed[]>(f)));
  return sortKeys(rowsOfKind(merged, "args") as CallArgExcludeEntry[]);
}

async function loadArtifact(): Promise<CallArgArtifact> {
  const exists = await fs.access(ARTIFACT_PATH).then(
    () => true,
    () => false,
  );
  if (!exists) {
    throw new Error(
      `Missing ${path.relative(ROOT_DIR, ARTIFACT_PATH)} — run \`pnpm parity:api --calls\` ` +
        "first to write it.",
    );
  }
  return readJson<CallArgArtifact>(ARTIFACT_PATH);
}

export function renderKey(k: CallArgKey): string {
  return `${k.package}  ${k.tsFile}  ${k.rubyName}  ${k.call}(${k.rubyArgs.join(", ")})`;
}

export async function gate(
  write: boolean,
  scope: string | null = null,
  manifests?: Manifests,
  tighten = false,
): Promise<number> {
  const ledger = await loadLedgerScope();
  const fullArtifact = await loadArtifact();
  const mismatches = skipLedgered(fullArtifact.mismatches, ledger.pair);
  const staleTagRows = skipLedgered(fullArtifact.staleTags ?? [], ledger.tsName);
  const staleNameTagRows = skipLedgered(fullArtifact.staleNameTags ?? [], ledger.tsName);
  const artifact = {
    ...fullArtifact,
    mismatches: mismatches.counted,
    staleTags: staleTagRows.counted,
    staleNameTags: staleNameTagRows.counted,
  };
  const current: CallArgKey[] = gatedRows(artifact);
  const namingRows = artifact.mismatches.length - current.length;

  // Determinism guard (RFC 0044): an artifact covering fewer packages than CI
  // must neither seed nor pass a gate. Shared with the call-set ratchet.
  if (scope !== null) {
    const mismatch = scopeMismatch("call-args ratchet", artifact.packages, scope);
    if (mismatch !== null) {
      console.error(mismatch);
      return 1;
    }
  }
  const absent =
    scope === null ? missingScope({ packages: artifact.packages, mismatches: [] }) : [];
  if (absent.length > 0) {
    console.error(
      `\ncall-args ratchet: artifact compared a PARTIAL scope — missing ` +
        `${absent.length} package(s): ${absent.join(", ")}.\n` +
        "It covers fewer packages than CI (an unfetched vendor source, a " +
        "`--package`-filtered run, or a stale artifact); reseeding or gating " +
        "from it would desync local vs CI. Regenerate the full surface:\n" +
        "  API_COMPARE_FORCE=1 pnpm parity:api --calls\n",
    );
    return 1;
  }

  const allBaseline = await loadBaseline();
  const { counted: baseline, skipped: ledgeredBaseline } = skipLedgered(allBaseline, ledger.ts);
  console.log(
    renderSkipped(
      "call-args ratchet",
      mismatches.skipped.length +
        staleTagRows.skipped.length +
        staleNameTagRows.skipped.length +
        ledgeredBaseline.length,
    ),
  );

  if (write) {
    const next = sortKeys([...reseed(current, baseline, DEFAULT_REASON), ...ledgeredBaseline]);
    // The call-set rows share these shards and are not this gate's to rewrite.
    await writeSplitBaseline([...next, ...(await loadCallSetRows())], BASELINE_DIRS);
    console.log(
      `Wrote ${BASELINE_LABEL}/: ${next.length} baselined call-argument ` +
        `mismatch(es) (shape only; ${namingRows} naming row(s) are never baselined)`,
    );
    return 0;
  }

  const optionalCalls = fullArtifact.optionalCalls ?? [];
  const optionalMarks = await loadMarks(OPTIONAL_CALL_GATE);
  const measuredPackages = scope === null ? (artifact.packages ?? []) : [scope];
  if (tighten) {
    const measured = measure(optionalCalls, Object.keys(optionalMarks));
    await writePackageMarks(
      OPTIONAL_CALL_GATE,
      Object.fromEntries(
        Object.entries(tightened(optionalMarks, measured, measuredPackages)).filter(
          ([, mark]) => mark.total > 0,
        ),
      ),
      parityConfig,
      Object.keys(optionalMarks),
    );
    console.log(`Narrowed each package's ${OPTIONAL_CALL_GATE}-mark.json to the measurement.`);
    return 0;
  }

  const dups = findDuplicateKeys(allBaseline);
  if (dups.length > 0) {
    console.error(
      `\ncall-args ratchet: ${dups.length} duplicate baseline key(s):\n` +
        dups.map((d) => `  ${d}`).join("\n"),
    );
    return 1;
  }

  const files = (await listRegisterFiles(BASELINE_DIRS, parityConfig)).map((f) => f.file);
  if (await reportNonCanonicalBaselines(files, "call-args ratchet")) return 1;
  if (await reportEmptyBaselines(files, "call-args ratchet")) return 1;

  const { added, stale } = diffAgainstBaseline(current, inScope(baseline, scope));
  const staleTags = artifact.staleTags ?? [];
  if (staleTags.length > 0) console.error(renderStaleTags(staleTags));
  const api = (manifests?.ts as TsApi | undefined) ?? (await readJson<TsApi>(TS_API_PATH));
  const gated = namingGatedPackages(await readJson<ArClosure>(AR_CLOSURE_PATH));
  const naming = namingFindings(artifact, thisTypedFunctionsByPackage(api), gated);
  if (naming.length > 0) console.error(renderNamingFindings(naming));
  const optional = optionalCallFailure(
    optionalCalls,
    optionalMarks,
    measuredPackages,
    ledger.signaturePair,
  );
  if (optional !== null) console.error(optional);
  if (
    added.length === 0 &&
    stale.length === 0 &&
    staleTags.length === 0 &&
    naming.length === 0 &&
    optional === null
  ) {
    console.log(
      `call-args ratchet: OK (${baseline.length} baselined shape row(s); naming gated in ` +
        `${gated.join(", ")})`,
    );
    return 0;
  }

  if (added.length > 0) {
    console.error(`\ncall-args ratchet: ${added.length} NEW call-argument mismatch(es).`);
    console.error(FIX);
    for (const k of sortKeys(added)) console.error(`  + ${renderKey(k)}  (${relPathFor(k)})`);
  }

  if (stale.length > 0) {
    console.error(
      `\ncall-args ratchet: ${stale.length} STALE baseline entr(ies) that no longer flag.`,
    );
    console.error(
      "The baseline only shrinks. Delete the converged row(s) by hand — do NOT `--write`, " +
        "which rewrites the whole tree and buries the one row you meant to retire:\n",
    );
    for (const e of sortKeys(stale)) console.error(`  - ${renderKey(e)}`);
  }

  return 1;
}

/** The STALE-tag half of the only-shrink contract: a call-site
 *  `@missingRailsArgs` receipt that suppresses nothing any more. A
 *  justification only shrinks, exactly like a baseline row. */
export function renderStaleTags(staleTags: NonNullable<CallArgArtifact["staleTags"]>): string {
  return [
    `\ncall-args ratchet: ${staleTags.length} STALE ${ARGS_TAG} tag(s) whose call site no ` +
      "longer flags.",
    "The TS call site now passes what Rails passes, so delete the tag from its JSDoc block.\n",
    ...staleTags.map((t) => `  - ${t.package}  ${t.tsFile}  ${t.tsName}  ${t.call}`),
  ].join("\n");
}

/** `--report`: the whole artifact, `naming` included in every package — outside
 *  the gated set it is reachable only here. Never fails. */
async function reportMain(top: number): Promise<number> {
  console.log(renderReport(await loadArtifact(), top));
  return 0;
}

export async function main(argv: string[] = [], manifests?: Manifests): Promise<number> {
  if (argv.includes("--report")) {
    let top: number;
    try {
      top = parseTop(argv, 20);
    } catch (e) {
      console.error(`call-args report: ${(e as Error).message}`);
      return 2;
    }
    return await reportMain(top);
  }
  if (shouldRegenerate(argv, process.env)) {
    console.log("Regenerating output/call-arg-mismatches.json (compare.ts --calls)…");
    try {
      await regenerateArtifact(process.env, ["--calls"]);
    } catch (e) {
      console.error(
        `\ncall-args ratchet: could not regenerate the artifact: ${(e as Error).message}\n` +
          `Re-run with ${NO_REGEN_FLAG} to gate against the artifact already on disk.\n`,
      );
      return 2;
    }
  } else if (await artifactIsStale(ARTIFACT_PATH)) {
    console.error(staleArtifactMessage("call-args ratchet", ARTIFACT_PATH));
    return 2;
  }
  return await gate(argv.includes("--write"), scopeOf(argv), manifests, argv.includes("--tighten"));
}

if (path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1] ?? "")) {
  process.exit(await main(process.argv.slice(2)));
}
