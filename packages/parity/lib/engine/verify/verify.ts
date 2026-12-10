/**
 * The equivalence harness's arithmetic (RFC 0285, § "Side-by-side build, then
 * cutover"): one gate's old result against its new one, compared four ways —
 * the finding set by stable id, the mark and baseline verdicts, the exit code,
 * and for a stats-bearing gate the values the stats contract extracts.
 *
 * Pure: no I/O, no `process`.
 */
import type { ContractValues } from "../../sync-stats/contract-values.js";
import { type Finding, findingId } from "../index/facts.js";

/** What a mark or baseline says about one dimension or row. */
export type Verdict = "stale" | "over" | "converged";

export interface VerdictRow {
  id: string;
  verdict: Verdict;
}

/** One gate's result in a form both engines can produce. */
export interface GateOutput {
  findings: Finding[];
  verdicts: VerdictRow[];
  exit: number;
  /** Only for a gate whose printed output feeds the stats series. */
  stats: ContractValues | null;
}

export interface Cost {
  wallMs: number;
  peakRssKb: number;
}

export interface GateRun extends GateOutput, Cost {}

export interface VerdictDiff {
  id: string;
  old: Verdict | null;
  new: Verdict | null;
}

export interface StatsDiff {
  path: string;
  old: unknown;
  new: unknown;
}

export interface GateDiff {
  gate: string;
  status: "equal" | "differs" | "not-ported";
  diffCount: number;
  /** Every finding id, verdict id and stats path that differs. */
  differingIds: string[];
  findings: { onlyOld: string[]; onlyNew: string[] };
  verdicts: VerdictDiff[];
  exit: { old: number; new: number } | null;
  stats: StatsDiff[];
  old: Cost | null;
  new: Cost | null;
}

function verdictMap(rows: readonly VerdictRow[]): Map<string, Verdict> {
  return new Map(rows.map((r) => [r.id, r.verdict]));
}

/** Every leaf of a JSON value, keyed by its dotted path. */
function leaves(value: unknown, prefix: string, out: Map<string, unknown>): Map<string, unknown> {
  if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      leaves(child, prefix === "" ? key : `${prefix}.${key}`, out);
    }
    if (Object.keys(value).length === 0) out.set(prefix, Array.isArray(value) ? [] : {});
  } else {
    out.set(prefix, value);
  }
  return out;
}

export function diffStats(old: ContractValues | null, next: ContractValues | null): StatsDiff[] {
  if (old === null && next === null) return [];
  const a = leaves(old, "", new Map());
  const b = leaves(next, "", new Map());
  const diffs: StatsDiff[] = [];
  for (const path of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const x = a.has(path) ? a.get(path) : null;
    const y = b.has(path) ? b.get(path) : null;
    if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push({ path, old: x, new: y });
  }
  return diffs;
}

export function notPorted(gate: string, old: Cost | null = null): GateDiff {
  return {
    gate,
    status: "not-ported",
    diffCount: 0,
    differingIds: [],
    findings: { onlyOld: [], onlyNew: [] },
    verdicts: [],
    exit: null,
    stats: [],
    old,
    new: null,
  };
}

export function diffGate(gate: string, old: GateRun, next: GateRun): GateDiff {
  const oldIds = new Set(old.findings.map(findingId));
  const newIds = new Set(next.findings.map(findingId));
  const onlyOld = [...oldIds].filter((id) => !newIds.has(id)).sort();
  const onlyNew = [...newIds].filter((id) => !oldIds.has(id)).sort();

  const oldVerdicts = verdictMap(old.verdicts);
  const newVerdicts = verdictMap(next.verdicts);
  const verdicts: VerdictDiff[] = [];
  for (const id of [...new Set([...oldVerdicts.keys(), ...newVerdicts.keys()])].sort()) {
    const a = oldVerdicts.get(id) ?? null;
    const b = newVerdicts.get(id) ?? null;
    if (a !== b) verdicts.push({ id, old: a, new: b });
  }

  const stats = diffStats(old.stats, next.stats);
  const exitDiffers = old.exit !== next.exit;
  const differingIds = [
    ...onlyOld,
    ...onlyNew,
    ...verdicts.map((v) => v.id),
    ...stats.map((s) => `stats:${s.path}`),
    ...(exitDiffers ? ["exit"] : []),
  ];
  return {
    gate,
    status: differingIds.length === 0 ? "equal" : "differs",
    diffCount: differingIds.length,
    differingIds,
    findings: { onlyOld, onlyNew },
    verdicts,
    exit: { old: old.exit, new: next.exit },
    stats,
    old: { wallMs: old.wallMs, peakRssKb: old.peakRssKb },
    new: { wallMs: next.wallMs, peakRssKb: next.peakRssKb },
  };
}

/** `verify.json`'s shape: one row per gate. */
export function verifyJson(diffs: readonly GateDiff[]): string {
  return `${JSON.stringify(
    diffs.map((d) => ({
      gate: d.gate,
      status: d.status,
      diffCount: d.diffCount,
      differingIds: d.differingIds,
      old: d.old,
      new: d.new,
    })),
    null,
    2,
  )}\n`;
}

function cost(c: Cost | null): string {
  return c === null ? "-" : `${(c.wallMs / 1000).toFixed(1)}s ${Math.round(c.peakRssKb / 1024)}MB`;
}

export function renderVerify(diffs: readonly GateDiff[]): string {
  const lines: string[] = [];
  for (const d of diffs) {
    lines.push(`${d.gate}: ${d.status}  old ${cost(d.old)}  new ${cost(d.new)}`);
    if (d.status !== "differs") continue;
    for (const id of d.findings.onlyOld) lines.push(`  - finding only in old: ${id}`);
    for (const id of d.findings.onlyNew) lines.push(`  + finding only in new: ${id}`);
    for (const v of d.verdicts) lines.push(`  ~ verdict ${v.id}: old ${v.old} → new ${v.new}`);
    if (d.exit !== null && d.exit.old !== d.exit.new) {
      lines.push(`  ~ exit: old ${d.exit.old} → new ${d.exit.new}`);
    }
    for (const s of d.stats) {
      lines.push(
        `  ~ stats ${s.path}: old ${JSON.stringify(s.old)} → new ${JSON.stringify(s.new)}`,
      );
    }
  }
  const differing = diffs.filter((d) => d.status === "differs").length;
  const unported = diffs.filter((d) => d.status === "not-ported").length;
  lines.push(
    `verify: ${diffs.length} gate(s), ${differing} differ, ${unported} not ported, ` +
      `${diffs.length - differing - unported} equal`,
  );
  return lines.join("\n");
}
